import {listen,type Notice} from '../desktop/live.cjs';
import {formats,validateFile,supported} from './asset-transfer';
import {signal} from '@angular/core';
import type {Desktop,Usage} from './desktop';
import {workshop} from './browser-library';

type Request=Record<string,unknown>;
export type RemoteFile={id:string;name:string;size:number;sha:string;done:boolean;created:number};
type Project={id:string;name:string;files:RemoteFile[]};
type Catalog={version?:string;projects:Project[];limits:{storage:number;download:number};usage:{stored:number;download:number}};
export type GoogleFile={folder?:string;id:string;name:string;size:string;mimeType:string;modifiedTime:string};
const size=3*1024*1024;
// PKCE state and unsynced drafts are origin-bound. Never forward a callback
// across domains or derive an OAuth return URL from an arbitrary viewer host.
const config=workshop?.pilot;
function base64(value:Uint8Array){
  let bytes='';
  for(let i=0;i<value.length;i+=8192)bytes+=String.fromCharCode(...value.subarray(i,i+8192));
  return btoa(bytes);
}
const encode=(bytes:Uint8Array)=>base64(bytes).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const random=()=>encode(crypto.getRandomValues(new Uint8Array(32)));
async function sha(bytes:ArrayBuffer){return encode(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));}
const challenge=(verifier:string)=>sha(new TextEncoder().encode(verifier).buffer);
let bearer='',refresh='',until=0,initial:Catalog|undefined;
async function credentials(values:Record<string,string>){
  const result=await fetch(config!.domain+'/oauth2/token',{method:'POST',cache:'no-store',redirect:'error',
    body:new URLSearchParams({...values,client_id:config!.client}),signal:AbortSignal.timeout(35000)});
  if(!result.ok)throw Error('Session expired. Save your local work and sign in again.');
  const tokens=await result.json();
  if(!tokens.id_token)throw Error('Sign in again.');
  bearer=tokens.id_token;refresh=tokens.refresh_token??refresh;until=Date.now()+(tokens.expires_in-90)*1000;
}
export type Account={memberId:string;email?:string;communityMode?:'starters'|'catalog'|'full';plan:string;folders:boolean;optedIn:boolean;hasModel:boolean;
  usage:Pick<Usage,'owner'|'monthlyReset'|'weeklyReset'|'agent'|'render'|'bonus'|'activity'>&Partial<Pick<Usage,'breakdown'|'applied'>>};
export const account=signal<Account|undefined>(undefined);
export const liveConnected=signal(false);
export function liveUpdates(id:string,notify:(notice:Notice)=>void){
  const receive=(notice:Notice)=>{
    if(notice.kind==='offline'||notice.kind==='online')liveConnected.set(notice.kind==='online');
    notify(notice);
  };
  const stop=config?.eventHost?listen(config.eventHost,id,async()=>{
    if(Date.now()>=until&&refresh)await credentials({grant_type:'refresh_token',refresh_token:refresh});
    if(!bearer||account()?.memberId!==id)throw Error('Signed out');
    return bearer;
  },receive):window.dragon?.live?.(receive);
  return ()=>{stop?.();liveConnected.set(false);};
}
export let billingIntent:string|undefined;
const planIntent=(value:unknown)=>typeof value==='string'&&/^(?:(?:Creator|Workshop|Studio)-(?:monthly|annual)|Community-monthly|plans(?:-annual)?|return)$/.test(value)?value:undefined;
export let updatesOnly=false;
export let ownerPanel:'cloud-metrics'|'beta-invites'|undefined;
export const browserScope=()=>account()&&!account()!.folders?account()!.memberId:'';
let refreshing:Promise<void>|undefined;
// Returning from Desktop is a read only operation. A delayed refresh cannot
// overwrite a newer model, chat or consent response.
export function refreshAccount(afterBilling=false):Promise<void>|undefined{
  const before=account();
  if(!before||!config?.starter)return;
  // An account read already in flight can predate the billing transaction.
  if(afterBilling&&refreshing)return refreshing.catch(()=>{}).then(()=>{
    if(account()?.memberId===before.memberId)return refreshAccount(true);
  });
  return refreshing??=web({op:'account'},config.starter+'/starter').then(profile=>{
    if(account()===before&&profile.memberId===before.memberId)account.set(profile);
  }).finally(()=>{refreshing=undefined;});
}
export class NoChargeError extends Error{}
export async function starter(request:Request):Promise<Account & {spent?:import('./credit-estimate').Price;answer?:string;bytes?:string;name?:string;key?:string;revision?:import('./revisions').Revision}>{
  if(!config?.starter)throw Error('Cloud service unavailable.');
  const data=['model','chat'].includes(String(request.op))?{...request,provider:'propdragon-v1'}:request;
  const owner=account()?.memberId;
  const result=await web(data,config.starter+'/starter');
  if(owner!==account()?.memberId||owner&&owner!==result.memberId)throw Error('Account changed. Refresh Studio.');
  const {bytes,answer,name,key,revision,workspace,originalHash,spent,...profile}=result;
  account.set(profile);
  return result;
}
class InvitationRequired extends Error {
  constructor(readonly paused:boolean){super('invitation_required');}
}
async function web(request:Request,endpoint=config!.api+'/sync'){
  if(!config||!bearer)throw Error('Please sign in.');
  if(Date.now()>=until&&refresh)await credentials({grant_type:'refresh_token',refresh_token:refresh});
  const response=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json'},
    cache:'no-store',redirect:'error',body:JSON.stringify(request),signal:AbortSignal.timeout(35000)});
  if(response.status===429&&request.op==='projectSync')throw Error('Project transfer throttled.');
  if(response.status===401)throw Error('Save your local work and sign in again.');
  const result=await response.json();
  if(response.status===422&&result.noCharge===true)throw new NoChargeError(result.error);
  if(response.status===403&&request.op==='join'&&result.error==='invitation_required'){
    throw new InvitationRequired(result.admissionsPaused===true);
  }
  if(!response.ok)throw Error(result.error||'Pilot unavailable.');
  return result;
}
export async function enter(){
  if(!config)return true;
  if(location.origin==='https://www.propdragon.app'){
    const query=new URLSearchParams(location.search);
    const plan=planIntent(query.get('plan'));
    const intent=plan?'?plan='+plan:query.get('updates')==='1'?'?updates=1':'';
    const panel=['#plans','#plans-annual','#beta-invites','#cloud-metrics','#link-method','#test-signup'].includes(location.hash)?location.hash:'';
    location.replace('https://propdragon.app/studio'+intent+panel);
    return false;
  }
  if(location.origin!=='https://propdragon.app'||location.origin!==config.origin)return false;
  const redirect_uri=config.origin+'/studio';
  const params=new URLSearchParams(location.search);
  const testSignup=location.hash==='#test-signup';
  const manage=location.hash==='#link-method';
  const updates=params.get('updates')==='1';
  let billing=planIntent(['#plans','#plans-annual'].includes(location.hash)?location.hash.slice(1):params.get('plan'));
  const panel=location.hash==='#cloud-metrics'?'cloud-metrics':location.hash==='#beta-invites'?'beta-invites':undefined;
  history.replaceState({},'', '/studio');
  const status=document.querySelector<HTMLElement>('#login-status')!;
  const buttons=document.querySelectorAll<HTMLButtonElement>('.pilot-login button');
  // The page can paint before the Studio bundle runs. Only reveal the
  // controls once we know this visit needs input, including failed returns.
  const actions=document.querySelector<HTMLElement>('#login-actions')!;
  const disable=(value:boolean)=>{
    buttons.forEach(b=>b.disabled=value);
    actions.inert=value;
    if(!value){
      actions.hidden=false;
      status.removeAttribute('data-pending');
    }
  };
  if(!params.has('code'))status.textContent='Sign in with the address on your invitation. Existing members can sign in as usual.';
  const link=document.querySelector<HTMLButtonElement>('#link-login');
  const email=document.querySelector<HTMLButtonElement>('#email-login');
  const reset=document.querySelector<HTMLButtonElement>('#reset-login');
  const resetHelp=document.querySelector<HTMLElement>('#reset-help');
  const vaultHelp=document.querySelector<HTMLElement>('#vault-help');
  const apple=document.querySelector<HTMLButtonElement>('#apple');
  const google=document.querySelector<HTMLButtonElement>('#google')!;
  if(billing){
    const label=billing==='plans-annual'?'annual plans':billing.includes('-')?billing.replace('-',' · '):'membership plans';
    status.textContent='Sign in with your invited account to review '+label+'. No payment is taken at sign-in.';
  }
  if(updates)status.textContent='Sign in to choose whether to receive Prop Dragon news. Email updates are optional.';
  type Proof={member:string;secret:string};
  const begin=async(provider?:'Google'|'SignInWithApple'|'recovery',linking?:'first'|'second',proof?:Proof)=>{
    disable(true);
    const state=random(),verifier=random();
    try{
      sessionStorage.setItem('pilot',JSON.stringify({state,verifier,updates,panel,billing,studio:true,linking,proof}));
      const query=new URLSearchParams({client_id:config.client,response_type:'code',
        scope:'openid email profile',state,redirect_uri,code_challenge_method:'S256',code_challenge:await challenge(verifier)});
      if(provider&&provider!=='recovery')query.set('identity_provider',provider);
      else query.set('prompt','login');
      if(proof)query.set('nonce',await challenge(proof.secret));
      // Managed recovery returns to login with the same OAuth state and PKCE.
      location.assign(config.domain+(provider==='recovery'?'/forgotPassword?':'/oauth2/authorize?')+query);
    }catch{
      disable(false);
      status.textContent='Allow session storage in this tab and try again.';
    }
  };
  google.onclick=()=>begin('Google');
  if(reset)reset.onclick=()=>begin('recovery');
  if(email){
    // Following the test link from /studio changes only the fragment. Never
    // reload an open workspace or interrupt an in-flight authorization.
    window.addEventListener('hashchange',()=>{
      if(location.hash==='#test-signup'&&email.isConnected&&!email.disabled)location.reload();
    });
    const field=document.querySelector<HTMLLabelElement>('#test-address')!;
    const input=field.querySelector('input')!;
    if(testSignup&&!params.has('code')){
      google.hidden=true;
      if(apple)apple.hidden=true;
      if(link)link.hidden=true;
      if(reset)reset.hidden=true;
      if(resetHelp)resetHelp.hidden=true;
      if(vaultHelp)vaultHelp.hidden=true;
      document.querySelector<HTMLAnchorElement>('#back-to-login')!.hidden=false;
      field.hidden=false;
      input.required=true;
      status.textContent='Create an Aethercode test account with a new plus address for each scenario.';
      document.querySelector<HTMLElement>('#email-help')!.textContent=
        'Use the same address as Username. Choose Next and enter the newest email code within 3 minutes. If it expires, start sign-in again. Google uses the original mailbox.';
    }
    email.form!.onsubmit=async event=>{
      event.preventDefault();
      if(email.disabled)return;
      if(field.hidden)return begin();
      disable(true);
      try{
        const response=await fetch(config.starter+'/test-signup',{method:'POST',redirect:'error',cache:'no-store',
          headers:{'Content-Type':'application/json'},body:JSON.stringify({email:input.value.trim().toLowerCase()})});
        if(!response.ok)throw Error();
        await begin();
      }catch{
        status.textContent='Test registration unavailable. Check the exact Aethercode address or try again later.';
        disable(false);
      }
    };
  }
  if(apple)apple.onclick=()=>begin('SignInWithApple');
  const showLinkStep=()=>{
    const cancel=document.querySelector<HTMLButtonElement>('#cancel-link')!;
    buttons.forEach(b=>b.hidden=b!==link&&b!==cancel);
    document.querySelector<HTMLElement>('#email-help')!.hidden=true;
    if(resetHelp)resetHelp.hidden=true;
    if(vaultHelp)vaultHelp.hidden=true;
    link!.classList.add('next');
    cancel.onclick=()=>location.replace(redirect_uri);
  };
  if(link)link.onclick=()=>{
    showLinkStep();
    status.textContent='First, sign in with your original method. Then verify the new method using the same email. Both will open your existing projects and credits.';
    link.textContent='Verify original sign-in';
    link.onclick=()=>begin(undefined,'first');
  };
  if(!params.has('code')){
    disable(false);
    if(manage)link?.click();
    if(params.has('error')){sessionStorage.removeItem('pilot');status.textContent='Sign-in cancelled. Try again when ready.';}
    return false;
  }
  try{
    disable(true);status.textContent='Opening your private workspace…';
    const saved=JSON.parse(sessionStorage.getItem('pilot')||'null');
    sessionStorage.removeItem('pilot');
    if(!saved||saved.state!==params.get('state'))throw Error();
    billing=planIntent(saved.billing);
    await credentials({grant_type:'authorization_code',code:params.get('code')!,code_verifier:saved.verifier,redirect_uri:!saved.studio?config.origin+'/':redirect_uri});
    if(saved.linking){
      if(!link||!config.starter)throw Error();
      const endpoint=config.starter+'/starter';
      try{
        if(saved.linking==='first'){
          const {member,secret,method}=await web({op:'startLink'},endpoint);
          showLinkStep();
          status.textContent='Verified your original '+(method==='SignInWithApple'?'Apple':method)+' sign-in. Choose a different method with the same email within 10 minutes.';
          link.textContent='Verify and link new method';
          link.onclick=()=>begin(undefined,'second',{member,secret});
        }else{
          await web({op:'finishLink',member:saved.proof.member,secret:saved.proof.secret},endpoint);
          status.textContent='Sign-in methods linked. Sign in with either method to open your existing Studio.';
        }
      }catch{
        status.textContent='Could not link methods. Start with your original sign-in and use the same verified email for both. Separate memberships cannot be merged here.';
      }finally{bearer='';refresh='';disable(false);}
      return false;
    }
    if(config.starter){
      const member=await starter({op:'join'});
      updatesOnly=saved.updates===true;
      if(!updatesOnly)billingIntent=billing;
      if(member.usage?.owner&&!updatesOnly&&['cloud-metrics','beta-invites'].includes(saved.panel))ownerPanel=saved.panel;
      if(!member.folders)return true;
    }
    // A legacy storage outage must not lock a member out of Studio.
    try{initial=await web({op:'list'});}catch(e){if(!account())throw e;}
    return true;
  }catch(error){
    bearer='';refresh='';account.set(undefined);disable(false);
    status.classList.add('rejected');
    status.setAttribute('role','alert');
    if(error instanceof InvitationRequired){
      status.textContent=error.paused
        ?'This beta is invite-only. New admissions are paused. If you’re waiting to join, check with your inviter before trying again. Existing members can use their usual sign-in.'
        :'This beta is invite-only. New here? Confirm your invitation and exact email address with your inviter before trying again. Existing members can use their original sign-in method.';
    }else status.textContent='Could not open your account. Sign in again or contact support@aethercode.com.';
    const retry=document.querySelector<HTMLButtonElement>('#retry-email');
    if(retry&&error instanceof InvitationRequired&&!error.paused){
      retry.hidden=false;
      retry.onclick=()=>begin();
    }
    status.focus();
    return false;
  }
}
export class Pilot {
  hosted=!!config;
  readonly emailLogin=config?.emailLogin;
  linkMethod(){
    if(this.emailLogin)window.open(config!.origin+'/studio#link-method','_blank','noopener,noreferrer');
  }
  get active(){return (this.hosted&&(!config?.starter||!!account()?.folders))||
    !!this.desktop.api?.cloud&&this.desktop.member()?.role==='global-admin';}
  readonly driveEnabled:boolean;
  catalog=signal<Catalog|undefined>(initial);
  private token='';
  private until=0;
  private expiry?:number;
  driveReady=signal(false);
  constructor(private desktop:Desktop){this.driveEnabled=this.hosted||!!desktop.api?.cloud;}
  signOut(){
    if(!config)return;
    bearer='';refresh='';this.token='';initial=undefined;account.set(undefined);
    location.replace(config.domain+'/logout?'+new URLSearchParams({client_id:config.client,logout_uri:config.origin+'/studio'}));
  }
  async request(body:Request){
    if(this.hosted)return web(body);
    const reply=await this.desktop.api?.cloud?.(body);
    if(!reply?.value)throw Error(reply?.error||'Service unavailable.');
    return reply.value;
  }
  async refresh(){
    const before=this.catalog();
    const result=await this.request({op:'list',version:before?.version});
    if(!result.unchanged&&this.catalog()===before)this.catalog.set(result);
  }
  async create(name:string){
    const result:Catalog=await this.request({op:'create',name});
    this.catalog.set(result);
    return result.projects.at(-1)!;
  }
  async upload(project:string,file:File,progress:(msg:string)=>void){
    const raw=await validateFile(file);
    if(file.name.length>100||file.name.trim()!==file.name||/[\\/]/.test(file.name))throw Error('Use a simple file name up to 100 characters.');
    const {id}=await this.request({op:'begin',project,name:file.name,size:file.size,sha:await sha(raw)});
    for(let start=0;start<file.size;start+=size){
      progress('Saving '+Math.floor(100*start/file.size)+'%');
      const result=await this.request({op:'write',project,file:id,n:start/size,bytes:base64(new Uint8Array(raw.slice(start,start+size)))});
      if(result.projects)this.catalog.set(result);
    }
  }
  async read(project:string,file:RemoteFile,progress:(msg:string)=>void){
    const raw=new Uint8Array(file.size);
    for(let start=0;start<file.size;start+=size){
      progress('Opening '+Math.floor(100*start/file.size)+'%');
      const {bytes}=await this.request({op:'read',project,file:file.id,n:start/size});
      raw.set(Uint8Array.from(atob(bytes),x=>x.charCodeAt(0)),start);
    }
    if(await sha(raw.buffer)!==file.sha)throw Error('File integrity check failed.');
    return new File([raw],file.name,{type:formats.mime(file.name),lastModified:file.created});
  }
  async remove(project:string,file:string){this.catalog.set(await this.request({op:'remove',project,file}));}
  private attempt=0;
  cancel(){this.attempt++;}
  async connect(){
    const attempt=++this.attempt;
    const popup=this.hosted?window.open('about:blank','_blank'):null;
    if(this.hosted&&!popup)throw Error('Allow the Google sign-in popup and try again.');
    try{
      const verifier=random();
      const {url,state}=await this.request({op:'driveStart',challenge:await challenge(verifier)});
      if(popup){
        if(new URL(url).origin!=='https://accounts.google.com')throw Error('Invalid Google destination.');
        popup.opener=null;popup.location.replace(url);
      }
      for(let i=0;i<98;i++){
        await new Promise(resolve=>setTimeout(resolve,3000));
        if(this.attempt!==attempt)throw Error('Cancelled');
        const r=await this.request({op:'driveFinish',state,verifier});
        if(this.attempt!==attempt){await this.disconnect();throw Error('Cancelled');}
        if(r.waiting)continue;
        this.token=r.access||'';
        const lifetime=1000*Math.min(3600,r.seconds??3500);
        this.until=Date.now()+lifetime;
        window.clearTimeout(this.expiry);
        this.expiry=window.setTimeout(()=>{this.driveReady.set(false);this.token='';},lifetime);
        this.driveReady.set(true);return;
      }
      throw Error('Drive connection timed out.');
    }finally{popup?.close();}
  }
  async disconnect(){
    window.clearTimeout(this.expiry);this.driveReady.set(false);this.token='';this.until=0;
    if(!this.hosted)await this.request({op:'driveClose'});
  }
  private async google(path:string,params:Record<string,string>){
    if(!this.driveReady()||Date.now()>=this.until){this.driveReady.set(false);throw Error('Reconnect Google Drive.');}
    const url='https://www.googleapis.com/drive/v3/files'+path+'?'+new URLSearchParams(params);
    if(!this.hosted)return this.request({op:'driveGet',url});
    const response=await fetch(url,{method:'GET',headers:{Authorization:'Bearer '+this.token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(60000)});
    if(!response.ok){if(response.status===401)this.driveReady.set(false);throw Error('Drive unavailable. Check your access or reconnect.');}
    if(params['alt']!=='media')return response.json();
    const length=Number(response.headers.get('content-length'));
    if(length>64*1024*1024)throw Error('File too large.');
    return {bytes:new Uint8Array(await response.arrayBuffer())};
  }
  async driveList(id:string,continueReading=()=>true){
    if(!/^[\w-]{1,160}$/.test(id))throw Error('Invalid Google folder.');
    const files:GoogleFile[]=[];
    let pageToken='';
    const seen=new Set<string>();
    do{
      if(!continueReading())throw Error('Stopped reading Drive.');
      if(seen.has(pageToken))throw Error('Drive returned a repeated page. Refresh and retry.');
      seen.add(pageToken);
      const result=await this.google('',{q:"'"+id+"' in parents and trashed=false",
        fields:'nextPageToken,incompleteSearch,files(id,name,size,mimeType,modifiedTime)',pageSize:'200',orderBy:'folder,name_natural',
        supportsAllDrives:'true',includeItemsFromAllDrives:'true',...pageToken?{pageToken}:{}});
      if(result.incompleteSearch)throw Error('Drive returned an incomplete listing. Select a smaller folder.');
      files.push(...result.files.filter((f:GoogleFile)=>f.mimeType==='application/vnd.google-apps.folder'||supported(f.name)||/\.blend$/i.test(f.name)));
      pageToken=result.nextPageToken;
    }while(pageToken);
    return files;
  }
  async driveTree(root:string,active:()=>boolean,progress:(count:number,folders:number)=>void){
    const todo=[{id:root,path:''}],seen=new Set<string>(),files=new Map<string,GoogleFile>();
    for(let i=0;i<todo.length&&active();i++){
      const {id,path}=todo[i];
      if(seen.has(id))continue;
      seen.add(id);
      for(const file of await this.driveList(id,active)){
        if(file.mimeType==='application/vnd.google-apps.folder')todo.push({id:file.id,path:path+file.name+'/'});
        else files.set(file.id,{...file,folder:path});
      }
      progress(files.size,seen.size);
    }
    return [...files.values()];
  }
  async driveRead(file:GoogleFile){
    if(!/^[\w-]+$/.test(file.id)||!(Number(file.size)>0&&Number(file.size)<=64*1024*1024))throw Error('Choose an asset up to 64 MiB.');
    const {bytes}=await this.google('/'+file.id,{alt:'media',supportsAllDrives:'true'});
    if(bytes.length!==Number(file.size))throw Error('Drive file changed. Refresh this folder.');
    return new File([bytes],file.name,{type:formats.mime(file.name),lastModified:Date.parse(file.modifiedTime)});
  }
}

// Only the signed Desktop bridge can access the connected desktop endpoint.
export async function memberRequest(request:Request){
  if(config?.starter){
    const result=await web(request,config.starter+'/starter');
    if(!result.workspace)throw Error('Workspace unavailable.');
    if((request.op==='organize'||request.op==='tune'||request.op==='concept')&&result.usage)account.update(p=>p&&({...p,usage:result.usage,hasModel:result.hasModel??p.hasModel}));
    return result;
  }
  if(!workshop&&window.dragon?.workspace){
    const {value,error}=await window.dragon.workspace(request);
    if(!value)throw Error(error||'Workspace unavailable.');
    return value;
  }
  throw Error('Sign in to use your shared workspace.');
}
