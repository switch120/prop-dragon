import {createHash,randomUUID} from 'node:crypto';
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {Comparison} from './asset-checks';
import type {checkStore} from './copper-checks';
import {projectID} from './check-ledger';

const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; connect-src blob: data:; img-src blob: data:; base-uri \'none\'; form-action \'none\'">'+
  '<title>Copper · Compare models</title><style>'+
  'body{background:#15191c;color:#f2eee7;margin:0 auto;font:16px/1.5 system-ui;max-width:1500px;padding:clamp(14px,3vw,44px)}'+
  'header,nav,#controls:not([hidden]){display:flex;flex-wrap:wrap;align-items:center;gap:9px}header,#controls{justify-content:space-between}header{border-bottom:1px solid #394049;padding-bottom:15px}header b{color:#ffaf78}header span{color:#93e0bd}h1{font-size:clamp(19px,3vw,34px);letter-spacing:-.03em;margin-bottom:10px}h1,p,button{overflow-wrap:anywhere}'+
  'button{background:#252b31;color:inherit;border:1px solid #49525d;padding:9px 14px;border-radius:8px;font:600 14px system-ui;cursor:pointer;max-width:100%}button:hover{border-color:#ffaf78}button[aria-pressed=true]{background:#ffaf78;color:#211811;border-color:#ffaf78}'+
  '#stage{--split:50%;position:relative;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}#stage>div{position:relative;height:clamp(265px,54vh,680px);min-width:0;background:radial-gradient(ellipse at center,#404d5b,#222830);border-radius:10px;overflow:hidden}'+
  '#a,#b{position:absolute;inset:0}canvas{display:block;width:100%;height:100%}.overlay>div{grid-column:1/-1;grid-row:1}.overlay>div+div{clip-path:inset(0 0 0 var(--split));pointer-events:none}'+
  '#divider{width:100%;accent-color:#ffaf78;margin:12px 0}.caption{position:absolute;top:10px;left:10px;right:10px;font-size:13px;pointer-events:none}.caption b{display:inline-block;background:#171c20dc;padding:6px 9px;border-radius:6px}.overlay div+div>.caption{text-align:right}'+
  'small,#status{color:#b6c0cc}#note{padding:12px 16px;background:#262b30;border-left:3px solid #ffaf78}#controls{margin:12px 0}#status{font-size:14px}@media(max-width:620px){#stage:not(.overlay){grid-template-columns:1fr}#stage:not(.overlay)>div{height:35vh}.overlay div+div>.caption{top:auto;bottom:10px}button{padding:8px}}'+
  '</style><header><b>Copper · Model comparison</b><span id="copies"></span></header><h1 id="asset"></h1><p id="note"></p>'+
  '<div id="controls" hidden><nav id="parts" aria-label="Frame region"></nav><nav aria-label="View"><button id="wire" aria-pressed="false">Wireframe</button><button id="overlay" aria-pressed="false">Overlay</button><button id="save">Save image</button></nav></div>'+
  '<main id="stage"><div><div id="a"></div><div class="caption"><b id="a-title"></b></div></div><div><div id="b"></div><div class="caption"><b id="b-title"></b></div></div></main>'+
  '<input type="range" id="divider" aria-label="Overlay divider" hidden><p role="status" id="status">Opening both models…</p>'+
  '<small>Private local snapshot · Both models are embedded. Only share a saved image if you want your assistant to see it. A snapshot cannot establish gameplay performance.</small>';

export async function preview(profile:string,root:string,project:string,path:string,source:string,stored:number,
  pair:Comparison,focus:string|undefined,open:Parameters<typeof checkStore>[2]){
  const id=projectID(root),folder=join(profile,'optimizations',id);
  const packed=pair.packedOriginalSha256;
  const media=async(file:string,hash:string,max:number)=>{
    const {fd}=await open(file,max);
    try{
      const bytes=await fd.readFile();
      if(createHash('sha256').update(bytes).digest('hex')!==hash)throw Error('Refresh comparison');
      return bytes;
    }finally{await fd.close();}
  };
  const a=await media(packed?join(folder,packed+'.glb'):join(root,path),packed??source,128*1024*1024);
  const b=await media(join(folder,pair.sha256+'.glb'),pair.sha256,4000000);
  const script=(await readFile(join(__dirname,'copper-viewer.txt'),'utf8')).replace(/<\/script/ig,'<\\/script');
  const data={project,path,focus,review:pair.review,triangles:[stored,pair.triangles],bytes:[a.length,b.length],
    buffers:[a.toString('base64'),b.toString('base64')]};
  if(await realpath(profile)!==profile)throw Error('Invalid profile');
  const file=join(profile,'comparison-'+id+'-'+randomUUID()+'.html');
  await writeFile(file,html+'<script type="application/json" id="pair">'+JSON.stringify(data).replaceAll('<','\\u003c')+
    '</script><script>'+script+'</script></html>',{flag:'wx',mode:0o600});
  return {project,path,viewer:pathToFileURL(file).href,original:source,candidate:pair.sha256,
    guidance:'Give the user the local comparison link. Contains both models. Never read or send the file. For image review let the user attach a saved image. Delete the snapshot when finished.'};
}
