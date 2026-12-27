// Keep development and release identities separate. Never import/export a signing key, change
// Keychain access controls or replace a configured identity with ad hoc signing.
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,openSync,closeSync,readSync} from 'node:fs';
import {join,basename} from 'node:path';
import {writeFile} from 'node:fs/promises';

export function signingMode(args){
  if(!args.length)return 'development';
  if(args.length===1&&args[0]==='--local')return 'local';
  if(args.length===1&&args[0]==='--developer-id')return 'distribution';
  throw Error('Choose only one package mode: --local, --developer-id or no flag.');
}

function signingConfig(mode){
  if(mode==='distribution')return {file:'developer-id.local',kind:'Developer ID Application'};
  if(mode==='development')return {file:'signing.local',kind:'Apple Development'};
  throw Error('Unknown signing configuration.');
}

export function validatedIdentity(value,available,mode='development'){
  const {file,kind}=signingConfig(mode);
  const pin=value.trim().toUpperCase();
  if(!/^[A-F0-9]{40}$/.test(pin))throw Error('Expected the certificate fingerprint in desktop/'+file+'.');
  if(!available.split('\n').some(line=>line.includes(' '+pin+' "'+kind+': ')))
    throw Error('Pinned '+kind+' certificate is unavailable. Check Keychain and desktop/'+file+'.');
  return pin;
}

export function signingIdentity(mode='development'){
  const {file,kind}=signingConfig(mode);
  let raw;
  try{raw=readFileSync(new URL('./'+file,import.meta.url),'utf8');}
  catch(error){
    if(error.code!=='ENOENT')throw error;
    if(mode==='development')return null;
    throw Error('Set desktop/'+file+' to the fingerprint of a valid '+kind+' certificate.');
  }
  const available=execFileSync('/usr/bin/security',['find-identity','-v','-p','codesigning'],{encoding:'utf8'});
  return validatedIdentity(raw,available,mode);
}

export function checkDistribution(details){
  if(!/^Identifier=com\.aethercode\.prop-dragon$/m.test(details)||
     !/^Authority=Developer ID Application: .+$/m.test(details)||
     !/^CodeDirectory .*flags=.*\(.*\bruntime\b.*\)/m.test(details)||!/^Timestamp=.+$/m.test(details))
    throw Error('Expected timestamped Developer ID Application signing and hardened runtime for connected Prop Dragon.');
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

export async function signApp(app,identity,tmp,mode){
  const release=mode==='distribution';
  if(release&&!identity)throw Error('Developer ID Application identity required.');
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
    await sign({app,identity,platform:'darwin',type:mode,preAutoEntitlements:false,
      preEmbedProvisioningProfile:false,batchCodesignCalls:true,strictVerify:true,
      ignore:file=>!code(file),
      optionsForFile:file=>({timestamp:release?undefined:'none',hardenedRuntime:true,entitlements:
        file===app?main:(file.endsWith(' (Renderer).app')||file.endsWith('/Prop Dragon Helper.app'))?jit:empty})});
    const info=spawnSync('/usr/bin/codesign',['-dr','-',app],{encoding:'utf8'});
    const requirement=info.stdout+info.stderr;
    if(info.status!==0||!requirement.includes('identifier "com.aethercode.prop-dragon"')||
       !requirement.includes('anchor apple')||!requirement.includes('certificate leaf')||requirement.includes('cdhash'))
      throw Error('Expected a stable Apple signing requirement for Prop Dragon.');
    if(release){
      const details=spawnSync('/usr/bin/codesign',['-dv','--verbose=4',app],{encoding:'utf8'});
      if(details.status!==0)throw Error('Cannot inspect distribution signature.');
      checkDistribution(details.stderr);
      console.log('Developer ID signature checked. Notarization and Gatekeeper assessment still required.');
    }else console.log('Verified stable local Apple Development signing identity.');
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
