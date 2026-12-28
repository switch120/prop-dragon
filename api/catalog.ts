import {gameRoot,nativeProjects,samples} from './paths';
import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import {meshFacts} from './discovery';
import {assetFile} from './media';
import { stat, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { scan, type Asset } from './scan';
import { ProjectQueue } from './queue';
import { MountMonitor, activity, catalogChange } from './monitor';

export interface Project {
  id: string;
  name: string;
  version: string;
  renderer: string;
  game?:import('./game-details').GameInfo;
  catalog?: Awaited<ReturnType<typeof scan>>['catalog'];
  assets: Asset[];
  revision: string;
  updated: string;
}
export const sampleRoot = samples;
const sampleAssets = [
  ['rig', 'Beacon', 'rig.glb', 'model'],
  ['scene', 'Field radio', 'scene.png', 'scene'],
  ['power', 'Power on', 'power.wav', 'sound'],
] as const;

export async function sampleReport(root = sampleRoot) {
  const records = await Promise.all(['blender', 'godot', 'audio'].map(async (id) => {
    try { return JSON.parse(await readFile(root + '/' + id + '.json', 'utf8')); }
    catch { return null; }
  }));
  return { blender: records[0], godot: records[1], audio: records[2] };
}

async function workshop() {
  const report = await sampleReport();
  const assets: Asset[] = [];
  for (const [id, name, path, kind] of sampleAssets) {
    try {
      if (!(id === 'rig' ? report.blender : id === 'power' ? report.audio : report.godot)) continue;
      const {size, mtimeMs} = await stat(sampleRoot + '/' + path);
      let facts:Asset['facts'];
      if(kind==='model'){
        const {fd}=await assetFile(sampleRoot,path);
        try{facts=await meshFacts(fd,size);}finally{await fd.close();}
      }
      assets.push({id, name, path, kind, facts, bytes: size, mtime: mtimeMs, aliases: [], uses: []});
    } catch { /* The worker has not finished this asset yet. */ }
  }
  return { name: 'Workshop', version: report.godot?.version?.split('-')[0] ?? '',
           renderer: report.godot?.renderer ?? '', assets };
}

@Injectable()
export class Catalog implements OnModuleInit, OnApplicationShutdown {
  private readonly db = new Pool({ max: 5, connectionTimeoutMillis: 5000 });
  readonly entries = new Map<string, Project>();
  readonly failures = new Set<string>();
  private interval?: ReturnType<typeof setInterval>;
  private readonly pins = new Set<string>();
  private readonly queue = new ProjectQueue(id => this.refresh(id), this.pins);
  private monitor?: MountMonitor;
  readonly notices = new Map<string,ReturnType<typeof activity>>();
  constructor() {
    this.db.on('error', e => console.error('Idle database connection error', e.message));
  }

  async onModuleInit() {
    await this.db.query(`CREATE TABLE IF NOT EXISTS catalogs (
      id text PRIMARY KEY, revision text NOT NULL, document jsonb NOT NULL,
      updated timestamptz NOT NULL DEFAULT now()
    )`);
    await this.db.query('ALTER TABLE catalogs ADD COLUMN IF NOT EXISTS activity jsonb');
    const mounted = nativeProjects();
    const ids = ['workshop', ...mounted
      .filter(id => /^[a-f0-9]{16}$/.test(id)).sort()];
    for (const id of ids) {
      this.entries.set(id, {id, name: id === 'workshop' ? 'Workshop' : 'Indexing ' + id.slice(0,5),
        version:'',renderer:'',assets:[],revision:'',updated:''});
    }
    await this.refresh('workshop');
    if(mounted.includes('creations')&&await stat(gameRoot('creations')+'/project.godot').then(()=>true,()=>false))
      await this.refresh('creations');
    // An unmounted project must never appear just because an old cache exists.
    for (const id of (process.env['GAM_PINNED'] || '').split(',')) {
      if (this.entries.has(id.trim())) this.pins.add(id.trim());
    }
    this.monitor = new MountMonitor(this.queue, ids.slice(1));
    for (const id of ids.slice(1)) this.queue.enqueue(id);
    this.interval = setInterval(() => this.monitor?.poll(), 6000);
  }

  async onApplicationShutdown() {
    clearInterval(this.interval);
    this.monitor?.stop();
    await this.queue.stop();
    await this.db.end();
  }
  async creations(){
    if(!nativeProjects().includes('creations'))throw Error('Connected Desktop required');
    await this.update('creations');
    this.failures.delete('creations');
    return this.entries.get('creations');
  }
  async ping() { await this.db.query('SELECT 1'); }
  get(id: string) {
    const project = this.entries.get(id);
    if (project) this.queue.touch(id);
    return project;
  }

  private async refresh(id: string) {
    try {
      const priorActivity = this.notices.get(id);
      await this.update(id);
      if (this.failures.delete(id) && id !== 'workshop' && this.notices.get(id) === priorActivity) {
        this.notices.set(id,activity(id,'Project available','Monitoring resumed'));
      }
      if (id !== 'workshop') this.monitor?.ready(id,gameRoot(id));
    } catch (err) {
      this.monitor?.detach(id);
      if (id !== 'workshop' && !this.failures.has(id))
        this.notices.set(id,activity(id,'Catalog unavailable','Check the folder or drive. Retrying automatically.'));
      if (!this.failures.has(id)) console.error('Index failed', id, (err as NodeJS.ErrnoException)?.code ?? 'scan failed');
      this.failures.add(id);
    }
  }

  private async update(id: string) {
    const data = id === 'workshop' ? await workshop() : await scan(gameRoot(id),id==='creations');
    const body = JSON.stringify(data);
    const revision = createHash('sha256').update(body).digest('hex').slice(0,24);
    const previous = this.entries.get(id);
    if (previous?.revision === revision) return;
    let change:ReturnType<typeof activity>|undefined;
    if (id !== 'workshop') {
      if (previous?.revision) change = catalogChange(id,previous.assets,data.assets);
      else {
        // Compare to the last local snapshot after a restart, but only
        // after this registration's live disk scan has succeeded.
        const saved = (await this.db.query(`
          SELECT activity, CASE WHEN revision<>$2 THEN document->'assets' END AS assets
          FROM catalogs WHERE id=$1`,[id,revision])).rows[0];
        change = saved?.assets ? catalogChange(id,saved.assets,JSON.parse(body).assets) : saved?.activity;
      }
    }
    const result = await this.db.query(`
      INSERT INTO catalogs(id, revision, document, activity) VALUES ($1, $2, $3::jsonb, $4::jsonb)
      ON CONFLICT (id) DO UPDATE SET revision=EXCLUDED.revision, document=EXCLUDED.document, activity=EXCLUDED.activity, updated=now()
        WHERE catalogs.revision IS DISTINCT FROM EXCLUDED.revision RETURNING updated`, [id, revision, body, change]);
    const stamp = result.rows[0] || (await this.db.query('SELECT updated FROM catalogs WHERE id=$1',[id])).rows[0];
    this.entries.set(id, {id, ...data, revision, updated:stamp.updated.toISOString()});
    if (change) this.notices.set(id,change);
  }
}
