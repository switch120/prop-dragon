'use strict';
// Entry point only for a temporary development copy. No real identity config,
// signing key, Keychain data, member credentials or external browser launches.
const {app,dialog,shell,Notification}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.dirname(__dirname);
assert(!app.isPackaged&&/^\/private\/tmp\/pd-beta-[\w-]+$/.test(root));
assert.equal(app.getPath('userData'),path.join(root,'profile'));
const config=require('./identity.json');
assert.equal(config.clientId,'example');
const saved=path.join(root,'remembered');
const jose=require('jose');
const key=jose.generateKeyPair('RS256');
const fixture=global.beta={external:[],unexpected:[],offline:false,usageReads:[]};
app.setPath('home',root);
app.on('browser-window-created',(_event,w)=>{
  w.show=()=>{};
  w.focus=()=>{};
  w.webContents.setBackgroundThrottling(false);
});
Notification.isSupported=()=>false;
dialog.showMessageBox=async(_win,o)=>({response:o.buttons?.[1]==='Sign out'?1:0});
shell.openExternal=async href=>{
  const target=new URL(href);
  if(target.origin===config.domain&&target.pathname==='/oauth2/authorize'){
    fixture.nonce=target.searchParams.get('nonce');
    assert.equal(target.searchParams.get('redirect_uri'),'http://localhost:42173/callback');
    fixture.external.push('http://localhost:42173/callback?code=fixture&state='+encodeURIComponent(target.searchParams.get('state')));
  }else if(['https://propdragon.app/studio#plans','https://propdragon.app/studio#plans-annual'].includes(href))fixture.external.push(href);
  else fixture.unexpected.push('external navigation');
};
// Use the same dependency boundaries as the auth tests. The production
// account validator and callback listener still run inside Electron.
const auth=require('./auth.cjs'),create=auth.createAuth;
auth.createAuth=(cfg,deps)=>create(cfg,{...deps,jose:{...jose,createRemoteJWKSet:()=>async()=>(await key).publicKey},
  signRequest:async()=>'fixture',
  store:{
    save:async({id})=>fs.writeFileSync(saved,id,{mode:0o600}),
    read:async()=>fs.existsSync(saved)?{id:fs.readFileSync(saved,'utf8'),refresh:'fixture'}:null,
    remove:async()=>{
      if(fixture.delayRemoval){
        await new Promise(resolve=>setTimeout(resolve,800));
        fixture.delayRemoval=false;
      }
      fs.rmSync(saved,{force:true});
    }
  }});
const localFetch=global.fetch;
global.fetch=async(url,options)=>{
  if(new URL(url).origin==='http://127.0.0.1:19150')return localFetch(url,options);
  const {member,meter,workspace,denied}=fixture.data;
  if(url===config.domain+'/oauth2/token'){
    const claims={sub:member.id,email:member.email,email_verified:true,'cognito:username':member.email,
      token_use:'id',nonce:fixture.nonce};
    const id_token=await new jose.SignJWT(claims).setProtectedHeader({alg:'RS256'})
      .setIssuedAt().setIssuer(config.issuer).setAudience(config.clientId).setExpirationTime('10m')
      .sign((await key).privateKey);
    return Response.json({id_token,refresh_token:'fixture'});
  }
  if(url===config.domain+'/oauth2/revoke')return Response.json({});
  if(url===config.apiUrl+'/me')return denied?Response.json({error:denied},{status:403}):Response.json({member});
  if(url===config.communityUrl+'/me/usage'){
    fixture.usageReads.push(meter.plan);
    return fixture.offline?new Response(null,{status:503}):Response.json(meter);
  }
  if(url===config.starterUrl+'/desktop'){
    const {op}=JSON.parse(options.body);
    if(op==='reportBug'){
      const report=JSON.parse(options.body);
      assert.equal(report.message,'Synthetic desktop preview froze.');
      assert.equal(report.area,'Models');
      assert.equal(report.version,require('./package.json').version);
      return Response.json({workspace:true,receipt:'PD-123456789ABC'});
    }
    if(op==='workspace')return fixture.quotaOffline?new Response(null,{status:503}):Response.json(workspace);
    if(['projectSync','history','gallery','community'].includes(op))return Response.json({workspace:true,items:[]});
    fixture.unexpected.push('workspace '+op);
  }else fixture.unexpected.push('account request');
  return new Response(null,{status:403});
};
fixture.data=require('../actor.json');
require('./main.cjs');
