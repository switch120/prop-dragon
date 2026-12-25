// Local development identity only. Never import/export a signing key, change
// Keychain access controls or replace a configured identity with ad hoc signing.
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,openSync,closeSync,readSync} from 'node:fs';
import {join,basename} from 'node:path';
import {writeFile} from 'node:fs/promises';

export function validatedIdentity(value,available){
  const pin=value.trim().toUpperCase();
  if(!/^[A-F0-9]{40}$/.test(pin))throw Error('Expected the certificate fingerprint in desktop/signing.local.');
  if(!available.split('\n').some(line=>line.includes(' '+pin+' "Apple Development: ')))
    throw Error('Pinned Apple Development certificate is unavailable. Check Keychain and desktop/signing.local.');
  return pin;
}

export function signingIdentity(){
  let raw;
  try{raw=readFileSync(new URL('./signing.local',import.meta.url),'utf8');}
  catch(error){if(error.code==='ENOENT')return null;throw error;}
  const available=execFileSync('/usr/bin/security',['find-identity','-v','-p','codesigning'],{encoding:'utf8'});
  return validatedIdentity(raw,available);
}

// Only sign executable code and its containing bundles. The studio also
// contains binary sample assets, fonts and database resources.
function code(file){
  if(/\.(app|framework)$/.test(file))return true;
  const header=Buffer.alloc(4);
  const fd=openSync(file,'r');
  try{readSync(fd,header,0,4,0);}finally{closeSync(fd);}
  return ['cffaedfe','feedfacf','cafebabe','cafebabf','bebafeca','bfbafeca'].includes(header.toString('hex'));
}

export async function signLocal(app,identity,tmp){
  if(!identity){
    console.warn('No signing.local configured. Ad hoc builds can cause repeated Keychain prompts.');
    execFileSync('/usr/bin/codesign',['--force','--deep','--sign','-',app]);
  }else{
    const plist=async(name,keys)=>{
      const file=join(tmp,name+'.plist');
      await writeFile(file,'<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>'+
        keys.map(k=>'<key>com.apple.security.'+k+'</key><true/>').join('')+'</dict></plist>');
      return file;
    };
    const main=await plist('app-rights',['cs.allow-jit','device.camera','device.audio-input']);
    const jit=await plist('javascript-rights',['cs.allow-jit']);
    const empty=await plist('native-rights',[]);
    const {sign}=await import('@electron/osx-sign');
    await sign({app,identity,platform:'darwin',type:'development',preAutoEntitlements:false,
      preEmbedProvisioningProfile:false,batchCodesignCalls:true,strictVerify:true,
      ignore:file=>!code(file),
      optionsForFile:file=>({timestamp:'none',hardenedRuntime:true,entitlements:
        file===app?main:(file.endsWith(' (Renderer).app')||file.endsWith('/Prop Dragon Helper.app'))?jit:empty})});
    const info=spawnSync('/usr/bin/codesign',['-dr','-',app],{encoding:'utf8'});
    const requirement=info.stdout+info.stderr;
    if(info.status!==0||!requirement.includes('identifier "com.aethercode.prop-dragon"')||
       !requirement.includes('anchor apple')||!requirement.includes('certificate leaf')||requirement.includes('cdhash'))
      throw Error('Expected a stable Apple signing requirement for Prop Dragon.');
    console.log('Verified stable local Apple Development signing identity.');
  }
  execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',app]);
  // Electron forks Studio and the Codex worker through its generic helper.
  // A valid signature alone doesn't prove V8 can allocate its code range.
  const name=basename(app,'.app')+' Helper';
  const helper=join(app,'Contents/Frameworks',name+'.app/Contents/MacOS',name);
  execFileSync(helper,['-e','require("node:crypto").randomUUID()'],{
    env:{ELECTRON_RUN_AS_NODE:'1',PATH:'/usr/bin:/bin'},timeout:15000
  });
}
