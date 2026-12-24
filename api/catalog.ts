import {gameRoot,desktop,nativeProjects,samples} from './paths';
import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import {meshFacts} from './discovery';
import {assetFile} from './media';
import { readdir, stat, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { scan, type Asset } from './scan';
import { ProjectQueue } from './queue';

export interface Project {
  id: string;
  name: string;
  version: string;
  renderer: string;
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
  constructor() {
    this.db.on('error', e => console.error('Idle database connection error', e.message));
  }

  async onModuleInit() {
    await this.db.query(`CREATE TABLE IF NOT EXISTS catalogs (
      id text PRIMARY KEY, revision text NOT NULL, document jsonb NOT NULL,
      updated timestamptz NOT NULL DEFAULT now()
    )`);
    const mounted = desktop ? nativeProjects() : await readdir('/games').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const ids = ['workshop', ...mounted
      .filter(id => /^[a-f0-9]{16}$/.test(id)).sort()];
    for (const id of ids) {
      this.entries.set(id, {id, name: id === 'workshop' ? 'Workshop' : 'Indexing ' + id.slice(0,5),
        version:'',renderer:'',assets:[],revision:'',updated:''});
    }
    await this.refresh('workshop');
    // An unmounted project must never appear just because an old cache exists.
    for (const id of (process.env['GAM_PINNED'] || '').split(',')) {
      if (this.entries.has(id.trim())) this.pins.add(id.trim());
    }
    for (const id of ids.slice(1)) this.queue.enqueue(id);
    this.interval = setInterval(() => {
      this.queue.poll();
      if (!desktop && this.entries.get('workshop')!.assets.length < 3) this.queue.enqueue('workshop');
    }, 6000);
  }

  async onApplicationShutdown() {
    clearInterval(this.interval);
    await this.queue.stop();
    await this.db.end();
  }
  async ping() { await this.db.query('SELECT 1'); }
  get(id: string) {
    const project = this.entries.get(id);
    if (project) this.queue.touch(id);
    return project;
  }

  private async refresh(id: string) {
    try {
      await this.update(id);
      this.failures.delete(id);
    } catch (err) {
      this.failures.add(id);
      console.error('Index failed', id, (err as NodeJS.ErrnoException)?.code ?? 'scan failed');
    }
  }

  private async update(id: string) {
    const data = id === 'workshop' ? await workshop() : await scan(gameRoot(id));
    const body = JSON.stringify(data);
    const revision = createHash('sha256').update(body).digest('hex').slice(0,24);
    if (this.entries.get(id)?.revision === revision) return;
    const result = await this.db.query(`
      INSERT INTO catalogs(id, revision, document) VALUES ($1, $2, $3::jsonb)
      ON CONFLICT (id) DO UPDATE SET revision=EXCLUDED.revision, document=EXCLUDED.document, updated=now()
        WHERE catalogs.revision IS DISTINCT FROM EXCLUDED.revision RETURNING updated`, [id, revision, body]);
    const stamp = result.rows[0] || (await this.db.query('SELECT updated FROM catalogs WHERE id=$1',[id])).rows[0];
    this.entries.set(id, {id, ...data, revision, updated:stamp.updated.toISOString()});
  }
}
