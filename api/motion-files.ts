import {maxPacket} from './motion-data';
import {open,realpath,lstat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import type {Response} from 'express';
import {NotFoundException} from '@nestjs/common';

// Only a private, project-scoped data file. No executable hooks, external
// paths, game writes or capture discovery on hosted clients.
export async function serveMotion(home:string,project:string,asset:string,res:Response,head=false){
  if(!/^[a-f0-9]{16}$/.test(project)||!/^[a-f0-9]{24}$/.test(asset))throw new NotFoundException();
  const file=join(home,'motion',project,asset+'.copper-motion');
  try{
    if(await realpath(file)!==file)throw Error();
    const fd=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    try{
      const info=await fd.stat(),current=await lstat(file);
      if(!info.isFile()||info.nlink!==1||info.size<5||info.size>maxPacket||
         current.dev!==info.dev||current.ino!==info.ino||await realpath(file)!==file)throw Error();
      res.setHeader('Content-Type','application/octet-stream');
      res.setHeader('Content-Length',info.size);
      if(head){res.end();return;}
      await pipeline(fd.createReadStream({autoClose:false}),res);
    }finally{await fd.close();}
  }catch{if(!res.headersSent)throw new NotFoundException();res.destroy();}
}
