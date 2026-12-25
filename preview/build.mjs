// Repackage the actual Desktop Angular output as a single offline document.
import {hosted} from './pilot.mjs';
import {build} from 'esbuild';
import {existsSync,readFileSync,mkdirSync,writeFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
const read=file=>readFileSync(file,'utf8');
const data=file=>readFileSync(file).toString('base64');
const sample=['Prop Dragon Local','Prop Dragon'].map(name=>
  'desktop/out/'+name+'-darwin-arm64/'+name+'.app/Contents/Resources/studio/samples/rig.glb').find(existsSync);
if(!sample)throw Error('Build the Workshop sample first with npm --prefix desktop run package:local');
const dir='dist/web/browser';
const index=read(join(dir,'index.html'));
const entry=index.match(/src="(main-[\w-]+\.js)"/)[1];
const style=index.match(/href="(styles-[\w-]+\.css)"/)[1];
const bundle=await build({entryPoints:[join(dir,entry)],format:'iife',minify:true,write:false,bundle:true});
const js=bundle.outputFiles[0].text.trimEnd().replaceAll(/<\/script/gi,'<\\/script');
const digest=createHash('sha256').update(js).digest('base64');
const css=read(join(dir,style)).replace(/url\("?(\.\/media\/[\w.-]+\.woff2)"?\)/g,(_,font)=>
  'url(data:font/woff2;base64,'+data(join(dir,font))+')');
if(/url\((?!data:)/.test(css))throw Error('Unexpected external stylesheet dependency');
const download=process.env.PD_DESKTOP_DOWNLOAD_URL||'';
if(download&&download!=='Prop-Dragon-Local.zip'){
  const url=new URL(download);
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Expected a public HTTPS download');
}
const workshop={model:data(sample),thumb:'data:image/png;base64,'+data(join(dirname(sample),'rig-front.png')),
  logo:'data:image/svg+xml;base64,'+data(join(dir,'dragon.svg')),download};
const pilot=process.env.PD_WEB_CONFIG?hosted(JSON.parse(read(process.env.PD_WEB_CONFIG)),workshop.logo):null;
if(pilot)workshop.pilot=pilot.config;
const licenses=['../3rdpartylicenses.txt',...readdirSync(dir).filter(file=>file.endsWith('-license.txt'))]
  .map(file=>read(join(dir,file))).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;');
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; media-src blob: data:; connect-src blob: data:${pilot?.connect??''}; base-uri 'none'; form-action 'none'; object-src 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark">
<link rel="icon" href="${workshop.logo}"><meta name="robots" content="noindex"><title>Prop Dragon · Web Studio</title><style>${css}${pilot?.styles??''}</style></head>
<body><div style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true">${read(join(dir,'icons.svg'))}</div>
<template id="licenses">${licenses}</template><gam-root>${pilot?.login??''}</gam-root>
<script type="application/json" id="pd-workshop">${JSON.stringify(workshop).replaceAll('<','\\u003c')}</script>
<script>${js}</script></body></html>`;
const output=pilot?'dist/pilot':'dist/preview';
mkdirSync(output,{recursive:true});
writeFileSync(join(output,'index.html'),html);
if(pilot)writeFileSync(join(output,'drive.html'),pilot.callback);
if(pilot?.config.starter){
  const script=`(async()=>{
    const params=new URLSearchParams(location.search);
    history.replaceState(null,'',location.pathname);
    const p=document.querySelector('p');
    try{
      if(!params.get('code')||!params.get('state'))throw Error();
      const response=await fetch('${pilot.config.starter}/meshy-return',{method:'POST',redirect:'error',credentials:'omit',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({code:params.get('code'),state:params.get('state'),iss:params.get('iss')})});
      if(!response.ok)throw Error();
      p.textContent='Return to the Meshy panel in Prop Dragon to finish connecting. You can close this tab.';
    }catch{p.textContent='Connection declined or expired. Return to Prop Dragon to try again.';}
  })()`;
  const hash=createHash('sha256').update(script).digest('base64');
  writeFileSync(join(output,'meshy-client.json'),read('preview/meshy-client.json'));
  writeFileSync(join(output,'meshy.html'),`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src ${pilot.config.starter}; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; base-uri 'none'">
    <title>Connect Meshy · Prop Dragon</title><style>body{margin:12vh auto;padding:24px;max-width:440px;font:17px/1.55 system-ui;background:#171b20;color:#f6eee8}small{color:#ffb784}</style>
    <small>PROP DRAGON · PLUGINS</small><h1>Connect Meshy</h1><p>Confirming sign-in…</p><script>${script}</script></html>`);
}
