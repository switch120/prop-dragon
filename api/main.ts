import {SandboxController} from "./sandbox";
import {serveMotion} from './motion-files';
import {gameRoot,desktop} from './paths';
import 'reflect-metadata';
import {LibraryController} from './library';
import { Controller, Post, Get, Header, Module, NotFoundException, Param, Query, Req, Res } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response, NextFunction } from 'express';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { searchOpenverse } from './openverse';
import { Catalog, sampleReport, sampleRoot } from './catalog';
import { Copper, CopperController } from './copper';
import { MetricsController } from './metrics';
import { serveMedia } from './media';
import { serveThumbnail } from './thumbnails';
import { serveScene } from './scene-preview';

@Controller('api')
class Api {
  constructor(private readonly catalog: Catalog) {}

  @Get('sounds/starter')
  async library() {
    const data = await readFile(join(sampleRoot, 'library/catalog.json'),'utf8')
      .catch(()=>{return '[]';});
    return JSON.parse(data);
  }

  @Get('sounds/starter/:key')
  async clip(@Param('key') key:string,@Req() req:Request,@Res() res:Response) {
    if (!/^[a-z0-9-]{1,80}$/.test(key)) throw new NotFoundException();
    return serveMedia(join(sampleRoot,'library'),key+'.wav',req,res);
  }

  @Get('sounds/openverse')
  async discover(@Req() req:Request, @Query('q') query:string, @Query('page') page='1') {
    if (req.headers['x-sound-search'] !== 'manual') throw new NotFoundException();
    return searchOpenverse(query,Number(page));
  }

  @Get('health')
  async health() {
    await this.catalog.ping();
    return { database: 'online', access: 'read-only', host: process.arch };
  }

  @Post('copper/creations')
  async creations(){
    try{return await this.catalog.creations();}
    catch{throw new NotFoundException('Could not index the creation.');}
  }

  @Get('projects')
  projects() {
    return Array.from(this.catalog.entries.values(), ({assets,catalog, ...p}) =>
      ({ ...p, total: assets.filter(a=>a.kind==='model'||a.kind==='sound').length, failed:this.catalog.failures.has(p.id) }));
  }

  @Get('projects/workshop/report')
  @Header('Cache-Control','no-store')
  report() { return sampleReport(); }

  @Get('projects/:project')
  contents(@Param('project') key: string, @Query('since') since?:string) {
    const doc = this.catalog.get(key);
    if (!doc) throw new NotFoundException();
    const failed = this.catalog.failures.has(key);
    if (since && since === doc.revision) return {id:key, revision:doc.revision,failed};
    return {...doc,failed};
  }

  @Get('projects/:project/assets/:asset/:mode')
  async media(@Param() p: {project:string,asset:string,mode:string}, @Req() req:Request,@Res() res:Response) {
    const doc = this.catalog.get(p.project);
    const item = doc?.assets.find(a => a.id === p.asset);
    if (!item || !doc || this.catalog.failures.has(p.project)) throw new NotFoundException();
    if(p.mode==='motion'&&desktop&&item.kind==='model')return serveMotion(desktop,p.project,item.id,res,req.method==='HEAD');
    if(p.mode==='inspect'||p.mode==='frame'){
      return serveScene(this.catalog,doc,item,p.mode,req,res);
    }
    if (p.mode === 'thumbnail') {
      return serveThumbnail(this.catalog, p.project, item, req, res);
    }
    if (p.project === 'workshop' && item.id === 'rig') {
      if (p.mode === 'preview') return serveMedia(sampleRoot,'rig.png',req,res);
      if (['front','side','back'].includes(p.mode)) return serveMedia(sampleRoot,'rig-'+p.mode+'.png',req,res);
      if (p.mode === 'source') {
        res.attachment('Beacon.blend');
        return serveMedia(sampleRoot,'rig.blend',req,res);
      }
    }
    if (p.mode !== 'file' || item.kind === 'procedural') throw new NotFoundException();
    return serveMedia(p.project === 'workshop' ? sampleRoot : gameRoot(p.project),item.path,req,res);
  }
}

@Module({controllers:[Api,SandboxController,LibraryController,CopperController,MetricsController],providers:[Catalog,Copper]})
class AppModule {}

export async function bootstrap(onShutdownReady?: () => void) {
  if(!desktop||!process.env.PD_SESSION||!process.env.PD_PORT)throw Error('Start the native studio from Desktop');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {bodyParser:false});
  app.disable('x-powered-by');
  app.use((req:Request,res:Response,next:NextFunction) => {
    if(req.headers['x-desktop-session']!==process.env.PD_SESSION)return res.status(403).end();
    const host = req.headers.host || '';
    if (!/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/i.test(host) ||
        req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== 'http://'+host)) {
      return res.status(403).end();
    }
    if (!['GET','HEAD'].includes(req.method)) {
      if(req.method!=='POST'||(!req.url.startsWith('/api/copper/')&&req.url!=='/api/metrics/render'))return res.status(405).end();
      if(req.headers['x-copper-action']!=='studio'||!req.is('application/json'))return res.status(403).end();
    }
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    const previews=process.env['GAM_FREESOUND_PREVIEWS']==='approved'?' https://cdn.freesound.org':'';
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:"+previews+"; connect-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'");
    if (req.url.startsWith('/api/')) res.setHeader('Cache-Control','no-store');
    next();
  });
  app.useBodyParser('json',{limit:'8kb'});
  app.useStaticAssets(join(__dirname,'../web/browser'),{dotfiles:'deny'});
  // The desktop child stops its private PostgreSQL server on process exit.
  // Re-raising the signal after Nest drains skips Node's exit listeners.
  app.enableShutdownHooks([], {useProcessExit:true});
  onShutdownReady?.();
  await app.listen(Number(process.env.PD_PORT),'127.0.0.1');
  if(process.connected)process.send?.('ready');
}
if(require.main===module)void bootstrap();
