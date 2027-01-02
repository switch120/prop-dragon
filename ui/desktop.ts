import {workshop} from './browser-library';
import {planRefresh,type UsageNotice} from './plan-refresh';
import {computed, DestroyRef, inject, Injectable, signal} from '@angular/core';

export type Tool = 'Blender'|'Godot';
export type Page = 'General'|'Performance'|'Usage'|'Account'|'Members';
export const plans=['Community','Creator','Workshop','Studio'] as const;
export type Profile = {displayName:string;studioName:string;notifyReviews:boolean};
type GenerationChange = {privateOnly:boolean;revision:string};
export type GenerationPreference = GenerationChange & {reuseEnabled:false;conflict?:true};
export type Member = Partial<Profile> & {
  id:string;email:string;role:'member'|'global-admin';plan:typeof plans[number];
  status:'active'|'suspended';marketingOptIn:boolean;marketingUpdatedAt:string|null;
  createdAt:string;lastSeenAt:string;
};
export type MemberChange={id:string;plan:Member['plan']}|{id:string;status:Member['status']};
type Pool = {issued:number;spent:number;remaining:number};
export type CreditPool='agent'|'render';
type Order={pool:CreditPool;cents:number;revision:string};
type Credits=Record<CreditPool,number>;
export type Usage = {
  activity?:{day:string;agent:number;bonus:number;render:number}[];
  extra?:{discount:number;size:number;prices:Credits;revision:string;test:Credits;purchased:Credits};
  pilot:true;pending?:true;owner:boolean;plan:Member['plan'];asOf:string;monthlyReset:string;weeklyReset:string;
  privateGeneration:boolean;communityModels:boolean;agent:Pool;render:Pool;bonus:Pool;applied:number;
  equivalent:{agent:number;render:number;breakdown:Record<'discuss'|'labels'|'plan'|'review'|'baseline'|'edit'|'render',number>};
  breakdown:Record<'discuss'|'labels'|'plan'|'review'|'baseline'|'edit'|'render',number>;
};
export type Report = {
  tool:Tool; measuredAt:string; unit:string; runs:number; metalSkipped?:boolean;
  results:{backend:string;median:number;samples:number[];adapter?:string;gpu?:string}[];
};
export type ChatProvider='default'|'codex'|'openai';
export type PlaytestPreset={id:string;name:string;options:string[];available:boolean};
export type PlaytestSettings={selected:string;presets:PlaytestPreset[];limited:boolean;missing:boolean;
  options:{id:string;flag:string;label:string;source:string;line:number;note?:string}[]};
export type PlaytestChange={action:'select'|'delete';id:string}|{action:'save';id?:string;name:string;options:string[]};
type GameState={
  watching?:string[];parallel?:GameState;
  progress?:{background?:boolean;stage?:string;percent?:number;asset?:string;updatedMs?:number;cacheMs?:number;cold?:boolean;paused?:boolean;copying?:boolean};
  report?:Omit<import('../api/game-runs').GameReport,'outcome'>&{outcome?:string;unsaved?:boolean};phase:'idle'|'importing'|'running'|'stopping';project?:string;error?:string};
type Status = {
  game?:GameState;
  provider?:ChatProvider;
  version:string; python:boolean; blender:boolean; godot:boolean; native:boolean;
  reports:Partial<Record<Tool,Report>>;
};
export type ExitRisk='recording'|'sound'|'performance'|'game'|'model'|'conflict'|'waiting'|'assets'|'profile'|'details'|'message'|'decision'|'unknown';
type Reply<T> = Promise<{value?:T; error?:string}>;
export type GameCompatibility={canPatchThrows?:boolean;redirectedSounds?:string[]|null};
export type GameChangeStatus=GameCompatibility&{
  undo:string[];installed?:string[];reviewAgain?:string[];restoredTokens?:string[];
  files?:{path:string;state:string}[];
  activity?:{paths:string[];appliedAt?:number;restoredAt?:number}[];
  cancelled?:boolean;applied?:number;restored?:number;
};
interface DesktopBridge {
  companion?(action:'still'|'idle'|'pause'|'resume'|'float'|'dock'):Reply<string|boolean|{shortcut:boolean}>;
  companionEvent?(callback:(event:'ask'|'docked'|'ready')=>void):()=>void;
  readPaste?(png:Uint8Array):Reply<string>;
  foundation?(request:{name:string;recipe:import('./foundation').Recipe}):Reply<string>;
  workspace?(request:Record<string,unknown>):Reply<any>;
  cloud?(request:Record<string,unknown>):Reply<any>;
  member():Reply<Member>;
  creationImport?(request:import('./creation-import').ImportRequest):Reply<import('./creation-import').ImportReply>;
  assetHistory?(request:import('./history-types').HistoryRequest):Reply<import('./history-types').HistoryState>;
  playtestPreset?(request:{project:string;preset?:PlaytestChange}):Reply<PlaytestSettings>;
  revealGame?(project:string):Reply<boolean>;
  playGame?(project:string):Reply<GameState>;
  stopGame?(id:string):Reply<GameState>;
  joinImport?(id:string):Reply<GameState>;
  backgroundImport?(request:{project:string;enabled:boolean}):Reply<GameState>;
  pauseImport?(paused:boolean,id:string):Reply<GameState>;
  gameState?(callback:(state:GameState)=>void):()=>void;
  gameChanges?(request:{project:string;action:'status'|'undo'|'apply';items?:{token:string;digest:string;key:string}[]}):
    Reply<GameChangeStatus>;
  provider?(choice:ChatProvider):Reply<boolean>;
  usage?():Reply<Usage>;
  live?(callback:(notice:import('../desktop/live.cjs').Notice)=>void):()=>void;
  usageChanged?(callback:(reason?:UsageNotice)=>void):()=>void;
  testRefill?(order:Order):Reply<Usage>;
  saveProfile(profile:Profile):Reply<Member>;
  generation():Reply<GenerationPreference|null>;
  saveGeneration(change:GenerationChange):Reply<GenerationPreference>;
  remembered():Reply<boolean>;
  remember(enabled:boolean):Reply<boolean>;
  consent(enabled:boolean):Reply<Member>;
  members(cursor?:string):Reply<{members:Member[];cursor:string|null}>;
  manage(change:MemberChange):Reply<Member>;
  signOut(flags?:ExitRisk[]):Reply<boolean>;
  status():Reply<Status>;
  add():Reply<string>;
  stop(flags?:ExitRisk[]):Reply<boolean>;
  recover():Reply<boolean>;
  render():Reply<{seconds:number;triangles:number;recorded?:boolean}>;
  compare(tool:Tool):Reply<Report>;
  save():Reply<boolean>;
  progress(callback:(message:string)=>void):()=>void;
  settings(callback:(page:Page)=>void):()=>void;
}
declare global { interface Window { dragon?:DesktopBridge } }

// Local display preferences are independent from the project registry, credentials and provider logins.
@Injectable({providedIn:'root'})
export class Preferences {
  private readonly key='prop-dragon:local:preferences';
  private load() {
    try {
      const data=JSON.parse(localStorage.getItem(this.key)??'{}');
      return {explicitStartup:data?.explicitStartup===true||data?.home===true||data?.restore===false,home:data?.home===true,compact:data?.compact===true, restore:data?.restore!==false, companion:data?.companion!==false, still:data?.still===true};
    } catch {return {explicitStartup:false,home:false,compact:false,restore:true,companion:true,still:false};}
  }
  private values=signal(this.load());
  compact=computed(()=>this.values().compact);
  explicitStartup=computed(()=>this.values().explicitStartup);
  home=computed(()=>this.values().home);
  restore=computed(()=>this.values().restore);
  companion=computed(()=>this.values().companion);
  still=computed(()=>this.values().still);
  failed=signal(false);
  set(key:'home'|'compact'|'restore'|'companion'|'still',enabled:boolean) {
    this.values.update(previous=>({...previous,[key]:enabled,explicitStartup:previous.explicitStartup||key==='home'||key==='restore'}));
    try { localStorage.setItem(this.key,JSON.stringify(this.values()));this.failed.set(false); }
    catch { this.failed.set(true); }
  }
}

@Injectable({providedIn:'root'})
export class Desktop {
  readonly appleKeys=/^(Mac|iPhone|iPad|iPod)/.test(navigator.platform);
  readonly browser=!!workshop;
  readonly api=this.browser?undefined:window.dragon;
  readonly sampleThumb=workshop?.thumb??'/api/projects/workshop/assets/rig/preview';
  readonly hasAccount=typeof this.api?.member==='function';
  readonly edition=this.browser?'browser':this.hasAccount?'desktop':'self-hosted';
  member=signal<Member|null>(null);
  readonly hasUsage=typeof this.api?.usage==='function';
  usage=signal<Usage|null>(null);
  planMessage=signal('');
  private readonly returns=planRefresh(()=>void this.syncUsage(true),
    ()=>this.usage()?.plan??this.member()?.plan,text=>this.planMessage.set(text));
  private queuedUsage=false;
  private finishUsage(){
    this.usageBusy.set(false);
    if(this.queuedUsage){
      this.queuedUsage=false;
      void this.syncUsage(true);
    }
  }
  usageBusy=signal(false);
  usageError=signal('');
  refillNotice=signal('');
  async testRefill(order:Order){
    if(this.accountLocked()||!this.api?.testRefill||this.usageBusy()||this.usageError()||!this.usage()?.owner)return;
    this.usageBusy.set(true);
    this.refillNotice.set('');
    try{
      const {value}=await this.api.testRefill(order);
      if(!value?.extra)throw Error();
      this.usage.set(value);
      this.refillNotice.set('Added '+value.extra.size+' test '+(order.pool==='agent'?'Agent':'Render')+' credits. No charge.');
    }catch{this.usageError.set('Refill unconfirmed. Refresh before trying again.');}
    finally{this.finishUsage();}
  }
  private lastUsage=0;
  async syncUsage(force=false){
    const read=this.api?.usage;
    if(!read||(!force&&Date.now()-this.lastUsage<2500))return;
    // A request started before focus may still return the old balance.
    if(this.usageBusy()){if(force)this.queuedUsage=true;return;}
    this.usageBusy.set(true);
    let plan:Member['plan']|undefined;
    try{
      const {value,error}=await read();
      if(!value)this.usageError.set(error||'Could not sync usage.');
      else{
        plan=value.plan;
        if(this.usage()?.plan!==plan)this.planMessage.set('');
        this.usage.set(value);
        this.usageError.set(value.pending?'Local activity is waiting to sync.':'');
        this.lastUsage=Date.now();
      }
    }catch{this.usageError.set('Could not sync usage.');}
    finally{
      if(!this.queuedUsage)this.returns.received(plan);
      this.finishUsage();
    }
  }
  accountName=computed(()=>this.member()?.displayName||this.member()?.email||'');
  initial=computed(()=>Array.from(this.accountName())[0]?.toUpperCase());
  admin=computed(()=>this.member()?.role==='global-admin' && this.member()?.status==='active');
  accountBusy=signal(false);
  accountError=signal('');
  remembered=signal<boolean|null>(null);
  deviceBusy=signal(false);
  deviceError=signal('');
  accountLocked=computed(()=>this.playing()||this.gameBusy());
  canSignOut=computed(()=>!this.accountLocked()&&!this.accountBusy()&&!this.deviceBusy()&&!this.busy());
  readonly tools:Tool[]=['Blender','Godot'];
  state=signal<Status|null>(null);
  game=signal<GameState>({phase:'idle'});
  gameBusy=signal(false);
  playing=computed(()=>this.game().phase!=='idle');
  private gameRevision=0;
  async playtestPreset(project:string,preset?:PlaytestChange){
    const request=this.api?.playtestPreset;
    if(!request||preset&&this.gameBusy())return;
    if(preset)this.gameBusy.set(true);
    try{
      const {value,error}=await request({project,...(preset?{preset}:{})});
      if(error)this.notice(error,true);
      return value;
    }catch{this.notice('Could not reach the playtest settings.',true);return;}
    finally{if(preset)this.gameBusy.set(false);}
  }
  async play(project:string){
    const api=this.api;
    if(!api?.playGame||!api.stopGame||this.gameBusy())return;
    if(this.playing()&&!this.game().progress?.background)return this.stopRun(this.game());
    if(this.playing()&&this.game().project!==project)return;
    return this.gameAction(()=>api.playGame!(project));
  }
  stopRun(job:GameState){
    const stop=this.api?.stopGame,id=job.report?.id;
    if(!stop||!id||this.gameBusy()||job.phase==='idle')return;
    return this.gameAction(()=>stop(id));
  }
  backgroundImport(project:string,enabled:boolean){
    const configure=this.api?.backgroundImport;
    if(!configure||this.gameBusy())return;
    return this.gameAction(()=>configure({project,enabled}));
  }
  playWhenReady(){
    const play=this.api?.joinImport,g=this.game(),id=g.report?.id;
    if(!play||!id||this.gameBusy()||g.phase!=='importing'||!g.progress?.background)return;
    return this.gameAction(()=>play(id));
  }
  pauseImport(paused:boolean,job=this.game()){
    const pause=this.api?.pauseImport,id=job.report?.id;
    if(!pause||!id||this.gameBusy()||job.phase!=='importing')return;
    return this.gameAction(()=>pause(paused,id));
  }
  private async gameAction(request:()=>Reply<GameState>){
    this.gameBusy.set(true);
    this.notice('');
    const revision=this.gameRevision;
    try{
      const {value,error}=await request();
      if(value&&revision===this.gameRevision)this.game.set(value);
      if(error)this.notice(error,true);
    }catch{this.notice('Could not reach the game launcher.',true);}
    finally{this.gameBusy.set(false);}
  }
  busy=signal('');
  message=signal('');
  failed=signal(false);
  hasResults=computed(()=>this.tools.some(tool=>!!this.state()?.reports[tool]));
  private revision=0;
  private timer?:ReturnType<typeof setTimeout>;

  constructor(){
    const destroy=inject(DestroyRef);
    if(this.api){
      if(this.hasUsage&&this.api.usageChanged){
        const online=()=>this.returns.notice('online');
        window.addEventListener('online',online);
        destroy.onDestroy(this.api.usageChanged(this.returns.notice));
        destroy.onDestroy(()=>{
          window.removeEventListener('online',online);
          this.queuedUsage=false;
          this.returns.dispose();
        });
      }
      if(this.api.gameState)destroy.onDestroy(this.api.gameState(state=>{
        this.gameRevision++;this.game.set(state);
        if(state.error)this.notice(state.error,true);
      }));
      destroy.onDestroy(this.api.progress(text=>this.message.set(text)));
      destroy.onDestroy(()=>clearTimeout(this.timer));
      void this.refresh();
      void this.refreshMember();
    }
  }
  refreshMember(){
    return this.requestMember(api=>api.member(),'Could not load your account.',true);
  }
  saveProfile(profile:Profile){
    return this.requestMember(async api=>{
      const reply=await api.saveProfile(profile);
      const saved=reply.value;
      if(saved&&(saved.displayName!==profile.displayName||saved.studioName!==profile.studioName||
          saved.notifyReviews!==profile.notifyReviews)){
        return {error:'Could not confirm your changes. Refresh your account and try again.'};
      }
      return reply;
    },'Could not save your profile.');
  }
  setConsent(enabled:boolean){
    return this.requestMember(api=>api.consent(enabled),'Could not save your email preference.');
  }
  private async requestMember(request:(api:DesktopBridge)=>Reply<Member>,fallback:string,refresh=false){
    const api=this.api;
    if(!this.hasAccount||!api||this.accountBusy()||(!refresh&&this.accountLocked()))return false;
    this.accountBusy.set(true);
    this.accountError.set('');
    try {
      const {value,error}=await request(api);
      if(value&&(!this.member()||this.member()?.id===value.id))this.member.set(value);
      else this.accountError.set(error||fallback);
    }catch{this.accountError.set(fallback);}
    finally{
      if(refresh&&this.accountError())this.member.set(null);
      this.accountBusy.set(false);
    }
    return !this.accountError();
  }
  async syncDevice(enabled?:boolean){
    const api=this.api;
    if(!api||this.deviceBusy()||(enabled!==undefined&&this.accountLocked()))return;
    this.deviceBusy.set(true);
    this.deviceError.set('');
    const fallback=enabled===undefined?'Could not check this Mac’s sign-in setting.':'Could not change this Mac’s sign-in setting.';
    try{
      const {value,error}=await (enabled===undefined?api.remembered():api.remember(enabled));
      if(typeof value==='boolean')this.remembered.set(value);
      else this.deviceError.set(error||fallback);
    }catch{this.deviceError.set(fallback);}
    finally{
      if(enabled===undefined&&this.deviceError())this.remembered.set(null);
      this.deviceBusy.set(false);
    }
  }
  exitReview?:()=>{flags:ExitRisk[];review:()=>void};
  private async confirmExit(action:'stop'|'signOut'){
    const api=this.api!;
    if(!this.hasAccount)return api[action]();
    let state;
    try{state=this.exitReview?.();}catch{/* Keep the native fallback if a panel is unavailable. */}
    const result=await api[action](state?.flags);
    if(result.value===false&&!result.error&&state?.flags.length)state.review();
    return result;
  }
  async signOut(){
    if(!this.api||!this.canSignOut())return;
    this.accountBusy.set(true);
    try{
      const {error}=await this.confirmExit('signOut');
      if(error)this.notice(error,true);
    }catch{this.notice('Could not sign out. Please try again.',true);}
    finally{this.accountBusy.set(false);}
  }
  ready(tool:Tool){
    const s=this.state();
    return s?.native && s.python && (tool==='Blender'?s.blender:s.godot);
  }
  async refresh(){
    if(!this.api)return;
    const seq=++this.revision,gameRevision=this.gameRevision;
    try {
      const {value,error}=await this.api.status();
      if(seq!==this.revision)return;
      if(value){
        this.state.set(value);
        if(value.game&&gameRevision===this.gameRevision)this.game.set(value.game);
      }
      else this.notice(error||'Could not check local tools.',true);
    }catch{if(seq===this.revision)this.notice('Could not check local tools.',true);}
  }
  private notice(text:string,error=false){
    clearTimeout(this.timer);
    this.failed.set(error);
    this.message.set(text);
    if(text&&!error)this.timer=setTimeout(()=>this.message.set(''),6000);
  }
  async run(action:'stop'|'recover'|'add'|'render'|'save'|Tool){
    const api=this.api;
    if(!api||this.busy()||(action==='stop'&&this.accountLocked()))return;
    const labels={stop:'Stopping Studio…',recover:'Reconnecting…',add:'Adding folder…',render:'Rendering previews…',
      save:'Saving benchmark results…',Blender:'Starting Blender…',Godot:'Starting Godot…'};
    this.busy.set(action);
    clearTimeout(this.timer);
    this.failed.set(false);
    this.message.set(labels[action]);
    try {
      if(action==='render'){
        const {value,error}=await api.render();
        if(error)this.notice(error,true);
        else this.notice(value?'Rendered '+value.triangles.toLocaleString()+' triangles in '+value.seconds+' s. Saved in Finder.'+(value.recorded===false?' Usage could not be recorded.':''):'');
      }else if(action==='Godot'||action==='Blender'){
        const {value,error}=await api.compare(action);
        if(error)this.notice(error,true);
        else if(value){
          this.state.update(s=>s&&({...s,reports:{...s.reports,[action]:value}}));
          this.notice(action+' benchmark complete.');
        }
      }else{
        const {value,error}=action==='stop'?await this.confirmExit('stop'):await api[action]();
        if(error)this.notice(error,true);
        else this.notice(!value?'':action==='add'?'Folder registered.':
          action==='save'?'Benchmark results saved.':'Studio reconnected.');
        return value;
      }
    }catch{this.notice('Desktop could not finish this action. Try again.',true);}
    finally{this.busy.set('');void this.refresh();}
    return false;
  }
}
