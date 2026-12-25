import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import {jobs,samples} from './paths';
import { open, realpath, lstat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { Request, Response } from 'express';
import { NotFoundException } from '@nestjs/common';
import { maxMedia } from './scan';

const types = new Map(Object.entries({
  '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav'
}));

export async function assetFile(root: string, rel: string, companion=false) {
  const file = resolve(root, rel);
  // Only a generated sample or an approved, isolated draft, never a game source.
  const native = (root === samples && rel === 'rig.blend') ||
    (root.startsWith(jobs+'/') && /^[0-9a-f-]{36}\/take-[1-3]$/.test(root.slice(jobs.length+1)) && rel === 'model.blend');
  const type = native ?
    'application/octet-stream' : companion&&extname(file)==='.jpg'?'image/jpeg':types.get(extname(file).toLowerCase());
  if (!type || !file.startsWith(root + sep) || await realpath(file) !== file)
    throw new Error('Invalid media path');
  const fd = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    // Check the already opened inode as well, in case a parent changed during open.
    const info = await fd.stat();
    const actual=process.platform==='linux'?await realpath('/proc/self/fd/'+fd.fd):await realpath(file);
    const current=await lstat(file);
    if (current.dev!==info.dev || current.ino!==info.ino || !info.isFile() || !info.size || info.size > maxMedia || actual !== file)
      throw new Error('Invalid media file');
    return {fd, type, size:info.size};
  } catch (e) {
    await fd.close();
    throw e;
  }
}

export function rangeFor(range: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size-1, Number(match[2])) : size-1;
  return start >= 0 && start <= end && start < size ? {start, end} : null;
}

export async function serveMedia(root:string, file:string, req:Request, res:Response, expected?:string) {
  const {fd, type, size} = await assetFile(root, file).catch(() => { throw new NotFoundException(); });
  try {
    // Pin the exact bytes sent to the digest recorded at approval.
    const verified=expected?await fd.readFile():null;
    if(verified && (verified.length!==size||createHash('sha256').update(verified).digest('hex')!==expected))
      throw new NotFoundException();
    res.setHeader('Content-Type', type);
    res.setHeader('Accept-Ranges', 'bytes');
    let start=0, end=size-1;
    if (req.headers.range) {
      const range = rangeFor(req.headers.range, size);
      if (!range) {
        res.status(416).setHeader('Content-Range','bytes */'+size);
        res.end();
        return;
      }
      ({start, end} = range);
      res.status(206).setHeader('Content-Range', 'bytes '+start+'-'+end+'/'+size);
    }
    res.setHeader('Content-Length',end-start+1);
    if (req.method === 'HEAD') { res.end(); return; }
    if(verified){res.end(verified.subarray(start,end+1));return;}
    await pipeline(fd.createReadStream({start,end,autoClose:false}), res)
      .catch(e => { if (!res.destroyed) throw e; });
  } finally { await fd.close(); }
}
