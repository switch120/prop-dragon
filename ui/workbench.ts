import {FeedbackModel} from './feedback-model';
import {saveCloudGame} from './game-save';
import {planLabel} from './plan-label';
import {plans,type BillingMode} from '../shared/membership';
import {WorkspaceFrame} from './frame';
import {HostListener,ChangeDetectorRef,Component,ElementRef,effect,computed,inject,input,output,signal,untracked,viewChild} from '@angular/core';
import {NgTemplateOutlet,DatePipe} from '@angular/common';
import {drawSheet} from './reference-sheet';
import {downloadFile} from './foundation-vault';
import {ConceptGallery} from './concept-gallery';
import {Icon} from './icon';
import {Desktop} from './desktop';
import {account,memberRequest,liveConnected} from './pilot';
import type {GameInfo} from '../api/game-details';
import {destinations,parsePlatforms,releaseWarnings,suggestedTargets,type Destination} from '../api/release-targets';
import {cloudFile} from './revisions';
import {distinguishingFolders,relativeResource} from './resource-paths';
import type {Asset} from './findings';
import {GameOrganizer} from './game-organizer';

import {creationHome,gamePrompt,projectCreations,readyMeshes,releaseCreations,rememberCreation,type Creation as ProjectCreation} from './creation-home';
import {estimate,quickPrice} from './credit-estimate';
export type Creation=ProjectCreation&{version?:number};
type Creator={displayName:string;studioName:string;role:string;experience:string;avatar:string;bio:string};
export type Brief={foundation?:import('./foundation').Recipe;name:string;genre:string;platform:string;description:string;directions:string};
export type ProjectBrief=Brief&{key:string;rev:string;local?:boolean;folder?:string};
type Panel='My Creations'|'Creator profile'|'Project settings';
const avatars:Record<string,string>={initials:'',dragon:'🐉',leaf:'🌿',flame:'🔥',moon:'🌙',star:'⭐'};
const blank:Creator={displayName:'',studioName:'',avatar:'initials',bio:'',role:'',experience:''};
@Component({selector:'pd-workbench',imports:[NgTemplateOutlet,Icon,DatePipe,ConceptGallery,FeedbackModel],templateUrl:'./workbench.html',styleUrl:'./workbench.css'})
export class Workbench {
  frame=inject(WorkspaceFrame);
  desktop=inject(Desktop);
  private changes=inject(ChangeDetectorRef);
  connected=computed(()=>!!account()||!!this.desktop.api?.workspace);
  game=input<GameInfo>();
  syncMode=input('');
  folderStatus=input('');
  title=input.required<string>();
  projectKey=input.required<string>();
  hasProject=input(false);
  context=input('');
  canImport=input(false);
  pendingImport=input(false);
  creationSync=signal(false);
  private owner=computed(()=>account()?.memberId||this.desktop.member()?.id||'');
  private scope=computed(()=>JSON.stringify([this.owner(),this.hasProject(),this.projectKey()]));
  sharedCreations=computed(()=>!!this.target()&&!this.target()?.local&&this.creationSync());
  organizer=input.required<GameOrganizer>();
  categories=input(new Map<string,string>());
  privacy=output<void>();
  inspectChanges=output<void>();
  hasOriginals=input(false);
  canShowStorage=input(false);
  storage=output<void>();
  selectAssets=output<void>();
  create=output<void>();add=output<void>();checks=output<void>();
  opened=output<File>();
  visited=output<string>();
  transfer=output<{file:File;key:string;version:number;title:string;action:'save'|'import'}>();
  deleted=output<string>();
  cleanup=output<string[]>();
  confirmation=signal('');deleting=signal(false);
  limit=signal<number|null>(null);
  checkingLimit=signal(false);
  desktopCommunity=signal('starters');
  // Never infer availability from cached projects, the current plan or an old server.
  private readonly workspaceBilling=signal<BillingMode|undefined>(undefined);
  billingMode=computed(()=>this.projectListState()==='ready'?this.workspaceBilling():undefined);
  communityMode=computed(()=>account()?.communityMode??(this.desktop.api?.workspace?this.desktopCommunity():'starters'));
  syncAvailable=signal(false);
  count=computed(()=>this.projects().filter(p=>!p.local&&p.key!=='workshop').length);
  full=computed(()=>this.checkingLimit()||this.limit()!==null&&this.count()>=this.limit()!);
  lastFreeSlot=computed(()=>this.connected()&&this.projectListState()==='ready'&&!this.checkingLimit()
    &&(account()?.plan||this.desktop.usage()?.plan||this.desktop.member()?.plan)==='Community'
    &&this.limit()===2&&this.count()===1);
  largerPlan=computed(()=>{
    const limit=this.limit();
    if(limit===null)return;
    const current=plans.findIndex(p=>p.name===(account()?.plan||this.desktop.usage()?.plan||this.desktop.member()?.plan));
    return plans.find((p,i)=>i>current&&(p.projects===null||p.projects>Math.max(limit,this.count())));
  });
  capacity=computed(()=>{
    if(this.projectListState()==='offline')return 'Cloud project count unavailable offline';
    if(this.projectListState()!=='ready'||this.checkingLimit())return 'Checking cloud projects…';
    const used=this.count(),limit=this.limit();
    if(limit===null)return used+(used===1?' cloud project':' cloud projects')+' · Unlimited';
    const plan=account()?.plan||this.desktop.usage()?.plan||this.desktop.member()?.plan;
    return (plan==='Community'?planLabel(plan)+' · ':'')+used+' of '+limit+(limit===1?' cloud project':' cloud projects')+' used';
  });
  target=computed(()=>this.projects().find(p=>p.key===this.projectKey()&&p.key!=='workshop'));
  onDevice=computed(()=>!this.connected()||!!this.target()?.local||
    (!this.target()&&!this.desktop.browser&&this.projectKey()!=='workshop'));
  localProblem=signal('');
  private localRows():ProjectBrief[]{
    // Connected Desktop already isolates localStorage by verified member partition.
    // Never mix the hosted browser's different signed-in users.
    if(this.desktop.browser&&this.connected())return [];
    let rows;
    try{rows=JSON.parse(localStorage.getItem('pd.local.projects')??'[]');}catch{rows=null;}
    if(!Array.isArray(rows)||rows.some(r=>typeof r?.key!=='string'||typeof r.name!=='string'||typeof r.rev!=='string')){
      this.localProblem.set('Local project list unavailable. Existing data was left untouched.');
      throw Error(this.localProblem());
    }
    this.localProblem.set('');
    return rows.map((r:ProjectBrief)=>({...r,local:true}));
  }
  private combine(cloud:ProjectBrief[]){
    const keys=new Set(cloud.map(p=>p.key));
    // A damaged local list must not hide cloud projects or veto a completed
    // server save. Local writes still require a successful localRows() read.
    let local:ProjectBrief[];
    try{local=this.localRows();}catch{return cloud;}
    return [...cloud,...local.filter(p=>!keys.has(p.key))];
  }
  changed=output<ProjectBrief[]>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  mode=signal<Panel>('My Creations');
  ready=signal(false);busy=signal(false);error=signal('');notice=signal('');
  creator=signal<Creator>(blank);avatarOptions=Object.keys(avatars);
  identity=computed(()=>this.desktop.member()?.displayName||this.creator().displayName||this.desktop.accountName()||'My profile');
  memberLabel=computed(()=>this.desktop.member()?.displayName?.trim()||this.creator().displayName.trim()||
    this.desktop.member()?.email.split('@')[0]||'Account');
  avatar=computed(()=>this.symbol(this.creator().avatar,this.identity()));
  symbol(option:string,name:string){return avatars[option]||name.trim().charAt(0).toUpperCase()||'P';}
  edit={...blank};
  items=signal<Creation[]>([]);query=signal('');
  private itemScope='';
  earlier=signal<Creation[]|null>(null);
  assigning=signal('');
  prompt=signal('');
  quickOpen=signal(false);
  price=computed(()=>estimate(this.desktop.usage(),quickPrice));
  contextPrompt=gamePrompt;
  projects=signal<ProjectBrief[]>([]);
  filtered=computed(()=>this.items().filter(i=>(i.title+' '+(i.mesh?.summary||'')).toLowerCase().includes(this.query().toLowerCase().trim())));
  catalogAssets=input<ReadonlyMap<string,Asset>>(new Map());
  openAsset=output<string>();
  firstModel=computed(()=>this.organizer().entries().find(a=>this.catalogAssets().get(a.id)?.kind==='model'));
  catalogFolders=computed(()=>distinguishingFolders(this.organizer().entries().map(a=>this.catalogAssets().get(a.id)??a)));
  results=computed(()=>{
    const query=this.query().toLowerCase().trim();
    return this.organizer().entries().filter(a=>{
      if(!query)return true;
      const asset=this.catalogAssets().get(a.id),path=relativeResource(asset??a);
      if(query.startsWith('res://'))return path.toLowerCase().startsWith(query.slice(6));
      return [a.name,a.kind,path,...asset?.sceneUses?.flatMap(p=>[p.scene,p.node])??[],
        this.categories().get(a.id),...this.organizer().labels(a)].join(' ').toLowerCase().includes(query);
    });
  });
  form:Brief={name:'',genre:'',description:'',directions:'',platform:''};
  private savedBrief:Brief={...this.form};
  briefFirst=computed(()=>!this.game()&&!!this.target()&&!this.target()?.foundation&&!this.target()?.folder);
  detailsChanged(){
    const saved=this.savedBrief,edit=this.form;
    return saved.name!==edit.name||saved.genre!==edit.genre||saved.platform!==edit.platform||
      saved.description!==edit.description||saved.directions!==edit.directions;
  }
  destinations=destinations;
  suggestions=computed(()=>suggestedTargets(this.game()?.releaseHints));
  release=parsePlatforms('');
  custom=false;
  warnings=releaseWarnings;
  toggleDestination(target:Destination){
    const picked=this.release.targets;
    this.release.targets=picked.includes(target)?picked.filter(t=>t!==target):[...picked,target];
    this.updateRelease();
  }
  setRelease(value:string){
    this.form.platform=value;
    this.release=parsePlatforms(value);
    this.custom=!!this.release.other;
  }
  updateRelease(){
    this.release.tbd=false;
    this.form.platform=[...this.release.targets,this.release.other.trim()].filter(Boolean).join(', ');
  }
  private key='';private rev='';private sequence=0;
  private pendingSave?:Promise<unknown>;
  date(item:Creation){return item.mesh?.created??Number(item.key.split('#')[0]);}
  constructor(){
    effect(()=>{
      const scope=this.scope();
      untracked(()=>{
        if(this.itemScope&&scope!==this.itemScope){
          this.clearCreations();
          this.review().nativeElement.close();
          if(this.mode()==='My Creations'&&this.sheet().nativeElement.open&&!this.busy())this.show('My Creations');
        }
      });
    });
    // Focus may have fetched the old project limit before payment settled.
    // Ask the workspace for its actual quota once the new plan is confirmed.
    let previous:string|undefined;
    effect(()=>{
      const plan=account()?.plan||this.desktop.usage()?.plan;
      if(!plan||this.busy())return;
      const changed=previous!==undefined&&plan!==previous;
      previous=plan;
      if(changed){
        this.checkingLimit.set(true);
        this.projectListState.set('loading');
        untracked(()=>void this.reloadProjects().catch(()=>{/* load keeps cached projects and offers retry. */}));
      }
    });
    effect(()=>{
      if(this.organizer().draft()&&this.sheet().nativeElement.open&&this.mode()==='Project settings'&&this.key===this.projectKey())this.fill();
    });
  }
  private cacheKey(){return 'pd.cloud.projects.'+(account()?.memberId||'desktop');}
  private lastRead=0;
  private known=false;
  projectListState=signal<'loading'|'ready'|'offline'>('loading');
  async ngOnInit(){
    if(this.connected()){
      try{
        const cached=JSON.parse(localStorage.getItem(this.cacheKey())||'null');
        if(Array.isArray(cached?.projects)){
          this.syncAvailable.set(true);this.limit.set(cached.limit??null);
          this.known=true;
          // Let the parent finish wiring its child references first.
          await Promise.resolve();
          this.update(this.combine(cached.projects));
        }
      }catch{/* A fresh server read can repair a bad cache. */}
    }
    try{await this.load();}catch{
      if(!this.known&&!this.desktop.browser){
        try{this.update(this.localRows());}
        catch(e){this.error.set(e instanceof Error?e.message:'Local project list unavailable.');}
      }
    }
  }
  @HostListener('window:online')
  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  async resume(){
    if(!this.connected()||document.hidden||!navigator.onLine||this.sheet().nativeElement.open||Date.now()-this.lastRead<2500)return;
    try{await this.reloadProjects();}catch{/* Keep cached projects open while disconnected. */}
  }
  private update(rows:ProjectBrief[]){
    this.projects.set(rows);
    if(this.syncAvailable()){
      try{localStorage.setItem(this.cacheKey(),JSON.stringify({limit:this.limit(),projects:rows.filter(p=>!p.local)}));}
      catch{/* A cache failure must not undo an acknowledged save. */}
    }
    this.changed.emit(rows);
  }
  async retryProjectList(){
    if(this.busy()||this.projectListState()!=='offline')return;
    this.projectListState.set('loading');
    try{await this.load();}catch{/* load reports the failure and keeps the cache available. */}
  }
  async reloadProjects(){
    if(!this.busy())await this.load();
  }
  private async load(){
    // A save can publish its own notification before its HTTP response.
    // Wait to advance the sequence until the writer has applied that response.
    while(this.pendingSave)await this.pendingSave.catch(()=>{});
    const seq=++this.sequence;
    if(!this.connected()){this.projectListState.set('ready');this.update(this.localRows());return;}
    this.lastRead=Date.now();
    let info;
    try{info=await memberRequest({op:'workspace'});}
    catch(e){
      if(seq===this.sequence)this.projectListState.set('offline');
      if(this.mode()==='Project settings'&&(this.known||this.localRows().some(p=>p.key===this.projectKey())))return;
      throw e;
    }
    if(seq!==this.sequence)return;
    this.projectListState.set('ready');
    this.desktopCommunity.set(info.communityMode??'starters');
    this.workspaceBilling.set(info.billingMode==='off'||info.billingMode==='test'?info.billingMode:undefined);
    this.known=true;this.syncAvailable.set(info.projectSync===1);
    this.creationSync.set(info.creationSync===1);
    if(info.live===true)liveConnected.set(true);
    this.limit.set(info.limit??null);
    this.checkingLimit.set(false);
    if(info.deleted?.length){
      releaseCreations(this.owner(),info.deleted);
      this.cleanup.emit(info.deleted);
    }
    if(Array.isArray(info.projects))this.update(this.combine(info.projects));
    if(info.creator)this.creator.set(info.creator);
  }
  private async task(job:()=>Promise<void>){
    if(this.busy())return;
    this.error.set('');this.notice.set('');this.busy.set(true);
    try{await job();}
    catch(e){this.error.set(e instanceof Error?e.message:'Could not connect. Please retry.');}
    finally{this.busy.set(false);}
  }
  show(mode:Panel,earlier=false,openKey?:string){
    if(this.busy())return;
    this.deleting.set(false);this.confirmation.set('');
    this.clearCreations();this.itemScope=this.scope();
    this.ready.set(false);this.mode.set(mode);this.query.set('');this.key=this.projectKey();
    // Remove the last form before opening the sheet. A fast edit must never
    // land in fields that are about to be replaced by the workspace response.
    this.changes.detectChanges();
    if(mode==='Creator profile'){
      if(this.sheet().nativeElement.open)this.frame.leave();
      this.sheet().nativeElement.showModal();
    }else this.frame.open(mode==='My Creations'?'Creations':'Project',this.sheet().nativeElement);
    if(mode==='My Creations'){
      if(!openKey){this.list();return;}
      // Re-read before opening a Home shortcut. A model may have moved or
      // the active project may have changed since Home showed its label.
      const scope=this.scope();
      void this.task(()=>this.collection()).then(()=>{
        if(!this.reading(scope)||this.error())return;
        const item=this.items().find(row=>row.key===openKey);
        if(item)this.open(item);
        else this.error.set('This model is no longer available in this project.');
      });
      return;
    }
    void this.task(async()=>{
      await this.load();
      this.ready.set(true);this.edit={...this.creator()};
      const row=this.projects().find(r=>r.key===this.key);
      this.rev=row?.rev||'';
      const game=this.game(),draft=this.organizer().draft();
      this.form={name:row?.name||game?.name||this.title(),genre:row?.genre??draft?.genre??'',platform:row?.platform??'',
        description:row?.description??(game?.description||draft?.description||''),directions:row?.directions??draft?.directions??''};
      this.setRelease(this.form.platform);
      this.savedBrief={...this.form};
      if(earlier)await this.collection(true);
    });
  }
  chooseProject=output<void>();
  invalidateHomeList(){this.homeList=undefined;}
  // Keep Home metadata scoped to the same project as the full library.
  private homeList?:{scope:string;at:number;items:Creation[]};
  async homeCreations(owner:string,key:string,refresh:boolean):Promise<Creation[]>{
    const target=this.projects().find(p=>p.key===key);
    if(!owner||owner!==this.owner()||!target||key==='workshop')return [];
    const filter=this.creationSync()?(target.local?'unassigned':key):'';
    const scope=JSON.stringify([owner,key,filter]);
    const cached=this.homeList;
    if(!refresh&&cached?.scope===scope&&Date.now()-cached.at<30000)return cached.items;
    const current=()=>owner===this.owner()&&this.projects().includes(target);
    const items=await projectCreations(owner,key,filter,async request=>{
      const page=await memberRequest(request);
      if(!Array.isArray(page.items))throw Error();
      return {items:page.items};
    },current);
    if(!current())return [];
    this.homeList={scope,at:Date.now(),items};
    return items;
  }
  preview=signal<{item:Creation;url:string;version:number}|null>(null);
  closePreview(){
    const current=this.preview();
    if(current)URL.revokeObjectURL(current.url);
    this.preview.set(null);
  }
  ngOnDestroy(){this.closePreview();}
  previewEarlier(item:Creation){
    this.closePreview();
    this.assigning.set('');
    void this.task(async()=>{
      const scope=this.scope(),owner=this.owner();
      const valid=()=>this.reading(scope)&&this.earlier()?.includes(item)&&!creationHome(owner,item);
      if(!valid())return;
      const r=await memberRequest({op:'creation',key:item.key,...(!this.desktop.browser?{portable:true}:{})});
      if(!valid())return;
      if(r.key!==item.key||!r.bytes||!r.revision?.version)throw Error('Unable to preview this model. Refresh the list and try again.');
      this.preview.set({item,url:URL.createObjectURL(cloudFile(r)),version:r.revision.version});
    });
  }
  private clearCreations(){
    this.closePreview();
    this.items.set([]);this.earlier.set(null);this.assigning.set('');
    this.concept.set(null);this.quickOpen.set(false);this.prompt.set('');
    this.itemScope='';
  }
  private reading(scope:string){
    return this.itemScope===scope&&this.scope()===scope&&this.sheet().nativeElement.open;
  }
  private async collection(earlier=false){
    const scope=this.scope(),owner=this.owner(),key=this.projectKey();
    if(!this.hasProject())return;
    if(!owner)throw Error('Sign in to view this project’s creations.');
    const current=()=>this.reading(scope);
    const filter=this.creationSync()?(!earlier&&this.sharedCreations()?key:'unassigned'):'';
    this.homeList=undefined;
    const quick=await projectCreations(owner,earlier?'':key,filter,memberRequest,current);
    if(!current())return;
    if(earlier){this.earlier.set(quick);return;}
    this.items.set(quick);
    if(this.target()&&!this.onDevice()){
      const gallery=await memberRequest({op:'gallery',key});
      if(!current())return;
      this.items.set([...quick,...readyMeshes(gallery.items,key)].sort((a,b)=>this.date(b)-this.date(a)));
    }
  }
  list(earlier=false){void this.task(()=>this.collection(earlier));}
  assign(item:Creation){
    void this.task(async()=>{
      const scope=this.scope(),owner=this.owner(),project=this.projectKey();
      if(!this.reading(scope)||this.assigning()!==item.key||!this.hasProject()||this.key!==project||
        !this.earlier()?.includes(item)||creationHome(owner,item))throw Error('The model or project changed. Refresh and try again.');
      if(this.sharedCreations())await memberRequest({op:'assignCreation',project,key:item.key});
      else rememberCreation(owner,item.key,project);
      if(!this.reading(scope))return;
      this.assigning.set('');
      this.closePreview();this.invalidateHomeList();
      this.earlier.update(list=>list?.filter(i=>i!==item)??null);
      this.notice.set(item.title+' now belongs to '+this.title()+'. Open My Creations to view it.');
    });
  }
  newModel(){
    if(this.desktop.browser){this.sheet().nativeElement.close();this.create.emit();}
    else this.quickOpen.update(open=>!open);
  }
  makeQuick(){
    void this.task(async()=>{
      const scope=this.scope(),owner=this.owner(),project=this.projectKey(),prompt=this.prompt().trim();
      if(!this.reading(scope)||!this.hasProject()||this.key!==project||!owner||this.price().short||prompt.length<3)return;
      const id=crypto.randomUUID(),shared=this.sharedCreations();
      if(!shared)rememberCreation(owner,id,project);
      const model=await memberRequest({op:'concept',id,kind:'custom',provider:'propdragon-v1',prompt,...(shared?{project}:{})});
      if(!this.reading(scope))return;
      if(!shared)rememberCreation(owner,model.key,project);
      this.quickOpen.set(false);this.prompt.set('');this.query.set('');
      this.notice.set('Saved '+model.reference.title+' for '+this.title()+'.');
      if(this.desktop.hasUsage)void this.desktop.syncUsage(true);
      await this.collection();
    });
  }
  review=viewChild.required<ElementRef<HTMLDialogElement>>('review');
  drawing=viewChild.required<ElementRef<HTMLCanvasElement>>('drawing');
  concept=signal<Creation|null>(null);
  self=this;
  gallery=viewChild.required(ConceptGallery);
  startReference(spec={kind:'custom',prompt:''},item?:Creation){
    if(this.busy())return;
    if(!item){this.gallery().show(spec.prompt);return;}
    this.error.set('');this.concept.set(null);this.review().nativeElement.showModal();
    void this.task(async()=>{
      const scope=this.scope();
      if(!this.reading(scope)||!(this.items().includes(item)||this.earlier()?.includes(item)))return;
      const res=await memberRequest({op:'reference',key:item.key,...(this.creationSync()&&item.project?{project:item.project}:{})});
      if(!this.reading(scope)||!this.review().nativeElement.open)return;
      drawSheet(this.drawing().nativeElement,res.reference);this.concept.set(item);
    });
  }
  exportReference(){
    this.drawing().nativeElement.toBlob(file=>{if(file)downloadFile(file,'Copper-reference.png');});
  }
  inspect(result:{file:File;key:string}){
    if(result.key===this.projectKey()&&this.hasProject())this.opened.emit(result.file);
  }
  async openDuplicate(copy:Parameters<typeof cloudFile>[0]&{key:string}){
    const scope=this.scope(),owner=this.owner(),project=this.projectKey();
    if(!owner||!this.hasProject())throw Error('Copy saved. Assign it to a game in My Creations.');
    if(this.sharedCreations())await memberRequest({op:'assignCreation',project,key:copy.key});
    else rememberCreation(owner,copy.key,project);
    if(this.scope()===scope)this.opened.emit(cloudFile(copy));
  }
  open(item:Creation,action:'open'|'save'|'import'='open'){
    void this.task(async()=>{
      const scope=this.scope(),project=this.projectKey(),owner=this.owner();
      const valid=()=>this.reading(scope)&&this.hasProject()&&this.items().includes(item)&&
        creationHome(owner,item)===project&&(action!=='import'||this.canImport());
      if(!valid())throw Error('Refresh My Creations to check this model and project.');
      let file:File,version:number;
      if(item.mesh){
        const {result}=await memberRequest({op:'artwork',key:project,id:item.mesh.id});
        if(!valid())return;
        const {exportMesh}=await import('./sculpture');
        const blob=await exportMesh(result,!!item.mesh.weathered,'joined');
        const name=result.title.replace(/[^a-zA-Z0-9 _-]/g,'').trim().slice(0,60)||'Copper model';
        file=new File([blob],name+'.glb',{type:blob.type});version=1;
      }else{
        const r=await memberRequest({op:'creation',key:item.key,...(this.creationSync()&&item.project?{project}:{}),...(!this.desktop.browser?{portable:true}:{})});
        if(r.key!==item.key||!r.bytes||!r.revision?.version)throw Error('Could not verify the saved model. Refresh My Creations.');
        file=cloudFile(r);version=r.revision.version;
      }
      if(!valid())return;
      if(action==='open'){
        this.visited.emit(item.key);
        this.opened.emit(file);this.review().nativeElement.close();this.sheet().nativeElement.close();
      }else if(this.desktop.browser&&action==='save')downloadFile(file,file.name);
      else this.transfer.emit({file,key:item.key,version,title:item.title,action});
    });
  }
  saveCreator(){
    if(this.desktop.accountLocked())return;
    void this.task(async()=>{
      const r=await memberRequest({op:'saveCreator',data:this.edit});
      this.creator.set(r.creator);
      if(this.desktop.hasAccount)await this.desktop.refreshMember();
      this.notice.set('Profile saved on Web and Desktop.');
    });
  }
  fill(){
    const draft=this.organizer().draft();
    if(draft)for(const k of ['genre','description','directions'] as const)if(!this.form[k])this.form[k]=draft[k];
    this.changes.markForCheck();
  }
  blank(name:string,key='pd-'+crypto.randomUUID(),local=!this.connected()){
    return this.saveBrief(key,'',{name,genre:'',description:'',platform:'',directions:''},local);
  }
  removeProject(){
    void this.task(async()=>{
      const project=this.target();
      if(!project||this.key!==project.key||this.confirmation()!==project.name)throw Error('Type the saved project name to confirm.');
      const {key,rev}=project;
      const next:ProjectBrief[]=project.local?this.projects().filter(row=>row.key!==key):
        this.combine((await memberRequest({op:'deleteProject',key,rev})).projects);
      if(project.local)localStorage.setItem('pd.local.projects',JSON.stringify(this.localRows().filter(row=>row.key!==key)));
      releaseCreations(this.owner(),[key]);
      this.sequence++;this.deleted.emit(key);this.update(next);this.sheet().nativeElement.close();
    });
  }
  async saveBrief(key:string,rev:string,data:Brief,local=!this.connected()||!!this.projects().find(p=>p.key===key)?.local,gameSave=!!data.foundation){
    const seq=++this.sequence;
    let rows:ProjectBrief[];
    if(local){
      const stored=this.localRows();
      if((stored.find(p=>p.key===key)?.rev??'')!==rev)throw Error('Local project changed. Reopen settings.');
      if(this.connected()&&this.desktop.browser)throw Error('Local projects require Desktop.');
      const updated=[{...data,key,rev:crypto.randomUUID(),local:true},...stored.filter(p=>p.key!==key)];
      localStorage.setItem('pd.local.projects',JSON.stringify(updated));
      rows=[...this.projects().filter(p=>!p.local),...updated];
    }else{
      const identity=()=>account()?.memberId||this.desktop.member()?.id;
      const owner=identity();
      const request=gameSave?saveCloudGame(key,rev,data,()=>!!owner&&identity()===owner&&seq===this.sequence):
        memberRequest({op:'saveProject',key,rev,data});
      this.pendingSave=request;
      try{rows=this.combine((await request).projects);}
      finally{if(this.pendingSave===request)this.pendingSave=undefined;}
    }
    const row=rows.find(r=>r.key===key);
    if(!row||seq!==this.sequence)throw Error('Reopen the project to refresh its settings.');
    this.update(rows);
    return row;
  }
  promote(){
    void this.task(async()=>{
      if(!this.connected()||!this.onDevice()||this.full()||this.projectKey()!==this.key)return;
      const key=this.key,local=this.localRows(),prior=local.find(p=>p.key===key);
      if((prior?.rev??'')!==this.rev)throw Error('Local project changed. Reopen settings.');
      if(prior?.foundation?.swaps)throw Error('This game uses local artwork. Download a Godot ZIP to keep it together, or restore the original pieces and save before moving to Cloud.');
      const data={...this.form,name:this.form.name.trim(),...(prior?.foundation?{foundation:prior.foundation}:{})};
      if(!data.name)throw Error('Enter a project name.');
      // Retain a recovery copy before lifting the same ID into the account.
      if(prior)localStorage.setItem('pd.promoted.'+key+'.'+prior.rev,JSON.stringify(prior));
      const saved=await this.saveBrief(key,'',data,false);
      this.rev=saved.rev;
      const current=this.localRows();
      if(prior&&current.some(p=>p.key===key&&p.rev===prior.rev))
        localStorage.setItem('pd.local.projects',JSON.stringify(current.filter(p=>p.key!==key)));
      this.form.name=saved.name;
      this.savedBrief={...this.form};
      this.notice.set('Cloud project created. No asset files were copied.');
    });
  }
  saveProject(){
    void this.task(async()=>{
      if(this.projectKey()!==this.key)throw Error('Project changed. Reopen settings.');
      const data={...this.form,name:this.form.name.trim()};
      if(!data.name)throw Error('Enter a project name.');
      const cloud=!this.onDevice();
      const foundation=this.projects().find(p=>p.key===this.key)?.foundation;
      if(foundation)data.foundation=foundation;
      this.rev=(await this.saveBrief(this.key,this.rev,data,!cloud)).rev;
      this.form.name=data.name;
      this.savedBrief={...this.form};
      this.notice.set(cloud?'Project details saved on Web and Desktop.':'Project details saved locally.');
    });
  }
}
