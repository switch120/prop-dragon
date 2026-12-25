import {gameRoot} from './paths';
import { NotFoundException } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import type { Request, Response } from 'express';
import { sampleRoot, type Catalog } from './catalog';
import { assetFile } from './media';
import { assetVersion, type Asset } from './scan';

type Image = Buffer | null;
type Job = {result: Promise<Image>, wanted: Set<() => boolean>};

/** Coalesce multiple tabs and drop abandoned rows before opening large GLBs. */
export class ThumbnailQueue {
  private readonly cache = new Map<string, {image: Image, expires: number}>();
  private readonly pending = new Map<string, Job>();
  private readonly waiting: (() => void)[] = [];
  private active = 0;

  constructor(private readonly capacity = 256, private readonly now = Date.now, private readonly retryMs=30_000) {}

  get(key: string, render: () => Promise<Image>, wanted: () => boolean): Promise<Image> {
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      if (cached.expires > this.now()) {
        this.cache.set(key, cached);
        return Promise.resolve(cached.image);
      }
    }
    const existing = this.pending.get(key);
    if (existing) {
      existing.wanted.add(wanted);
      return existing.result;
    }
    if (this.pending.size >= 32) return Promise.resolve(null);

    const listeners = new Set([wanted]);
    const result = new Promise<Image>(resolve => {
      this.waiting.push(async () => {
        let image: Image = null;
        try {
          if (![...listeners].some(check => check())) return;
          image = await render().catch(() => null);
          if (this.cache.size >= this.capacity) this.cache.delete(this.cache.keys().next().value!);
          this.cache.set(key, {image, expires: image ? Infinity : this.now() + this.retryMs});
        } finally {
          this.pending.delete(key);
          resolve(image);
          this.active--;
          this.pump();
        }
      });
    });
    this.pending.set(key, {result, wanted: listeners});
    this.pump();
    return result;
  }

  private pump() {
    while (this.active < 2 && this.waiting.length) {
      this.active++;
      this.waiting.shift()!();
    }
  }
}

// Keep GLB reads, decoding and rasterization off the API event loop. Pass
// only the opened descriptor and length, never project paths or API keys.
function render(fd: number, size: number, mode='thumbnail'): Promise<Image> {
  const maxOutput=mode==='triangles'?150_000*36:128*1024;
  return new Promise(resolve => {
    const child = spawn(process.execPath, [
      '--max-old-space-size=192', join(__dirname, 'thumbnail-worker.js'), String(size), mode
    ], {
      stdio: [fd, 'pipe', 'ignore'], env: {VIPS_CONCURRENCY: '1',ELECTRON_RUN_AS_NODE:'1'},
      timeout: 15_000, killSignal: 'SIGKILL'
    });
    const chunks: Buffer[] = [];
    let total = 0;
    child.stdout!.on('data', (part: Buffer) => {
      total += part.length;
      if (total > maxOutput) child.kill('SIGKILL');
      else chunks.push(part);
    });
    child.stdout!.on('error', () => child.kill('SIGKILL'));
    child.on('error', () => resolve(null));
    child.on('close', code => resolve(
      code === 0 && total && total <= maxOutput ? Buffer.concat(chunks) : null
    ));
  });
}

export async function readSceneTriangles(root:string,item:Asset){
  if(item.kind!=='model'||item.bytes>64*1024*1024)return null;
  const fd=await openVersion(root,item);
  try{
    const data=await render(fd.fd,item.bytes,'triangles');
    return assetVersion(await fd.stat())===item.version?data:null;
  }finally{await fd.close();}
}

const thumbnails = new ThumbnailQueue();

async function openVersion(root: string, item: Asset) {
  const {fd, size} = await assetFile(root, item.path);
  try {
    const info = await fd.stat();
    if (size !== item.bytes || (item.version ? assetVersion(info) !== item.version : info.mtimeMs !== item.mtime))
      throw new NotFoundException();
    return fd;
  } catch (error) {
    await fd.close();
    throw error;
  }
}

export async function serveThumbnail(catalog: Catalog, project: string, item: Asset, req: Request, res: Response) {
  const version = String(item.version ?? item.mtime);
  if (item.kind !== 'model' || req.query.v !== version) throw new NotFoundException();
  const root = project === 'workshop' ? sampleRoot : gameRoot(project);
  const key = [project, item.id, version].join('/');
  const image = await thumbnails.get(key, async () => {
    const fd = await openVersion(root, item);
    try { return await render(fd.fd, item.bytes); }
    finally { await fd.close(); }
  }, () => !res.destroyed);
  if (res.destroyed) return;
  if (!image) { res.status(204).end(); return; }

  // Even a cached conditional GET must still refer to a mounted, unchanged
  // model. Check the current path in case it was replaced during rendering.
  const current = await openVersion(root, item).catch(() => {throw new NotFoundException();});
  await current.close();
  const latest = catalog.entries.get(project)?.assets.find(a => a.id === item.id);
  if (!latest || catalog.failures.has(project) || String(latest.version ?? latest.mtime) !== version)
    throw new NotFoundException();
  res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate');
  // Express generates the ETag and handles If-None-Match and HEAD.
  res.type('image/png').send(image);
}
