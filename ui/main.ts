import {StudioHome} from './home';
import {recentId,rememberVisit} from './home-history';
import {PrivacyOverview} from './privacy-overview';
import {planLabel} from './plan-label';
import workshopPortrait from './workshop.webp';
import {Companion,type Question} from './companion';
import {base64} from './collection';
import {modelSummary,composerFor,projectTaskTargets} from './hybrid-data';
import {HybridPanel} from './hybrid-panel';
import type {MatchedPair} from './hybrid-library';
import {GameMotion} from './game-motion';
import {motionAdvice} from '../api/motion-advice';
import {Tour} from './tour';
import {CreationImport} from './creation-import';
import {GameImport} from './game-import';
import {RunHistory} from './run-history';
import {AssetHistory} from './asset-history';
import {ProjectAssets,binding,availability,thumbnail,libraryItems} from './project-assets';
import {ProjectFiles,clean,fromFile,identifier,prepare,type Cached,type Entry} from './project-files';
import {WorkspaceFrame} from './frame';
import {ProjectChanges} from './project-changes';
import {BugReport} from './bug-report';
import {FeedbackModel} from './feedback-model';
import {OptimizationQueue} from './optimization-queue';
import {DuplicateCreation} from './duplicate-creation';
import {ModelComparison} from './model-comparison';
import {assetSize} from './asset-size';
import {FeedbackPanel} from './feedback-panel';
import {libraryReminders} from './library-reminders';
import {distinguishingFolders,relativeResource} from './resource-paths';
import {displayName,matches,reviewKey,reason} from './feedback';
import {CreationSync} from './model-sync';
import {DuplicateOpener} from './duplicate-creation';
import {cloudFile} from './revisions';
import {compatible,label as pieceLabel,type Source} from './game-pieces';
import {skeleton,type Body} from './motion-library';
import {FoundationPanel} from './foundation-panel';
import {clearComparisons} from './game-change';
import {brief as gameDetails,valid as validFoundation,catalog,modes,palettes} from './foundation';
import {liveUpdates,memberRequest,updatesOnly,ownerPanel,billingIntent} from './pilot';
import {Workbench,type ProjectBrief} from './workbench';
import {GameOrganizer,type Indexed} from './game-organizer';
import {type Decision,gameKey,identity,identifyGame,prepareLinks} from './game-binding';
import {gameFiles,inspectGame,type Directory} from './browser-library';
import type {GameInfo} from '../api/game-details';
import {releaseContext} from '../api/release-targets';
import { bootstrapApplication } from '@angular/platform-browser';
import { untracked, Component, signal, effect, inject, computed, viewChild, ViewChild, ElementRef, OnDestroy, HostListener, afterNextRender, afterRenderEffect, Injector, linkedSignal } from '@angular/core';
import { DecimalPipe,NgTemplateOutlet } from '@angular/common';
import {accept,category,icons as fileIcons,packStudio,unpackStudio,uploadFile} from './asset-transfer';
import {assetCategory,categoryCounts,categoryKey,categoryName,classify,modelCategories,readCategories,saveCategories,scanGroups,suggestedCategory,tagCounts} from './asset-categories';
import {purgeKits} from './foundation-vault';
import {purgeTrailCheckpoints} from './trail-route';
import {CloudStarter} from './cloud-starter';
import {Pilot,enter,account,browserScope,type RemoteFile} from './pilot';
import {ProjectTree} from './project-tree';
import {BrowserCopper} from './browser-copper';
import {BrowserLibrary,workshop} from './browser-library';
import {Thread} from './thread';
import {DatePipe} from '@angular/common';
type Notice={id:string;at:string;asset:string;project:string;name:string;message:string;key:string;review:boolean;topic?:Topic;working:boolean;thread:boolean;approval:boolean;version?:string;monitor?:boolean};
import {CopperStudio} from './copper';
import {Invitations} from './invitations';
import {MetricsPanel} from './metrics';
import {Perform} from './perform';
import {ArtTools,type Viewer} from './art-tools';

import {Desktop,Preferences,type ExitRisk} from './desktop';
import {Settings} from './settings';
import {Icon} from './icon';
import {DeviceArt} from './device-art';
import {ListPlayer} from './list-player';
import {MiniWave} from './wave';
import {ModelThumb} from './model-thumb';
import {ScenePreview} from './scene-preview';
import {Studio} from './studio';
import {StudioLibrary,type StudioItem} from './studio-library';
import {ModelSounds} from './model-sounds';
import {Drawing} from './motion-drawing';
import {MotionStudio,RigReference} from './motion-studio';
import {Community,type BrowseItem} from './community';

import {canReview} from './optimization-advice';
import {findings,urgentCount,nextOpenCheck,type Asset,type Finding} from './findings';
import {ModelChecks} from './model-checks';
import {ChecksView,checksKey,PerformancePanel,savedChoices} from './performance';
import {DesktopChecks,type CheckEdit} from './desktop-checks';
import {type Disposition} from '../api/finding-queue';
import {Guide,type Topic} from './guide';
type Tags={byId:Record<string,string[]>;count:number;running:boolean;enabled:boolean;error?:string;revision:string};
interface Project {
  id:string;name:string;revision:string;total:number;updated:string;
  version:string;renderer:string;failed:boolean;
}
type LinkedGame={baselines:ReadonlyMap<string,string>;id:string;dir?:Directory;stamp:string;game:GameInfo;catalog:Indexed[]};
type Snapshot = Project & {assets:Asset[];game?:GameInfo;catalog?:Indexed[]};
type Report = {blender?:{verified:boolean;version:string;vertices:number;bones:string[];action:string;socket:string;elapsed_seconds:number;native_verified?:boolean},
  godot?:{renderer:string;version:string;driver:string;adapter:string;render_ms:number;width:number;height:number},
  audio?:{verified:boolean;rate:number;channels:number;duration:number;version:string}};
type Space='Models'|'Studio'|'Community'|'Project checks';
type Layout='preview'|'split'|'chat';
type Tool='animation'|'rig'|'sound';

@Component({selector:'gam-root',
  host:{'[style.--copper-portrait]':'portrait'},
  imports:[StudioHome,PrivacyOverview,DeviceArt,DuplicateCreation,ModelComparison,OptimizationQueue,CreationImport,Companion,HybridPanel,NgTemplateOutlet,ProjectChanges,BugReport,Tour,RunHistory,GameImport,FeedbackModel,AssetHistory,ProjectAssets,FeedbackPanel,FoundationPanel,Workbench,CloudStarter,Drawing,BrowserCopper,ScenePreview,Community,GameMotion,ModelSounds,MotionStudio,RigReference,Settings,Thread,DatePipe,Guide,PerformancePanel,ModelChecks,Icon,DecimalPipe,Studio,MiniWave,ModelThumb,ArtTools,Perform,CopperStudio,MetricsPanel,Invitations],templateUrl:'./app.html'})
export class Workspace implements OnDestroy {
  readonly planLabel=planLabel;
  frame=inject(WorkspaceFrame);
  preview=inject(ListPlayer);
  @ViewChild('player') player?:ElementRef<HTMLAudioElement>;
  desktop=inject(Desktop);
  // The offline Web build and Desktop share one locally bundled workshop illustration.
  readonly portrait='url(data:image/webp;base64,'+base64(workshopPortrait)+')';
  dragon=workshop?.logo??'dragon.svg';
  download=workshop?.download;
  pilot=new Pilot(this.desktop);
  webMember=account;
  @ViewChild(Studio) soundPanel?:Studio;
  private feedbackView=viewChild(FeedbackPanel);
  get feedbackPanel(){return this.feedbackView();}
  localReminders=computed(()=>{
    const panel=this.feedbackPanel;
    return libraryReminders(this.portable()&&panel?.scope()===this.feedbackScope()?panel.ready():[],this.query());
  });
  feedbackOwner=computed(()=>account()?.memberId||this.desktop.member()?.id||'local');
  feedbackScope=computed(()=>reviewKey(this.feedbackOwner(),this.project()));
  displayName=displayName;
  reviewReason=reason;
  reviewOnly=signal(false);
  private async identifyModel(a:Asset){
    const project=this.project(),folder=this.folders.get(project),owner=this.feedbackOwner();
    if(!folder||!this.activeGame()||!a.id.startsWith('file:'))return a;
    try{
      const fileHash=await folder.identify(a.id);
      if(project!==this.project()||owner!==this.feedbackOwner()||this.folders.get(project)!==folder)return;
      this.doc.update(doc=>doc&&({...doc,assets:doc.assets.map(row=>row.id===a.id?{...row,fileHash}:row)}));
      return {...a,fileHash};
    }catch{this.importError.set('Could not verify this model. Reconnect the original folder and try again.');return;}
  }
  verifyFeedbackAsset=(a:Asset)=>this.identifyModel(a);
  async findingFeedback(panel:FeedbackPanel,asset:Asset,finding:string){
    const checked=await this.identifyModel(asset);
    if(checked)panel.open(checked,{finding});
  }
  async captureFeedback(panel:FeedbackPanel,a:Asset){
    if(a.id.startsWith('file:')){
      const checked=await this.identifyModel(a);
      if(!checked||this.key()!==a.id)return;
      a=checked;
    }
    const clip=this.info()?.clips?.[this.clip()];
    const viewer=this.viewer();
    let thumbnail='';
    if(a.kind==='model'&&viewer&&(this.portable()||clip)){
      try{thumbnail=viewer.capture(320);}catch{/* Fall back to the catalog preview. */}
    }
    panel.open(a,clip?{clip,seconds:+this.elapsed().toFixed(3)}:{},thumbnail);
  }
  stopForFeedback(){
    this.soundPanel?.stop();
    this.player?.nativeElement?.pause();
    this.preview.transport.stop();
  }
  feedbackLink=signal('');
  private checkViews=new Map<string,ChecksView>();
  checksView=computed(()=>{
    const scope=this.feedbackScope();
    if(!this.checkViews.has(scope))this.checkViews.set(scope,new ChecksView());
    return this.checkViews.get(scope)!;
  });
  private checksLink=signal('');
  fromChecks=computed(()=>this.checksLink()===this.feedbackScope()&&!this.frame.page()&&!this.separate()&&!this.fromFeedback());
  openCategoryChecks(category:string){
    const view=this.checksView();
    view.reset(category);
    if(this.tagSet().length===1)view.tag.set(this.tagSet()[0]);
    view.done.set(false);view.guided.set(false);
    this.navigate('Project checks');
  }
  inspectCheck({asset,question}:{asset:Asset;question?:string}){
    this.checksLink.set(this.feedbackScope());
    this.reviewOnly.set(false);
    this.inspect(asset);
    if(question)this.ask('Discuss',question);
  }
  private reviewDialog=viewChild<ElementRef<HTMLDialogElement>>('reviewDialog');
  reviewRequest=linkedSignal(()=>{this.feedbackScope();return null as Finding|null;});
  reviewError=signal('');
  reviewFinding=computed(()=>{
    const request=this.reviewRequest();
    return request&&this.findings().find(f=>f.key===request.key&&f.stamp===request.stamp&&
      f.a.id===request.a.id&&f.a.path===request.a.path);
  });
  reviewRows=computed(()=>{
    const finding=this.reviewFinding();
    return finding?[finding]:[];
  });
  nextReview=computed(()=>{
    const f=this.reviewFinding();
    if(!f?.ack)return;
    const view=this.checksView();
    const scoped=this.space()==='Project checks'||this.fromChecks();
    const items=this.findings().filter(item=>!scoped||view.matches(item)&&(!view.priority()||view.priority()===item.priority));
    return nextOpenCheck(f,items);
  });
  continueReview(next:Finding){
    // The list may have changed since the previous render.
    if(next!==this.nextReview())return;
    if(!canReview(next)){
      this.reviewDialog()?.nativeElement.close();
      this.openCheckGuide(next);
      return;
    }
    this.reviewModel(next);
  }
  reviewModel(f:Finding){
    this.reviewError.set('');
    this.reviewRequest.set(f);
    afterNextRender(()=>{
      const dialog=this.reviewDialog()?.nativeElement;
      if(!dialog)return;
      if(!dialog.open)dialog.showModal();
      dialog.scrollTo(0,0);
      dialog.querySelector<HTMLElement>('h2')?.focus({preventScroll:true});
    },{injector:this.injector});
  }
  checkSync=signal<DesktopChecks|undefined>(undefined);
  syncError=signal('');
  saveCheck(edit:CheckEdit){this.checkSync()?.refresh(edit);}
  toggleReviewed(disposition:Disposition='reviewed'){
    const f=this.reviewFinding();
    if(!f)return;
    if(this.checkSync()){
      this.saveCheck({op:'decision',key:f.key,stamp:f.stamp,disposition:f.ack?'reopen':disposition});
      return;
    }
    const choices=this.findingChoices();
    const next={...choices,[f.key]:{...choices[f.key],ack:f.ack?'':f.stamp}};
    try{
      localStorage.setItem(this.findingKey(),JSON.stringify(next));
      this.findingChoices.set(next);
      this.reviewError.set('');
    }catch{this.reviewError.set('Couldn’t save the check on this device. Try again.');}
  }
  openCheckGuide(f:Finding){
    this.checksView().openGuide(f);
    this.navigate('Project checks');
  }
  inspectTextures(){
    this.details.set(true);this.mode.set('Textures');this.still.set(false);
    afterNextRender(()=>{
      const inspector=this.inspector.nativeElement;
      inspector.scrollTop=0;
      inspector.querySelector<HTMLElement>('#embedded-textures')?.focus();
    },{injector:this.injector});
  }
  fromFeedback=computed(()=>!!this.feedbackLink()&&this.feedbackLink()===this.feedbackScope()&& !this.frame.page());
  returnToFeedback(){
    this.feedbackLink.set('');
    this.feedbackPanel?.resume();
  }
  visitFeedback(a:Asset){
    this.checksLink.set('');
    this.feedbackLink.set(this.feedbackScope());
    if(a.kind==='sound'&&this.studio()&&this.soundPanel){this.soundPanel.focusCue(a.id);return;}
    this.reviewOnly.set(false);
    this.inspect(a);
    if(a.kind==='sound')this.openTool('sound');
  }

  tree=new ProjectTree(browserScope());
  organizer=new GameOrganizer();
  briefs=signal<ProjectBrief[]>([]);
  private localKeys=new Map<string,string>();
  private sharedKey(id:string){
    const key=this.localKey(id);
    const remote=this.tree.remoteFor(id);
    if(!remote||this.briefs().some(p=>p.key===key))return key;
    return this.briefs().find(p=>p.folder===remote)?.key??key;
  }
  private localKey(id:string){
    if(id==='workshop'||id==='browser')return 'workshop';
    if(/^pd-[a-f0-9-]{36}$/.test(id))return id;
    const local='pd.key.'+browserScope()+'.'+id;
    let key=this.localKeys.get(local)||localStorage.getItem(local);
    if(!key){key='pd-'+crypto.randomUUID();this.localKeys.set(local,key);localStorage.setItem(local,key);}
    return key;
  }
  projectKey=computed(()=>this.sharedKey(this.group()?.id||this.project()));
  @ViewChild(Invitations) invitations?:Invitations;
  @ViewChild(Settings) settingsPanel?:Settings;
  @ViewChild(MetricsPanel) metrics?:MetricsPanel;
  @ViewChild('newGroup') newGroup?:ElementRef<HTMLDialogElement>;
  private linkedFoldersInFlight=new Set<string>();
  tourOffer=signal(false);
  projectPrompt=signal(false);
  private communityView=viewChild(Community);
  browseGames(){
    this.navigate('Community');
    afterNextRender(()=>this.communityView()?.openGames(),{injector:this.injector});
  }
  // A browser restart loses the directory grant. Remember only the member's
  // project ID and resolve it against their current workspace before opening.
  private rootKey=computed(()=>'pd.last-root.'+this.feedbackOwner());
  private lastRoot=linkedSignal(()=>{
    const key=this.rootKey();
    try{return localStorage.getItem(key);}catch{return null;}
  });
  private rememberRoot(key:string|null){
    if(!this.desktop.browser)return;
    this.lastRoot.set(key);
    try{
      if(key)localStorage.setItem(this.rootKey(),key);
      else localStorage.removeItem(this.rootKey());
    }catch{/* Storage is optional. */}
  }
  // Keep the last open project separate from Home's last game shortcut.
  // Only persist an opaque key. Resolve it against this member's live list.
  readonly isGameProject=(item:{game?:ProjectBrief})=>!!item.game;
  private startupGameKey=computed(()=>'pd.start-game.'+this.feedbackOwner());
  private checkedGame=false;
  private rememberStartupGame(key?:string){
    try{
      if(key)localStorage.setItem(this.startupGameKey(),key);
      else localStorage.removeItem(this.startupGameKey());
    }catch{/* Storage is optional. */}
  }
  private restoreGame(rows:ProjectBrief[]){
    if(this.checkedGame||this.bench?.projectListState()!=='ready')return;
    this.checkedGame=true;
    if(this.startOnHome||!this.preferences.explicitStartup()||!this.preferences.restore()||ownerPanel||billingIntent||updatesOnly)return;
    const storage=this.startupGameKey();
    let key:string|null;
    try{key=localStorage.getItem(storage);}catch{return;}
    if(!key||!rows.some(row=>row.key===key&&row.foundation&&!row.local))return;
    afterNextRender(()=>{
      if(this.startupGameKey()!==storage||this.epoch||this.landing()!=='auto'||this.frame.page()||
         !this.preferences.restore()||!['cloud-browser','workshop'].includes(this.project())||
         document.querySelector('dialog[open]'))return;
      const project=this.savedProjects().find(p=>p.key===key&&p.cloud&&p.game);
      if(project)this.chooseGroup(project.id);
    },{injector:this.injector});
  }
  private checkedRoot=false;
  private checkedWelcome=false;
  syncAvailable=signal(false);
  updateBriefs(rows:ProjectBrief[]){
    this.syncAvailable.set(this.bench?.syncAvailable()??false);
    this.briefs.set(rows);this.resumeUploads();
    this.restoreGame(rows);
    if(this.desktop.browser&&!this.checkedRoot&&this.bench?.projectListState()==='ready'){
      this.checkedRoot=true;
      const key=this.lastRoot(),owner=this.feedbackOwner();
      if(key&&!rows.some(r=>r.key===key&&!r.foundation))this.rememberRoot(null);
      if(key&&!this.startOnHome&&this.lastRoot()===key&&this.preferences.restore()&&!ownerPanel&&!billingIntent&&!updatesOnly){
        afterNextRender(()=>{
          if(this.feedbackOwner()!==owner||this.epoch||this.project()!=='cloud-browser'||this.frame.page()||
            document.querySelector('dialog[open]')||!this.preferences.restore()||this.lastRoot()!==key)return;
          const project=this.savedProjects().find(p=>this.sharedKey(p.id)===key&&!p.game);
          if(project&&this.briefs().some(r=>r.key===key&&!r.foundation))this.chooseGroup(project.id);
        },{injector:this.injector});
      }
    }
    if(this.checkedWelcome)return;
    this.checkedWelcome=true;
    // Folderless Desktop projects are stored in the active member's Workbench.
    // Resolve the saved key only after its registry has loaded.
    const restore=this.restoreLocal;
    if(restore&&rows.some(row=>row.local&&row.key===restore)){
      afterNextRender(()=>{
        if(!this.epoch&&!this.frame.page()&&this.briefs().some(row=>row.local&&row.key===restore))
          this.chooseGroup(restore);
      },{injector:this.injector});
    }
    const member=account(),key='pd.welcome.'+(member?.memberId||this.desktop.member()?.id);
    if(ownerPanel||billingIntent||updatesOnly||rows.length||member?.hasModel||(!member&&!this.desktop.api?.workspace)||localStorage.getItem(key))return;
    if(this.newGroup&&!document.querySelector('dialog[open]')){
      this.tourOffer.set(true);
      // Let Angular render the welcome actions before the dialog chooses focus.
      afterNextRender(()=>{
        if(!this.newGroup||document.querySelector('dialog[open]')){
          this.tourOffer.set(false);
          return;
        }
        this.newGroup.nativeElement.showModal();
        this.projectPrompt.set(true);
        localStorage.setItem(key,'seen');
      },{injector:this.injector});
    }
  }
  @ViewChild(ProjectAssets) projectPanel?:ProjectAssets;
  @ViewChild(AssetHistory) historyPanel?:AssetHistory;
  hasHistory=computed(()=>!!this.desktop.api?.assetHistory&&!this.portable()&&/^[a-f0-9]{16}$/.test(this.project())&&this.doc()?.id===this.project());
  files=signal<ProjectFiles|null>(null);
  studioOwner=computed(()=>{
    const owner=account()?.memberId||this.desktop.member()?.id||'';
    const creations=this.desktop.browser?'cloud-browser':'creations';
    if(this.project()===creations&&owner)return owner;
    return browserScope()||(this.desktop.hasAccount?owner:'local');
  });
  private fileScope=computed(()=>{
    const key=this.projectKey(),cloud=!!this.cloudProject();
    const owner=account()?.memberId||this.desktop.member()?.id;
    if((this.desktop.hasAccount||account())&&!owner||!this.group()||['workshop','creations','browser'].includes(this.group()!.id))return '';
    if(cloud&&!this.syncAvailable())return '';
    if(!cloud&&this.desktop.browser&&account())return '';
    if(!cloud&&this.desktop.hasAccount&&!this.checkedWelcome&&!this.briefs().length)return '';
    return JSON.stringify([owner||'local',key,cloud]);
  });
  private draining=false;
  private resumeClock=0;
  @HostListener('window:online')
  private resumeUploads(){
    clearTimeout(this.resumeClock);
    const owner=account()?.memberId||this.desktop.member()?.id;
    if(!owner||!this.syncAvailable()||!navigator.onLine)return;
    this.resumeClock=window.setTimeout(async()=>{
      if(this.draining)return;
      this.draining=true;
      try{
        for(const row of this.briefs()){
          const allowed=()=>this.feedbackOwner()===owner&&this.syncAvailable()&&this.files()?.key!==row.key&&
            row.key!=='workshop'&&this.briefs().some(r=>r.key===row.key&&!r.local);
          if(!allowed())continue;
          const background=new ProjectFiles(owner,row.key,true);
          try{await background.resumePending(allowed);}catch{/* Keep a durable draft and show the issue on reopen. */}
        }
      }finally{this.draining=false;}
    },1500);
  }
  private startFiles(scope:string){
    const store=scope?new ProjectFiles(...JSON.parse(scope) as [string,string,boolean]):null;
    this.files.set(store);this.resumeUploads();
    if(store)void store.open().catch(()=>store.problem.set('Cannot open project storage. Check available disk space.'));
    return store;
  }
  linkedRows=computed(()=>{
    const rows=new Map<string,Cached>();
    for(const r of this.files()?.rows().values()||[]){
      if(r.binding)rows.set(r.binding,r);
      if(r.studio)rows.set('studio:'+r.studio,r);
      rows.set('project:'+r.entry.id,r);
    }
    return rows;
  });
  projectRow(id:string){return this.linkedRows().get(binding(this.project(),id))??this.linkedRows().get(id);}
  assetOrigin=computed(()=>!this.portable()||this.game()?'Game folder':this.project().startsWith('drive-')?'Linked folder':'Preview');
  libraryItems=computed(()=>libraryItems(this.project(),this.assets(),this.files()?.rows()??new Map()));
  hasOriginals=computed(()=>!!this.files()?.cloud&&this.libraryItems().some(item=>!!item.source));
  supportingFiles=computed(()=>this.libraryItems().filter(i=>i.saved&&!['model','sound'].includes(i.saved.entry.kind)));
  catalogExtras=computed(()=>{
    const assets:Asset[]=[];
    const visible=new Set(this.assets().map(a=>a.id));
    for(const item of this.libraryItems()){
      if(item.source||!item.saved)continue;
      const a=item.saved.entry;
      if(visible.has('project:'+a.id)||!['model','sound'].includes(a.kind))continue;
      assets.push({id:'project:'+a.id,name:a.name,kind:a.kind==='model'?'model':'sound',path:a.name,aliases:[],uses:[],
        tags:a.tags,bytes:a.size,mtime:item.saved.version,facts:a.facts,review:a.review==='review'||a.review==='replace'?{reason:'Needs review'}:undefined});
    }
    return assets.map(a=>this.organizedAsset(a));
  });
  storageLabel(a:Asset){
    if(!this.files()||a.creation||a.id.startsWith('trial:'))return '';
    const row=this.projectRow(a.id);
    const source=a.id.startsWith('project:')?'':this.assetOrigin();
    return [source,row?this.rowStatus(row):''].filter(Boolean).join(' · ');
  }
  unloadedModels=computed(()=>this.catalogExtras().filter(a=>a.kind==='model').map(a=>({id:a.id.slice('project:'.length),name:a.name})));
  rowStatus(r:Cached){return availability(r,this.files()!);}
  activateAsset(a:Asset){
    const row=this.projectRow(a.id);
    if(!row||!a.id.startsWith('project:')){this.select(a,true);return;}
    if(!row.entry.file){this.projectPanel?.show(row.entry.id);return;}
    const store=this.files()!;
    void store.file(row).then(file=>{if(store===this.files())return this.openProjectFile({row,file});})
      .catch(e=>this.importError.set(e.message));
  }
  private async saveStudio(item:StudioItem){
    const store=this.files();
    if(!store||item.project!==this.project()||item.kind==='model')return;
    // Recordings, imported takes and their links stay in Studio. A Cloud copy
    // is a separate, explicit import in the asset library.
    if(store.cloud&&(item.kind==='sound'||item.kind==='animation'))return;
    const model=item.modelId?this.projectRow(item.modelId)?.entry.id:undefined;
    try{
      if(item.kind==='sound'&&!item.blob){
        const sound=item.meta?.['soundId'],cue=item.meta?.['cueId'];
        const target=typeof sound==='string'?this.linkedRows().get('studio:'+sound):typeof cue==='string'?this.projectRow(cue):undefined;
        if(model&&target)await store.save({...target.entry,model},undefined,target.binding,target.token);
        return;
      }
      const key='studio:'+item.id;
      const opened=/^project-([a-f0-9-]{36}|[a-f0-9]{64})\.([a-f0-9]{64})$/.exec(item.id);
      let id=this.linkedRows().get(key)?.entry.id??(opened?.[1]||await identifier(key));
      let previous=store.rows().get(id);
      if(previous&&previous.studio!==item.id&&(!opened||
        await identifier(previous.entry.file?.parts.join()||'')!==opened[2])){
        // A different version arrived while the editor was open. Leave both
        // revisions intact, including the local draft in the source library.
        id=crypto.randomUUID();previous=undefined;
        this.importError.set('The file changed on another device. Your edit was saved as a separate asset.');
      }
      const file=packStudio(item);
      await store.save({...fromFile(file,id),...previous?.entry,name:clean(item.title||file.name).replace(/[\/]/g,' '),
        source:'studio',model:model??previous?.entry.model},file,previous?.binding,previous?.token,item.id);
    }catch(e){this.importError.set('Saved in Studio. Project copy failed. '+(e as Error).message);}
  }
  async openProjectFile({row,file}:{row:Cached;file:File}){
    const store=this.files(),project=this.project(),group=this.group();
    if(!store||!group)return;
    this.recordVisit('file',row.entry.id,store.key);
    if(row.entry.kind==='model'){
      const id='cloud-'+group.id;
      const asset=await this.folder(id).import(file,row.entry.id);
      if(store!==this.files())return;
      this.navigate('Models');this.switchProject(id,true,asset);this.details.set(true);
    }else{
      const input=await unpackStudio(file);
      if(store!==this.files()||project!==this.project()||input.kind==='model')return;
      const modelId=this.assets().find(a=>this.projectRow(a.id)?.entry.id===row.entry.model&&!!row.entry.model)?.id;
      const stable=row.studio||'project-'+row.entry.id+'.'+await identifier(row.entry.file?.parts.join()||'');
      const existing=this.library.items().find(i=>i.id===stable);
      const saved=existing||await this.library.save({...input,id:stable,modelId:input.kind==='sound'?undefined:modelId},false);
      if(store!==this.files()||project!==this.project())return;
      if(modelId&&input.kind==='sound'&&!this.library.items().some(i=>i.modelId===modelId&&i.meta?.['soundId']===saved.id)){
        await this.library.save({title:saved.title,notes:'',kind:'sound',modelId,meta:{soundId:saved.id}},false);
      }
      if(store===this.files()&&project===this.project()){this.frame.leave();this.openTool(input.kind,modelId,saved.id);}
    }
  }
  contextFocus=signal('');
  askAbout(entry:Entry){
    this.contextFocus.set(entry.id);this.navigate('Models');this.openProjectChat();
  }
  hybrid=viewChild(HybridPanel);
  private toolsPanel=viewChild(ArtTools);
  readonly editableModel=computed(()=>{
    const revision=this.toolsPanel()?.revisions(),asset=this.selected();
    if(revision&&!revision.preview()&&revision.modelId()===asset?.id&&revision.ref().key===asset.creation?.key)return revision;
    return undefined;
  });
  comparePoses(){
    if(this.mode()!=='Rigging')this.mode.set('Animation');
    requestAnimationFrame(()=>{
      const control=this.inspector.nativeElement.querySelector<HTMLElement>('.pose-comparison button');
      control?.scrollIntoView({block:'center'});control?.focus({preventScroll:true});
    });
  }
  locateJoint(index:number){
    const tools=this.toolsPanel();
    if(!tools||!Number.isInteger(index)||index<0||index>=tools.meta().boneNames.length)return;
    this.mode.set('Rigging');tools.joint.set(index);tools.skeleton.set(true);
  }
  modelContext=computed(()=>{
    const a=this.selected();
    if(!a||a.kind!=='model')return this.copperContext();
    const advice=this.hybrid()?.advice()??motionAdvice(a);
    return modelSummary(this.releaseSummary(),[this.hybrid()?.summary(),advice.title,advice.reason],this.projectDetails());
  });
  private projectBrief=computed(()=>this.briefs().find(b=>b.key===this.projectKey()));
  release=computed(()=>releaseContext(this.projectBrief()?.platform??'',this.game()?.releaseHints));
  private releaseSummary=computed(()=>this.projectBrief()||this.game()?this.release().summary:'');
  copperContext=computed(()=>[this.releaseSummary(),this.projectDetails()].filter(Boolean).join(' | ').slice(0,950));
  private projectDetails=computed(()=>{
    const project=this.projectBrief();
    if(!project){
      const game=this.game();
      return game?[game.name,game.description?.slice(0,180),game.version?'Godot '+game.version:'',game.renderer].filter(Boolean).join(' | '):'';
    }
    const rows=[...this.files()?.rows().values()||[]].map(r=>r.entry);
    const focus=this.contextFocus()||this.projectRow(this.key())?.entry.id;
    const summary=rows.sort((a,b)=>Number(b.id===focus)-Number(a.id===focus)).slice(0,10)
      .map(a=>[a.name,a.tags.join(', '),a.collections?.join(', '),a.review,a.note,a.model?'for '+(this.files()?.rows().get(a.model)?.entry.name||'linked model'):'',a.uses+' references',a.facts?a.facts.triangles+' triangles':'',a.file?'available':'metadata only'].filter(Boolean).join(' · '));
    return [project.name,project.genre,project.description.slice(0,180),project.directions.slice(0,200),...summary].filter(Boolean).join(' | ').slice(0,950);
  });
  newLocal=signal(false);
  openNewProject(input:HTMLInputElement,dialog:HTMLDialogElement){
    input.value='';
    this.newLocal.set(!this.desktop.browser&&!!this.bench?.full());
    this.importError.set('');
    // Apply the location and enabled controls before showModal chooses focus.
    afterNextRender(()=>{
      if(document.querySelector('dialog:modal'))return;
      dialog.showModal();
      this.projectPrompt.set(true);
      if(this.bench?.lastFreeSlot())dialog.scrollTop=0;
    },{injector:this.injector});
  }
  cloudProject=computed(()=>this.briefs().find(p=>p.key===this.projectKey()&&!p.local&&p.key!=='workshop'));
  cloudGroup(id:string){
    return this.briefs().some(p=>p.key===this.sharedKey(id)&&!p.local&&p.key!=='workshop');
  }
  cloudGroups=computed(()=>this.groups().filter(g=>this.cloudGroup(g.id)));
  onlyCloudGame=computed(()=>{
    const rows=this.cloudGroups();
    return rows.length===1?this.savedProjects().find(p=>p.id===rows[0].id)?.game:undefined;
  });
  projectListOpen=signal(false);
  projectSearch=signal('');
  savedProjects=computed(()=>this.groups()
    .filter(g=>!['browser','workshop','creations'].includes(g.id))
    .map(g=>{
      const key=this.sharedKey(g.id),row=this.briefs().find(p=>p.key===key);
      const r=row?.foundation;
      const design=r&&validFoundation(r)?(r.pixel?'':'Modern · ')+gameDetails(r):'';
      return {id:g.id,key,name:g.name,about:row?.description?.trim()||'',design,cloud:this.cloudGroup(g.id)||!!(!row&&g.remote),game:row?.foundation?row:undefined};
    }));
  private recentKey=computed(()=>'pd.last-game.'+this.feedbackOwner());
  private recentGame=linkedSignal(()=>{
    const key=this.recentKey();
    try{return localStorage.getItem(key);}catch{return null;}
  });
  rememberGame(key:string){
    this.rememberStartupGame(key);
    this.rememberRoot(null);
    const project=this.savedProjects().find(p=>p.game?.key===key);
    if(project)this.recordVisit('project',project.id);
    this.recentGame.set(key);
    try{localStorage.setItem(this.recentKey(),key);}catch{/* This visit only. */}
  }
  continueGame=computed(()=>{
    if(!this.preferences.restore()||!['cloud-browser','workshop'].includes(this.project()))return;
    // Resolve the opaque key against this member's current list. Never restore a
    // cached name, recipe or folder. A sole game also works after an upgrade.
    const games=this.savedProjects().flatMap(({id,game})=>
      game?.foundation&&validFoundation(game.foundation)?[{id,game}]:[]);
    return games.find(p=>p.game.key===this.recentGame())??(games.length===1?games[0]:undefined);
  });
  // Explicit startup choices win over restoration. An existing folder or
  // project can still open directly when the creator prefers that workflow.
  preferences=inject(Preferences);
  private readonly startOnHome=this.preferences.home();
  private landing=signal<'auto'|'home'|'work'>('auto');
  homeVisible=computed(()=>{
    if(this.frame.page()||this.full()||this.landing()==='work')return false;
    if(this.landing()==='home')return true;
    if(ownerPanel||billingIntent||updatesOnly||this.separate()||this.trying()||
       this.fromFeedback()||this.fromChecks()||this.layout()!=='preview')return false;
    if(this.startOnHome)return true;
    if(!this.preferences.restore()||!['workshop','cloud-browser'].includes(this.project()))return false;
    return !!(this.webMember()||this.desktop.member()||this.recentGame());
  });
  goHome(){
    this.frame.leave();
    this.stopForFeedback();
    this.alerts.set(false);
    this.landing.set('home');
    afterNextRender(()=>this.homeView()?.focusPrimary(),{injector:this.injector});
  }
  recordVisit(kind:Parameters<typeof recentId>[0],key:string,project=''){
    rememberVisit(this.feedbackOwner(),recentId(kind,key,project));
  }
  gameHome=computed(()=>{
    if(!this.homeVisible())return;
    const recent=this.savedProjects().find(p=>p.game?.key===this.recentGame()&&p.game);
    const game=recent?.game,recipe=game?.foundation;
    if(!recent||!game||!recipe||!validFoundation(recipe))return;
    return {id:recent.id,game,recipe,parts:catalog(recipe),palette:palettes[recipe.theme],genre:modes[recipe.mode][0]};
  });
  private homeView=viewChild(StudioHome);
  private resumeGame=computed(()=>this.homeView()?.resumeGame());
  openHomeFiles(key:string,entry:string){
    const owner=this.feedbackOwner(),project=this.savedProjects().find(p=>p.key===key);
    if(!project)return;
    this.navigate('Models');
    this.chooseGroup(project.id);
    afterNextRender(()=>{
      const store=this.files();
      if(this.feedbackOwner()!==owner||store?.owner!==owner||store.key!==key)return;
      this.recordVisit('file',entry,key);
      this.projectPanel?.show(entry);
    },{injector:this.injector});
  }
  private gameFromHome=false;
  openHomeGame(panel:FoundationPanel,id?:string,draft?:string){
    const project=this.savedProjects().find(p=>p.id===id);
    if(id&&!project?.game)return;
    this.gameFromHome=true;
    if(project){this.navigate('Models');this.chooseGroup(project.id);}
    if(draft)panel.resumeDraft(draft);
    else if(project?.game)panel.show(project.game.name,project.game);
    else panel.show('',undefined,undefined,undefined,!panel.bench().connected());
    if(!panel.open())this.gameFromHome=false;
  }
  closeGame(next?:string){
    const panel=this.foundationView();
    if(next&&panel&&this.savedProjects().some(p=>p.id===next&&p.game)){
      this.openHomeGame(panel,next);
      return;
    }
    if(this.gameFromHome){
      this.gameFromHome=false;
      this.goHome();
    }else this.restoreGameFocus();
  }
  private editGame=viewChild<ElementRef<HTMLButtonElement>>('editGame');
  restoreGameFocus(){
    // A first save or Continue can remove the opener. Chromium may still
    // report the last control in the closed dialog until its next layout.
    const active=document.activeElement;
    if(active!==document.body&&!active?.closest('pd-foundation dialog:not([open])'))return;
    if(document.querySelector('dialog:modal'))return;
    (this.resumeGame()??this.editGame())?.nativeElement.focus();
  }
  gamePictures=signal<Record<string,string>>({});
  savedPartNames=signal<Record<string,string>>({});
  gamePartNames=computed(()=>{
    const home=this.gameHome();
    return home?.parts.map(p=>home.recipe.swaps?.[p.role]?this.savedPartNames()[p.role]||'Your artwork':p.model).join(' · ');
  });
  projectSections=computed(()=>{
    const query=this.projectSearch().trim().toLowerCase();
    const matches=this.savedProjects().filter(p=>[p.name,p.about,p.design].some(text=>text.toLowerCase().includes(query)));
    return [
      {name:'Cloud projects',icon:'cloud',items:matches.filter(p=>p.cloud)},
      {name:this.desktop.browser?'On this device':'Local projects',icon:'hard-drive',items:matches.filter(p=>!p.cloud)}
    ].filter(section=>section.items.length);
  });
  openSavedProjects(dialog:HTMLDialogElement){
    this.projectSearch.set('');
    this.projectListOpen.set(true);
    afterNextRender(()=>{
      if(!document.querySelector('dialog:modal'))dialog.showModal();
      else this.projectListOpen.set(false);
    },{injector:this.injector});
  }
  groupNames=computed(()=>this.groups().map(g=>g.name));
  foundation=computed(()=>this.briefs().find(p=>p.key===this.projectKey()&&p.foundation));
  private building=0;
  async loadFoundation(row:ProjectBrief){
    const r=row.foundation,id='cloud-'+row.key;
    if(!r||!validFoundation(r)||this.project()!==id||this.activeGame())return;
    const sequence=++this.building;
    try{
      const binding=r.swaps?await (await import('./piece-library')).restorePieces(this.feedbackOwner(),row,r):{};
      const fits=r.swaps?await (await import('./piece-fit')).prepareFits(r,binding):{};
      const files=await (await import('./foundation-godot')).generate(r,row.name,undefined,fits);
      const inputs=Object.entries(files).map(([path,bytes])=>{
        const file=new File([new Uint8Array(bytes)],path.split('/').pop()!);
        Object.defineProperty(file,'webkitRelativePath',{value:'Foundation/'+path});
        return file;
      });
      const inspected=await inspectGame(inputs);
      const folder=new BrowserLibrary();
      const first=await folder.linkGame(inspected),{game,catalog}=inspected;
      if(this.project()!==id||sequence!==this.building||this.activeGame())return;
      const old=this.folders.get(id);
      if(old)folder.retainImports(old);
      this.folders.set(id,folder);
      this.switchProject(id,true,first);
      this.doc.update(doc=>doc&&({...doc,game,catalog}));
      old?.dispose();
    }catch{this.importError.set('Could not prepare foundation assets. Reopen the project to retry.');}
  }
  async inspectSculpture({file,key,credit}:import('./collection').ModelCopy & {key:string}){
    const id='cloud-'+(this.groups().find(g=>this.sharedKey(g.id)===key)?.id||key);
    try{
      const store=this.files();
      const row=store&&(store.key===key||this.group()?.id===key)?await store.import(file):undefined;
      if(store!==this.files())return;
      const asset=await this.folder(id).import(file,row?.entry.id);
      if(store!==this.files())return;
      if(credit)asset.starterCredit=credit;
      this.navigate('Models');this.switchProject(id,true,asset);this.details.set(true);
    }catch(e){this.importError.set(e instanceof Error?e.message:'Could not open mesh.');}
  }
  cleanProjects(keys:string[]){
    const active=keys.includes(this.projectKey());
    const rev=this.briefs().find(p=>keys.includes(p.key))?.rev;
    if(keys.includes(this.lastRoot()??''))this.rememberRoot(null);
    const ids=keys.map(key=>'cloud-'+key);
    const removed=this.groups().filter(g=>keys.includes(this.sharedKey(g.id)));
    this.tree.remove([...keys,...removed.map(g=>g.id)]);
    for(const group of removed){
      ids.push(...(group.drives||[]).map(d=>d.id));
      const link='pd.key.'+browserScope()+'.'+group.id;
      localStorage.removeItem(link);this.localKeys.delete(link);
    }
    if(active){this.building++;this.switchProject(this.desktop.browser?'cloud-browser':'workshop',true);}
    for(const id of ids){
      this.folders.get(id)?.dispose();this.folders.delete(id);
      localStorage.removeItem(gameKey(this.feedbackOwner(),id));
      localStorage.removeItem(categoryKey(this.feedbackOwner(),id));
      this.checkViews.delete(reviewKey(this.feedbackOwner(),id));
      localStorage.removeItem(checksKey(id,this.desktop.browser?account()?.memberId:undefined));
      for(const prefix of ['map-list:','environment:','selection:','model:'])localStorage.removeItem(prefix+id);
      const prefix='pd.organize.v1.'+browserScope()+'.'+id+'.';
      for(const item of Object.keys(localStorage))if(item.startsWith(prefix))localStorage.removeItem(item);
    }
    this.gameRoots.update(map=>new Map([...map].filter(([id])=>!ids.includes(id))));
    for(const id of ids)localStorage.removeItem(reviewKey(this.feedbackOwner(),id));
    const owner=account()?.memberId||this.desktop.member()?.id||'local';
    purgeTrailCheckpoints(owner,keys);
    clearComparisons(owner,keys);
    void Promise.all([ProjectFiles.remove(owner,keys),purgeKits(owner,keys,rev),this.library.removeProjects(browserScope()||(this.desktop.hasAccount?owner:'local'),ids)])
      .catch(()=>this.importError.set('The project was removed. Local cache cleanup could not finish.'));
  }
  newGameFolder=signal('');
  revealProblem=signal('');
  async revealGame(){
    const id=this.project(),owner=this.feedbackOwner(),api=this.desktop.api;
    if(!api?.revealGame||!this.canPlay())return;
    const {error}=await api.revealGame(id).catch(()=>({error:'Could not show the local game folder.'}));
    if(id===this.project()&&owner===this.feedbackOwner())this.revealProblem.set(error||'');
  }
  attachFoundation({project,folder}:{project:ProjectBrief;folder:string}){
    const group=this.groups().find(g=>this.sharedKey(g.id)===project.key);
    if(!group){this.importError.set('Game saved. Select the project and add the new Godot root.');return;}
    // Creation hands off to the new folder even when the preview started on Home.
    this.gameFromHome=false;
    this.tree.attach(group,folder);
    this.navigate('Models');this.switchProject(folder);
    this.localOpen.set(true);this.collapsed.set(false);
    this.newGameFolder.set(folder);
  }
  foundationSaved(row:ProjectBrief){
    this.rememberGame(row.key);
    this.collapsed.set(false);
    if(this.group()?.id!==row.key){
      this.navigate('Models');this.chooseGroup(row.key);
    }else void this.loadFoundation(row);
  }
  projectTitle=computed(()=>this.briefs().find(p=>p.key===this.projectKey())?.name||this.doc()?.game?.name||this.group()?.name||'Project');
  canPlay=computed(()=>!!this.desktop.api?.playGame&&!this.portable()&&/^[a-f0-9]{16}$/.test(this.project())&&this.doc()?.id===this.project());
  game=computed(()=>this.project()==='creations'||this.stale()?undefined:this.doc()?.game);
  @ViewChild('bench') bench?:Workbench;
  @ViewChild(CloudStarter) starterPanel?:CloudStarter;
  @ViewChild('gameFilesInput') gameInput?:ElementRef<HTMLInputElement>;
  private gameRoots=signal(new Map<string,LinkedGame>());
  activeGame=computed(()=>this.gameRoots().get(this.project()));
  canLinkRoot=computed(()=>{
    const group=this.group();
    return this.desktop.browser&&group&&!['browser','workshop','creations'].includes(group.id)
      &&this.project()==='cloud-'+group.id&&!this.activeGame();
  });
  disconnectedRoot=computed(()=>this.canLinkRoot()&&!this.foundation()&&this.lastRoot()===this.projectKey());
  private trackGame(root:LinkedGame){
    this.gameRoots.update(roots=>new Map(roots).set(root.id,root));
  }
  private folderCheck=signal<{root:LinkedGame;time:string;change:string}|null>(null);
  folderStatus=computed(()=>{
    const check=this.folderCheck();
    if(!check||check.root!==this.activeGame())return '';
    return 'Checked '+check.time+' · '+check.change;
  });
  private checkedFolder(root:LinkedGame,previous?:LinkedGame,manual=false){
    let change='Folder connected';
    if(previous?.id===root.id){
      const old=new Map(previous.catalog.map(a=>[a.id,a.version]));
      const changed=root.catalog.filter(a=>!old.has(a.id)||old.get(a.id)!==a.version);
      for(const item of root.catalog)old.delete(item.id);
      const names=[...changed.map(a=>a.name),...previous.catalog.filter(a=>old.has(a.id)).map(a=>a.name)];
      change=names.length?'Changed · '+names.slice(0,2).join(', ')+(names.length>2?' +'+(names.length-2):''):
        !manual&&this.folderCheck()?.root===previous?this.folderCheck()!.change:'No asset changes detected';
    }
    this.folderCheck.set({root,time:new Date().toLocaleTimeString(),change});
  }
  refreshingGame=signal(false);
  private gameTimer?:number;
  gameDecision=signal<Decision|null>(null);
  @ViewChild('gameDialog') gameDialog!:ElementRef<HTMLDialogElement>;
  private askGame(decision:Decision){
    const dialog=this.gameDialog.nativeElement;
    if(dialog.open)return Promise.resolve('');
    this.gameDecision.set(decision);
    return new Promise<string>(resolve=>{
      dialog.returnValue='';
      dialog.addEventListener('close',()=>{
        this.gameDecision.set(null);
        resolve(dialog.returnValue);
      },{once:true});
      afterNextRender(()=>dialog.showModal(),{injector:this.injector});
    });
  }
  private async applyGame(files:File[],dir?:Directory,rescan=false,newProject=false,manual=false){
    const stamp=JSON.stringify(files.map(f=>[f.webkitRelativePath,f.size,f.lastModified]));
    const currentRoot=this.activeGame();
    if(rescan&&currentRoot&&stamp===currentRoot.stamp){
      this.checkedFolder(currentRoot,currentRoot,manual);
      return;
    }
    const project=this.project(),group=this.group(),prior=this.activeGame(),owner=this.feedbackOwner();
    const stale=()=>project!==this.project()||prior!==this.activeGame()||owner!==this.feedbackOwner();
    const inspected=await inspectGame(files);
    const folder=new BrowserLibrary();
    const first=await folder.linkGame(inspected),{game,catalog}=inspected;
    const source=await identifyGame(files,game.name);
    const interrupted=()=>rescan&&(this.separate()||this.layout()!=='preview'||document.querySelector('dialog[open]'));
    if(stale()||interrupted())return;
    const bench=this.bench!;
    let key=!newProject&&group&&!['browser','workshop','creations'].includes(group.id)?group.id:'';
    let name=game.name;
    this.importError.set('');
    if(!key){
      const existing=this.briefs().filter(p=>!p.foundation&&p.key!=='workshop')
        .sort((a,b)=>Number(b.name===name)-Number(a.name===name)).find(p=>{
        const known=identity(owner,'cloud-'+p.key);
        return known?known.config===source.config||known.name===source.name&&known.root===source.root:p.name===name;
      });
      if(existing){
        const choice=await this.askGame({kind:'duplicate',name:existing.name,
          detail:'Open this project to keep its private reminders and categories. A separate project starts with an empty queue.'});
        if(!choice||stale())return;
        if(choice==='open')key=existing.key;
        else{
          let number=2;
          do{name=game.name.slice(0,54)+' ('+(number++)+')';}while(this.briefs().some(p=>p.name===name));
        }
      }
    }
    const reuse=!!key;
    if(!key){
      if(bench.full()){
        this.importError.set('No project slots available. Open an existing project to reconnect its folder.');
        return;
      }
      key=(await bench.blank(name,undefined,!bench.connected())).key;
      if(stale())return;
    }
    const id='cloud-'+key;
    const previousRoot=identity(owner,id);
    if(previousRoot&&previousRoot.name!==source.name&&previousRoot.config!==source.config){
      if(rescan)throw Error('Project changed');
      await this.askGame({kind:'different',name:previousRoot.name,
        detail:'This folder contains “'+source.name+'”. Choose the original folder or use New project for this game.',
        paths:[previousRoot.root+'/project.godot → '+source.root+'/project.godot']});
      return;
    }
    const links=await prepareLinks(owner,id,source,folder.assets(),a=>folder.identify(a.id),rescan);
    if(stale()||interrupted())return;
    if(links.paths.length){
      if(rescan)throw Error('Project changed');
      const answer=await this.askGame({kind:'relink',name:game.name,paths:links.paths,
        detail:'Confirm this is the same game. Check the old and new paths before linking your local work. Older notes may only have file dates and sizes.'});
      if(answer!=='relink'||stale())return;
    }
    if(reuse&&!this.groups().some(g=>g.id===key))return;
    links.commit();
    if(links.paths.length&&project===id){
      this.categories.set(readCategories(this.categoryScope()));
      this.feedbackPanel?.refreshLinks();
    }
    const returning=reuse&&!rescan&&(this.disconnectedRoot()||this.frame.page()==='Feedback'||newProject||!!links.paths.length);
    const fromNote=returning&&!newProject&&this.frame.page()==='Feedback';
    const old=this.folders.get(id);
    if(old)folder.retainImports(old,rescan);
    const assets=folder.assets(),selected=assets.find(m=>m.id===this.key()),current=this.doc()?.assets.find(m=>m.id===this.key());
    const root={id,dir,stamp,game,catalog,baselines:links.baselines};
    this.checkedFolder(root,prior,!rescan||manual);
    this.trackGame(root);
    if(!rescan)this.linkFailed.set(false);
    this.folders.set(id,folder);
    // Keep the current camera, selection and Copper draft through unrelated saves.
    if(rescan&&selected&&current&&selected.version===current.version&&selected.fileHash===current.fileHash){
      this.doc.update(doc=>doc&&({...doc,game,catalog,assets,total:assets.length}));
      old?.dispose();
      return;
    }
    if(!rescan)this.rememberRoot(key);
    let last:string|null=null;
    if(returning&&this.preferences.restore()){
      try{last=localStorage.getItem('selection:'+id);}catch{/* Storage is optional. */}
    }
    if(newProject)this.navigate('Models');
    const restored=last&&links.redirect.get(last)||last;
    const previous=restored?assets.find(a=>a.id===restored):undefined;
    this.switchProject(id,true,fromNote?undefined:previous||selected||first);
    old?.dispose();
    if(!rescan&&!returning)afterNextRender(()=>this.bench?.show('Project settings'),{injector:this.injector});
  }
  private folderRequest?:{scope:string;newProject:boolean};
  connectingGame=signal(false);
  linkFailed=linkedSignal(()=>{this.feedbackScope();return false;});
  private async readGame(input:File[]|Directory,newProject:boolean){
    const scope=this.feedbackScope();
    try{
      const dir=Array.isArray(input)?undefined:input;
      const files=Array.isArray(input)?input:await gameFiles(input);
      if(scope!==this.feedbackScope())return;
      await this.applyGame(files,dir,false,newProject);
    }catch{
      if(scope!==this.feedbackScope())return;
      this.failedGameRead(newProject);
    }finally{this.connectingGame.set(false);}
  }
  private failedGameRead(newProject:boolean){
    if(!newProject)this.linkFailed.set(true);
    if(newProject||this.frame.page()!=='Feedback')
      this.importError.set('Could not read the game. Choose the folder containing project.godot and check file access.');
  }
  async pickGame(newProject=false){
    if(this.connectingGame())return;
    if(this.desktop.api&&(newProject||['browser','workshop','creations'].includes(this.group()?.id||''))&&this.bench?.full()&&!this.newLocal()){this.importError.set('Project limit reached. Delete a project or change plans.');return;}
    if(this.desktop.api){await this.connect('add',newProject);return;}
    const scope=this.feedbackScope();
    const choose=(window as any).showDirectoryPicker;
    if(!choose){
      if(this.gameInput){
        this.folderRequest={scope,newProject};
        this.connectingGame.set(true);
        this.gameInput.nativeElement.click();
      }
      return;
    }
    this.connectingGame.set(true);
    try{
      const dir:Directory=await choose.call(window,{mode:'read'});
      if(scope===this.feedbackScope())await this.readGame(dir,newProject);
    }catch(e){
      if(scope===this.feedbackScope()&&!(e instanceof DOMException&&e.name==='AbortError'))this.failedGameRead(newProject);
    }finally{this.connectingGame.set(false);}
  }
  cancelGamePicker(){
    this.folderRequest=undefined;
    this.connectingGame.set(false);
  }
  async importRoot(input:HTMLInputElement){
    const request=this.folderRequest;
    this.folderRequest=undefined;
    const files=Array.from(input.files??[]);input.value='';
    if(!files.length||request?.scope!==this.feedbackScope()){this.connectingGame.set(false);return;}
    await this.readGame(files,request.newProject);
  }
  async refreshGame(manual=false){
    const current=this.activeGame();
    if(this.refreshingGame()||!current?.dir||document.hidden||current.id!==this.project()||this.separate()||this.layout()!=='preview'||document.querySelector('dialog[open]'))return;
    try{
      this.refreshingGame.set(true);
      const files=await gameFiles(current.dir);
      if(this.activeGame()===current&&current.id===this.project())await this.applyGame(files,current.dir,true,false,manual);
    }catch{
      if(this.activeGame()===current){
        this.trackGame({...current,dir:undefined});
        this.importError.set('Godot sync paused. Reconnect the root in Project settings.');
      }
    }finally{this.refreshingGame.set(false);}
  }
  async openGenerated(file:File,receipt?:string){
    const scope=this.projectKey(),group=this.group(),owner=this.feedbackOwner();
    if(!group||['browser','workshop','creations'].includes(group.id))return;
    const id='cloud-'+group.id;
    try{
      const asset=await this.folder(id).import(file);
      if(this.projectKey()!==scope||this.feedbackOwner()!==owner)return;
      this.frame.leave();
      this.switchProject(id,true,asset);
      this.details.set(true);
      const gameKey=this.foundation()?.key;
      if(asset.creation?.key)this.recordVisit('creation',asset.creation.key,scope);
      if(receipt||gameKey)this.lastModel.set({file,creationKey:asset.creation?.key,text:receipt,owner,id:asset.id,project:id,copy:'',gameKey});
    }catch(e){this.importError.set(e instanceof Error?e.message:'Reopen the model from My Creations.');}
  }
  importScope=computed(()=>JSON.stringify([this.feedbackOwner(),this.projectKey()]));
  importTarget=computed(()=>{
    const mounts=this.mounts().filter(row=>/^[a-f0-9]{16}$/.test(row.id));
    return mounts.find(m=>m.id===this.project())?.id||(mounts.length===1?mounts[0].id:'');
  });
  discussImport(q:Question){
    if(!this.importTarget()||q.project!==this.importTarget())return q.done('The destination changed. Reopen My Creations.');
    this.prepareQuestion({...q,project:this.project()});
  }
  private lastModel=signal<{file:File;creationKey?:string;text?:string;owner:string;id:string;project:string;copy:string;gameKey?:string} | null>(null);
  modelReceipt=computed(()=>{
    const saved=this.lastModel();
    if(!saved||saved.owner!==this.feedbackOwner()||saved.id!==this.selected()?.id||saved.project!==this.project())return;
    const game=this.briefs().find(r=>r.key===saved.gameKey);
    const recipe=game?.foundation;
    const slots=recipe&&validFoundation(recipe)?catalog(recipe).flatMap((item,i)=>
      compatible(recipe,i,true)?[{index:i,label:pieceLabel(recipe,i),part:recipe.swaps?.[item.role]?'custom piece':item.model}]:[]):[];
    const ref=this.selected()?.creation;
    const file=this.folder(saved.project).creationFile(saved.id);
    const sync=this.modelSync.get(saved.id);
    const version=ref?.revision.version??1;
    const pending=!!saved.creationKey&&(
      ref?.key!==saved.creationKey||file?.creation?.key!==saved.creationKey||file.creation.revision.version!==version||
      !sync||sync.key!==saved.creationKey||sync.busy()||sync.dirty()||sync.unsafe()||!!sync.conflict()||
      sync.base().version!==version||this.library.loading().has(saved.id)||this.library.errors().has(saved.id));
    return {...saved,file:file??saved.file,version,pending,game,slots};
  });
  dismissReceipt(){this.lastModel.set(null);}
  previewProp(panel:FoundationPanel,index:number){
    const saved=this.modelReceipt();
    if(!saved?.game||saved.pending||!saved.slots.some(s=>s.index===index))return;
    panel.previewModel(saved.file,saved.game,index);
    this.dismissReceipt();

  }
  progress=signal('');
  transferError=signal('');
  uploadResult=signal('');
  keptPicture=signal(false);
  dropTarget=signal<'row'|'panel'|null>(null);
  remote=computed(()=>this.pilot.catalog()?.projects.find(p=>p.id===this.group()?.remote));
  remoteRows=signal<Awaited<ReturnType<Pilot['driveList']>>>([]);
  drivePath=signal<{id:string;name:string}[]>([]);
  driveView=signal(false);
  driveDownload=signal('');
  saveDriveCopy(file:File){
    this.driveDownload.set(this.downloadFile(file));
  }
  @ViewChild('cloudPanel',{static:true}) panel!:ElementRef<HTMLDialogElement>;
  async task(message:string,work:()=>Promise<void>){
    if(this.progress())return;
    this.uploadResult.set('');this.keptPicture.set(false);this.progress.set(message);this.transferError.set('');this.deleting.set('');
    try{await work();}
    catch(e){this.transferError.set(e instanceof Error?e.message:'Could not complete the transfer.');}
    finally{this.progress.set('');}
  }
  private lastCloudRead=0;
  private readingCloud?:Promise<void>;
  private pollClock?:number;
  private lastDriveRead=0;
  private driveReading=false;
  driveStale=signal(false);
  private failures=0;
  staleCloud=signal(false);
  @HostListener('window:focus')
  @HostListener('window:online')
  @HostListener('document:visibilitychange')
  discoverRemote(resume=true){
    if(!this.pilot.driveEnabled||this.progress()||document.hidden||!navigator.onLine)return;
    const open=this.panel?.nativeElement.open,now=Date.now();
    const drive=open&&this.driveView()&&!this.pendingFile()&&!this.driveAll();
    const interval=resume?2000:Math.min(240000,(open&&!drive?12000:60000)*2**this.failures);
    if(this.pilot.active&&!this.readingCloud&&now-this.lastCloudRead>=interval)
      void this.refreshRemote().catch(()=>{});
    if(!drive||!this.pilot.driveReady()||this.driveReading||now-this.lastDriveRead<(resume?2000:30000))return;
    const path=this.drivePath();
    this.lastDriveRead=now;this.driveReading=true;
    void this.pilot.driveList(path.at(-1)!.id).then(rows=>{
      if(this.drivePath()===path&&this.pilot.driveReady()&&!this.progress()){
        this.remoteRows.set(rows);this.driveStale.set(false);
      }
    }).catch(()=>{if(this.drivePath()===path)this.driveStale.set(true);}).finally(()=>this.driveReading=false);
  }
  async refreshRemote(){
    if(this.readingCloud)return this.readingCloud;
    this.lastCloudRead=Date.now();
    this.readingCloud=this.pilot.refresh().then(()=>{
      this.failures=0;this.staleCloud.set(false);
      this.tree.discover(this.pilot.catalog()!.projects,this.desktop.browser);
    }).catch(e=>{this.failures=Math.min(5,this.failures+1);this.staleCloud.set(true);throw e;}).finally(()=>this.readingCloud=undefined);
    return this.readingCloud;
  }
  accept=accept;
  localReview=signal(false);
  cloudFilter=signal('');
  cloudResults=computed(()=>{
    const query=this.cloudFilter().trim().toLowerCase();
    return this.remote()?.files.filter(f=>!query||(f.name+' '+category(f.name)).toLowerCase().includes(query));
  });
  category=category;
  fileIcons=fileIcons;
  studioFiles=computed(()=>this.library.items().filter(i=>i.kind==='rig'||i.kind==='animation'||(i.kind==='sound'&&!!i.blob)));
  studioPicker=signal(false);
  linkedFiles=signal<{id:string;files:File[]}|null>(null);
  pendingFile=signal<{file:File;item:Awaited<ReturnType<typeof unpackStudio>>;url:string;cloud:boolean}|null>(null);
  clearFile(){
    const asset=this.pendingFile();
    if(asset?.url)URL.revokeObjectURL(asset.url);
    this.pendingFile.set(null);
  }
  closePanel(){
    this.driveScan++;this.clearDriveFile();this.driveDownload.set('');
    this.dropTarget.set(null);this.uploadResult.set('');this.transferError.set('');
    this.clearFile();this.cloudFilter.set('');this.localReview.set(false);this.linkedFiles.set(null);this.studioPicker.set(false);this.deleting.set('');
  }
  async reviewFile(file:File,cloud=false){
    const item=await unpackStudio(file);
    if(!this.panel.nativeElement.open)return;
    this.clearFile();
    this.pendingFile.set({file,item,cloud,url:item.blob?URL.createObjectURL(item.blob):''});
  }
  isPicture=(file:File)=>/\.(png|webp|jpe?g)$/i.test(file.name);
  gameSources=computed(()=>{
    const result:Source[]=[];
    for(const item of this.library.items()){
      const {blob,filename}=item;
      if(item.kind==='rig'&&blob&&filename&&/\.(png|jpe?g|webp)$/i.test(filename)){
        result.push({name:item.title,origin:'Studio · '+this.projectTitle(),model:false,load:async()=>new File([blob],filename,{type:blob.type})});
      }
    }
    for(const a of this.assets()){
      if(a.kind!=='model'||!a.path.toLowerCase().endsWith('.glb')||a.id.startsWith('project:'))continue;
      const file=this.fileName(a.path),url=this.resolveAsset(a.id,String(a.version??a.mtime));
      if(!url||(!url.startsWith('blob:')&&!url.startsWith('/api/projects/')))continue;
      result.push({name:file.replace(/\.glb$/i,''),origin:this.projectTitle(),model:true,remote:!url.startsWith('blob:'),load:async()=>{
        const response=await fetch(url);
        if(!response.ok)throw Error('Open this model again to load it.');
        return new File([await response.blob()],file,{type:'model/gltf-binary'});
      }});
    }
    return result;
  });
  reviewPicture(source:HTMLInputElement,dialog:HTMLDialogElement){
    const file=source.files?.[0];source.value='';
    if(!file)return;
    dialog.close();this.closePanel();this.localReview.set(true);this.panel.nativeElement.showModal();
    void this.task('Reading artwork…',()=>this.reviewFile(file));
  }
  keepPicture(file:File,shelf:DeviceArt,store?:ProjectFiles){
    const owner=this.feedbackOwner();
    void this.task('Keeping picture…',async()=>{
      if(store)await store.import(file);
      else{
        const lib=await import('./piece-library');
        await lib.keepOnDevice(owner,await lib.readPiece(file));
        if(owner!==this.feedbackOwner())return;
        await shelf.refresh();
        this.keptPicture.set(true);
      }
      this.uploadResult.set(store?'Picture added to project assets. Choose Swap artwork in a game to use it.':'Picture added. Find it under On this device in your Asset library.');
    });
  }
  importStudio(body?:Body){
    const item=this.pendingFile()?.item,project=this.project();
    if(!item||item.kind==='model')return;
    const kind=item.kind;
    void this.task('Adding to Studio…',async()=>{
      const input={...item,project};
      if(body)input.meta={...item.meta,body,joints:skeleton(body)};
      const saved=await this.library.save(input);
      if(this.project()!==project)return;
      this.panel.nativeElement.close();
      this.openTool(kind,'',saved.id);
    });
  }
  downloadMedia(item:Awaited<ReturnType<typeof unpackStudio>>){
    if(item.blob&&item.filename)this.downloadFile(new File([item.blob],item.filename,{type:item.blob.type}));
  }
  downloadFile(file:File){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(file);
    link.download=file.name.replace(/[\\/:\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'_');
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return link.download;
  }
  private showCloud(){
    this.closePanel();
    this.driveView.set(false);this.deleting.set('');this.panel.nativeElement.showModal();
  }
  openCloud(){
    this.showCloud();
    void this.task('Refreshing…',()=>this.refreshRemote());
  }
  async createRemote(){
    const group=this.group();
    if(!group||group.remote)return;
    const p=await this.pilot.create(group.name);
    this.tree.bind(group,p.id);
    return p;
  }
  saveLocalCopy(){
    const model=this.selected();
    if(!this.portable()||model?.kind!=='model'||model.creation)return;
    const link=document.createElement('a');
    link.href=this.source();
    if(link.protocol!=='blob:')return;
    link.download=this.fileName(model.path).replace(/[\\:\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'_');
    link.click();
  }
  // Keep a misplaced file from navigating away. Studio has its own audio drop area.
  @HostListener('document:dragover',['$event'])
  @HostListener('document:drop',['$event'])
  fileDrag(event:DragEvent){
    const data=event.dataTransfer;
    if(!data?.types.includes('Files'))return;
    if(event.defaultPrevented){this.dropTarget.set(null);return;}
    event.preventDefault();
    const panel=this.panel.nativeElement;
    const zone=event.target instanceof Element?event.target.closest('[data-cloud-drop]'):null;
    const target=zone===panel?'panel':zone&&!panel.open?'row':null;
    let allowed=this.pilot.active&&!!target&&!!this.remote()&&!this.progress();
    if(target==='panel'){
      // Browsers also dispatch backdrop drops to the modal itself.
      const box=panel.getBoundingClientRect();
      allowed=allowed&&!this.driveView()&&!this.linkedFiles()&&!this.localReview()&&!this.pendingFile()&&!this.studioPicker()
        &&event.clientX>=box.left&&event.clientX<=box.right&&event.clientY>=box.top&&event.clientY<=box.bottom;
    }
    if(event.type==='dragover'){
      data.dropEffect=allowed?'copy':'none';
      this.dropTarget.set(allowed?target:null);
      return;
    }
    this.dropTarget.set(null);
    if(!allowed)return;
    const files=Array.from(data.files);
    const directory=Array.from(data.items).some(item=>item.webkitGetAsEntry?.()?.isDirectory);
    if(target==='row')this.showCloud();
    if(directory||!files.length){
      this.uploadResult.set('');
      this.transferError.set('Drop individual asset files. Folders cannot be uploaded.');
      return;
    }
    this.uploadBatch(files);
  }
  @HostListener('document:dragend')
  @HostListener('document:dragleave',['$event'])
  leaveDrop(event?:DragEvent){
    if(!event?.relatedTarget)this.dropTarget.set(null);
  }
  pickCloud(input:HTMLInputElement){
    const files=Array.from(input.files??[]);
    input.value='';
    if(files.length)this.uploadBatch(files);
  }
  private uploadBatch(files:File[]){
    const group=this.group();
    if(!group||!this.pilot.active)return;
    void this.task('Preparing assets…',async()=>{
      this.cloudFilter.set('');
      const errors:string[]=[];
      let saved=0;
      for(const [index,file] of files.entries()){
        const label=(index+1)+' of '+files.length+' · '+file.name+' · ';
        this.progress.set(label+'Preparing…');
        if(this.group()?.id!==group.id)throw Error('Project changed. Remaining uploads stopped.');
        try{
          const source=await uploadFile(file);
          if(this.group()?.id!==group.id)throw Error('Project changed.');
          const project=this.remote()??await this.createRemote();
          if(!project)throw Error('Open a connected cloud folder first.');
          if(project.files.some(f=>f.name.toLowerCase()===source.name.toLowerCase()))
            throw Error('File name already in use. Choose a new name.');
          await this.pilot.upload(project.id,source,msg=>this.progress.set(label+msg));
          saved++;
        }catch(e){
          errors.push(file.name+' — '+(e instanceof Error?e.message:'Upload failed.'));
        }
      }
      if(errors.length)await this.refreshRemote().catch(()=>{});
      this.uploadResult.set('Uploaded '+saved+' of '+files.length+' to '+group.name+'.');
      this.transferError.set(errors.join('\n'));
    });
  }
  saveCloud(copy?:StudioItem|File){
    const selected=this.selected(),url=copy||!selected?'':this.source();
    void this.task('Preparing asset…',async()=>{
      let source=copy instanceof File?copy:copy?packStudio(copy):undefined;
      if(!source&&selected&&['model','sound'].includes(selected.kind)){
        if(selected.bytes>64*1024*1024)throw Error('Choose an asset under 64 MiB.');
        const bytes=await fetch(url,{cache:'no-store'});
        if(!bytes.ok)throw Error('Reopen the asset before saving.');
        source=new File([await bytes.blob()],this.fileName(selected.path));
      }
      if(!source)throw Error('Choose an asset first.');
      source=await uploadFile(source);
      const project=this.remote()??await this.createRemote();
      if(!project)throw Error('Select a project first.');
      try{
        await this.pilot.upload(project.id,source,msg=>this.progress.set(msg));
        this.closePanel();this.driveView.set(false);
      }
      catch(e){await this.refreshRemote().catch(()=>{});throw e;}
    });
  }
  deleting=signal('');
  deleteCloud(file:RemoteFile){
    const project=this.remote();
    if(!project)return;
    if(this.deleting()!==file.id){this.deleting.set(file.id);return;}
    this.deleting.set('');
    void this.task('Removing…',()=>this.pilot.remove(project.id,file.id));
  }
  copyLegacy(files=this.remote()?.files??[]){
    const source=this.remote(),target=this.files();
    if(!source||!target)return;
    void this.task('Copying assets…',async()=>{
      let added=0;
      for(const file of files){
        if(this.files()!==target)throw Error('Project changed. Open the previous folder to resume.');
        const id=await identifier('pilot:'+source.id+':'+file.id);
        if(!file.done||target.rows().has(id))continue;
        const copy=await this.pilot.read(source.id,file,msg=>this.progress.set(file.name+' · '+msg));
        await target.save(fromFile(copy,id),copy);
        added++;
      }
      this.uploadResult.set(added+' added to project assets. Originals remain in this folder.');
    });
  }
  openRemote(file:RemoteFile){
    const project=this.remote(),group=this.group();
    if(!project||!group)return;
    void this.task('Opening…',async()=>{
      const model=await this.pilot.read(project.id,file,msg=>this.progress.set(msg));
      if(category(file.name)==='model')await this.previewRemote('cloud-'+group.id,model);
      else await this.reviewFile(model,true);
    });
  }
  async previewRemote(folder:string,model:File){
    const asset=await this.folder(folder).import(model);
    this.panel.nativeElement.close();
    this.switchProject(folder,true,asset);
  }
  driveFolder=signal('');
  driveAll=signal(false);
  driveQuery=signal('');
  driveFilter=signal('');
  driveScan=0;
  scanning=signal(false);
  driveFile=signal<{file:File;url:string;item?:Awaited<ReturnType<typeof unpackStudio>>}|null>(null);
  driveDestination=signal('');
  driveTargets=computed(()=>this.groups().filter(g=>!['browser','workshop','creations'].includes(g.id)&&
    (this.cloudGroup(g.id)?this.syncAvailable():!this.desktop.browser&&!g.remote)));
  driveKind(name:string){return /\.blend$/i.test(name)?'source':/\.(jpe?g|webp|png)$/i.test(name)?'image':category(name);}
  driveResults=computed(()=>{
    const q=this.driveQuery().trim().toLowerCase(),kind=this.driveFilter();
    return this.remoteRows().filter(r=>(r.mimeType==='application/vnd.google-apps.folder'||!kind||this.driveKind(r.name)===kind)&&
      ((r.folder||'')+r.name).toLowerCase().includes(q));
  });
  clearDriveFile(){
    const preview=this.driveFile();if(preview)URL.revokeObjectURL(preview.url);
    this.driveFile.set(null);
  }
  async scanDrive(){
    const scan=++this.driveScan,active=()=>scan===this.driveScan&&this.panel.nativeElement.open;
    await this.task('Scanning Google Drive…',async()=>{
      this.scanning.set(true);
      try{
        const files=await this.pilot.driveTree(this.drivePath().at(-1)!.id,active,(n,f)=>{
          if(active())this.progress.set(n+' assets in '+f+' folders');
        });
        if(active()){
          this.driveAll.set(true);this.remoteRows.set(files);this.driveStale.set(false);
          this.uploadResult.set(files.length+' supported assets including subfolders.');
        }
      }finally{this.scanning.set(false);}
    });
  }
  importDrive(){
    const file=this.driveFile()?.file,id=this.driveDestination(),target=this.driveTargets().find(g=>g.id===id);
    if(!file||!target)return;
    const key=this.sharedKey(id),active=this.files(),cloud=this.cloudGroup(id);
    const owner=account()?.memberId||this.desktop.member()?.id;
    if(!owner)return;
    void this.task('Importing a private copy…',async()=>{
      const store=active?.key===key?active:new ProjectFiles(owner,key,cloud);
      try{
        if(store!==active)await store.open();
        await store.import(file);
        if(cloud)await store.flush();
        this.uploadResult.set('Added '+file.name+' to '+target.name+'.');
      }finally{if(store!==active)store.close();}
    });
  }
  openDriveModel(){
    const preview=this.driveFile();
    if(!preview)return;
    const id=this.driveFolder()||this.linkGoogle();
    if(id)void this.task('Opening model…',()=>this.previewRemote(id,preview.file));
  }
  openDriveTool(){
    const preview=this.driveFile();
    if(!preview?.item)return;
    this.pendingFile.set({...preview,item:preview.item,url:'',cloud:false});
    this.importStudio();
  }
  openGoogle(id='root',name='My Drive',linked=''){
    this.closePanel();this.driveStale.set(false);this.driveView.set(true);this.transferError.set('');this.driveFolder.set(linked);
    this.driveQuery.set('');this.driveFilter.set('');this.driveAll.set(false);
    this.driveDestination.set(this.driveTargets().find(g=>g.id===this.group()?.id)?.id||this.driveTargets()[0]?.id||'');
    this.drivePath.set([{id,name}]);this.remoteRows.set([]);
    this.panel.nativeElement.showModal();
    if(this.pilot.driveReady())this.showGoogle();
  }
  showGoogle(path=this.drivePath()){
    void this.task('Opening Google Drive…',async()=>{
      if(!this.pilot.driveReady()){
        this.progress.set('Complete the Google permission screen in your browser…');
        await this.pilot.connect();this.progress.set('Reading folder…');
      }
      const rows=await this.pilot.driveList(path.at(-1)!.id);
      this.clearDriveFile();this.driveAll.set(false);this.driveQuery.set('');
      this.driveStale.set(false);this.lastDriveRead=Date.now();this.drivePath.set(path);this.remoteRows.set(rows);
    });
  }
  chooseGoogle(row:ReturnType<typeof this.remoteRows>[number]){
    if(row.mimeType==='application/vnd.google-apps.folder'){
      this.driveFolder.set('');
      this.showGoogle([...this.drivePath(),{id:row.id,name:row.name}]);return;
    }
    void this.task('Opening from Google Drive…',async()=>{
      const file=await this.pilot.driveRead(row);
      const prepared=await prepare(file);
      const kind=this.driveKind(prepared.name);
      const item=kind==='model'||kind==='source'?undefined:await unpackStudio(prepared);
      this.clearDriveFile();
      this.driveFile.set({file,item,url:URL.createObjectURL(item?.blob??prepared)});
    });
  }
  linkGoogle(){
    const group=this.group(),row=this.drivePath().at(-1);
    if(!group||!row)return;
    const id=group.drives?.find(d=>d.google===row.id)?.id??'drive-'+crypto.randomUUID();
    if(!group.drives?.some(d=>d.id===id))this.tree.providers(group,[...group.drives??[],{id,name:row.name,provider:'Google Drive',google:row.id}]);
    this.driveFolder.set(id);
    return id;
  }
  connectProject(){void this.task('Creating folder…',async()=>{await this.createRemote();});}
  refreshCloud(){this.deleting.set('');void this.task('Refreshing…',()=>this.refreshRemote());}
  cancelConnect(){this.pilot.cancel();this.panel.nativeElement.close();}
  disconnectDrive(){this.clearDriveFile();this.remoteRows.set([]);void this.pilot.disconnect();}
  groups=computed(()=>{
    const groups=this.tree.list(this.projects().filter(m=>m.id!=='creations'),this.desktop.browser).map(g=>({...g}));
    const rows=this.briefs();
    for(const row of rows){
      const existing=groups.find(g=>this.sharedKey(g.id)===row.key);
      if(existing)existing.name=row.name;
      else if(row.key!=='workshop')groups.push({name:row.name,id:row.key,folders:[]});
    }
    return groups;
  });
  group=computed(()=>this.groups().find(g=>g.folders.includes(this.project())||'cloud-'+g.id===this.project()||
    g.drives?.some(d=>d.id===this.project())));
  linkedFolders=computed(()=>this.projects().filter(p=>!['creations','workshop'].includes(p.id)));
  mounts=computed(()=>this.projects().filter(m=>this.group()?.folders.includes(m.id)));
  portable=computed(()=>this.desktop.browser||this.project().startsWith('cloud-')||this.project().startsWith('drive-'));
  cloudOpen=signal(this.desktop.browser);
  localOpen=signal(!this.desktop.browser);
  private folders=new Map<string,BrowserLibrary>();
  importError=signal('');
  provider=signal('Google Drive');
  reconnect=signal('');
  creating=signal(false);
  async newProject(name:string,dialog:HTMLDialogElement){
    if(this.creating()||this.bench?.full()&&!this.newLocal())return;
    name=name.trim();
    if(!name||this.groups().some(g=>g.name.toLowerCase()===name.toLowerCase())){
      this.importError.set('Use a unique project name.');return;
    }
    try{
      this.creating.set(true);
      const row=await this.bench!.blank(name,undefined,!this.bench!.connected()||this.newLocal());
      const id=row.key;
      dialog.close();this.importError.set('');
      this.chooseGroup(id);
      if(this.frame.page()!=='Project'){
        const owner=this.feedbackOwner();
        afterNextRender(()=>{
          if(this.feedbackOwner()===owner&&this.projectKey()===id&&!document.querySelector('dialog:modal'))
            this.bench?.show('Project settings');
        },{injector:this.injector});
      }
    }catch(e){this.importError.set(e instanceof Error?e.message:'Project could not be saved.');}
    finally{this.creating.set(false);}
  }
  chooseGroup(id:string){
    const group=this.groups().find(g=>g.id===id);
    if(!group)return;
    this.recordVisit('project',id);
    const mount=this.mountsFor(group.folders);
    if(this.desktop.browser){
      const root=this.gameRoots().has('cloud-'+id);
      if(root)this.rememberRoot(this.sharedKey(id));
      else if(this.lastRoot()!==this.sharedKey(id))this.rememberRoot(null);
    }
    this.localOpen.set(!this.desktop.browser);this.cloudOpen.set(this.desktop.browser||!mount);
    const wasAssets=this.frame.page()==='Assets';
    if(wasAssets||this.frame.page()==='Usage')this.frame.leave();
    this.rememberStartupGame(this.savedProjects().find(p=>p.id===id&&p.cloud&&p.game)?.key);
    this.switchProject(mount??'cloud-'+id);
    const page=this.frame.page();
    afterNextRender(()=>{
      if(page!==this.frame.page())return;
      if(wasAssets)this.projectPanel?.show();
      if(page==='Concepts')this.bench?.startReference();
      if(page==='Feedback')this.feedbackPanel?.open();
      if(page==='Project')this.bench?.show('Project settings');
    },{injector:this.injector});
    const row=this.foundation();
    if(row&&!mount)return this.loadFoundation(row);
    return;
  }
  private mountsFor(ids:string[]){return ids.find(id=>this.projects().some(m=>m.id===id));}
  folder(id:string){
    let folder=this.folders.get(id);
    if(!folder){folder=new BrowserLibrary();this.folders.set(id,folder);}
    return folder;
  }
  openProvider(id:string,picker:HTMLInputElement){
    if(this.linked(id)){
      const folder=this.folder(id);
      if(folder.files.some(f=>category(f.name)!=='model')){
        this.closePanel();this.driveView.set(false);this.transferError.set('');
        this.linkedFiles.set({id,files:folder.files});this.panel.nativeElement.showModal();
      }else this.switchProject(id);
    }
    else{this.reconnect.set(id);picker.click();}
  }
  linked(id:string){return !!this.folders.get(id)?.name;}
  async linkFolder(input:HTMLInputElement){
    const files=Array.from(input.files??[]);input.value='';
    const group=this.group(),prior=group?.drives?.find(d=>d.id===this.reconnect());
    if(!group||!files.length)return;
    this.importError.set('');
    const id=prior?.id??'drive-'+crypto.randomUUID();
    const folder=new BrowserLibrary();
    try{
      const first=await folder.link(files);
      if(this.group()?.id!==group.id)return;
      if(prior&&folder.name!==prior.name)throw Error('Choose the original folder or add a new one.');
      if(!prior){
        const entry={id,name:folder.name,provider:this.provider()};
        this.tree.providers(group,[...group.drives??[],entry]);
      }
      this.folders.get(id)?.dispose();this.folders.set(id,folder);
      if(folder.files.some(f=>category(f.name)!=='model'))this.openProvider(id,input);
      else this.switchProject(id,true,first);
    }catch(e){this.importError.set(e instanceof Error?e.message:'Could not link this folder.');}
  }
  removeFolder(id:string){
    const group=this.group();
    if(!group)return;
    try{this.tree.providers(group,(group.drives??[]).filter(d=>d.id!==id));}
    catch{this.importError.set('Cannot update folder links. Check device storage.');return;}
    if(this.project()===id)this.chooseGroup(group.id);
    this.folders.get(id)?.dispose();this.folders.delete(id);
  }
  chooseLinked(id:string,file:File){
    void this.task('Reading asset…',async()=>{
      if(category(file.name)!=='model')return this.reviewFile(file);
      const asset=this.folder(id).assets().find(a=>a.path===file.webkitRelativePath);
      if(asset){this.panel.nativeElement.close();this.switchProject(id,true,asset);}
    });
  }
  private homePicker=viewChild<ElementRef<HTMLInputElement>>('homePicker');
  pickHomeAsset(){this.homePicker()?.nativeElement.click();}
  async importAsset(input:HTMLInputElement){
    const file=input.files?.[0];input.value='';
    const group=this.group();
    if(!file||!group)return;
    this.importError.set('');
    if(category(file.name)!=='model'){
      this.closePanel();this.driveView.set(false);this.localReview.set(true);this.panel.nativeElement.showModal();
      void this.task('Reading asset…',()=>this.reviewFile(file));return;
    }
    const id='cloud-'+group.id;
    try{
      const asset=await this.folder(id).import(file);
      if(this.group()?.id===group.id)this.switchProject(id,true,asset);
    }catch(e){this.importError.set(e instanceof Error?e.message:'Could not read this GLB.');}
  }
  private showBrowserModel(chosen?:Asset){
    const id=this.project(),folder=this.folder(id);
    if(id==='cloud-browser'&&this.desktop.browser)folder.sample();
    const local=this.activeGame()?.id===id?this.activeGame():undefined;
    const assets=folder.assets();
    const doc={game:local?.game,catalog:local?.catalog,id,name:this.group()?.name??'Project',revision:String(assets.length),total:assets.length,
      updated:new Date().toISOString(),version:'',renderer:'On device',failed:false,assets};
    this.doc.set(doc);this.loadMap();
    const asset=chosen??this.preferred();
    if(this.frame.page()&&!chosen){if(asset&&!this.separate())this.select(asset);return;}
    if(asset)this.inspect(asset);
    else this.openSpace('Models');
  }
  saveImage(){
    const viewer=this.viewer();
    if(!viewer)return;
    const link=document.createElement('a');
    link.href=viewer.capture();link.download='Prop-Dragon.png';link.click();
  }
  destinations:{name:Space;icon:string;label:string}[]=[
    {name:'Models',icon:'boxes',label:'Models'},
    {name:'Studio',icon:'sliders-horizontal',label:'Studio'},
    {name:'Community',icon:'users-round',label:'Community'},
    {name:'Project checks',icon:'scan-search',label:'Checks'},
  ];
  async connect(action:'recover'|'add',newProject=false){
    const group=this.group(),mounted=this.projects().map(m=>m.id);
    const result=await this.desktop.run(action);
    if(!result)return;
    if(action==='add'&&typeof result==='string'&&group){
      if(!newProject&&mounted.includes(result)&&!group.folders.includes(result)){
        this.importError.set('That folder already belongs to another project.');return;
      }
      try{
        if(!newProject&&!['workshop','creations'].includes(group.id))this.tree.attach(this.groups().find(g=>g.id===group.id)??group,result);
        else if(!mounted.includes(result)){
          const row=await this.bench!.blank('Godot project',this.sharedKey(result),!this.bench!.connected()||this.newLocal());
          this.tree.attach({id:row.key,name:row.name,folders:[]},result);
        }
        this.localOpen.set(true);
        this.openSpace('Models');this.switchProject(result);
      }
      catch{this.importError.set('Could not attach this folder. Check the project menu.');}
    }
    await this.sync();
  }
  library=inject(StudioLibrary);
  modelSync=inject(CreationSync);
  space=signal<Space>('Models');
  studio=computed(()=>this.space()==='Studio');
  tools=[{kind:'animation',label:'Animation',icon:'clapperboard'},{kind:'rig',label:'Rigging',icon:'waypoints'},{kind:'sound',label:'Sound',icon:'audio-lines'}] as const;
  tool=signal<Tool>('animation');
  studioModel=signal('');
  studioStart=signal('');
  contribution=signal('');
  pendingTake=signal<StudioItem|null>(null);
  related=computed(()=>this.library.items().filter(i=>i.modelId===this.key()));
  rigs=computed(()=>this.related().filter(i=>i.kind==='rig'));
  animations=computed(()=>this.related().filter(i=>i.kind==='animation'));
  layouts=[
    {id:'preview',label:'Model only',icon:'box'},
    {id:'split',label:'Split view',icon:'rows-2'},
    {id:'chat',label:'Chat only',icon:'copper-chat'}
  ] as const;
  layout=signal<Layout>('preview');
  drawerMounted=signal(false);
  projectChat=signal(false);
  inProject=computed(()=>this.projectChat()||!this.selected());
  projectVisible=computed(()=>this.inProject()&&this.layout()!=='preview');
  details=signal(localStorage.getItem('details-hidden')!=='yes');
  focusModelTools(){
    if(!this.details())this.toggleDetails();
    afterNextRender(()=>{
      const panel=this.inspector.nativeElement;
      panel.scrollTop=0;
      const target=panel.querySelector<HTMLElement>('.category-picker select')
        ??panel.querySelector<HTMLElement>('.model-tabs .on');
      target?.focus();
    },{injector:this.injector});
  }
  toggleDetails(){
    this.details.update(v=>!v);
    localStorage.setItem('details-hidden',this.details()?'no':'yes');
  }
  changeLayout(mode:Layout){
    if(mode!=='preview'&&this.flight())this.fly(false);
    if(mode==='chat'){
      this.player?.nativeElement.pause();
      if(this.playing())this.playback(this.clip(),false);
    }
    this.layout.set(mode);
    if(mode!=='preview')this.drawerMounted.set(true);
    if(mode!=='preview')requestAnimationFrame(()=>{
      this.activeComposer()?.focusComposer();
    });
  }
  openTool(kind:Tool,model='',start=''){
    this.tool.set(kind);this.studioStart.set(start);this.studioModel.set(model);
    this.openSpace('Studio');
  }
  navigate(name:Space){
    this.landing.set('work');
    this.checksLink.set('');
    this.feedbackLink.set('');
    this.frame.leave();
    if(name===this.space())return;
    this.studioModel.set('');this.studioStart.set('');this.contribution.set('');
    this.openSpace(name);
  }
  changeChat(value:Topic|'Review'|'project'){
    if(value==='project')this.openProjectChat();
    else this.changeTopic(value);
  }
  openContribution(){
    this.contribution.set(this.key());this.openSpace('Community');
  }
  browse(event:BrowseItem){
    if(event.kind==='model'){
      this.switchProject('workshop');
      localStorage.setItem('selection:workshop','rig');
      this.openSpace('Models',this.models().find(a=>a.id==='rig'));
    }else this.openTool(event.kind,event.modelId??'',event.id);
  }
  applyToModel({model,item}:{model:Asset;item:StudioItem}){
    if(item.project!==this.project())return;
    this.inspect(model);this.details.set(true);
    if(item.kind==='animation'){
      this.mode.set('Animation');this.pendingTake.set(item);
    }else this.mode.set('Rigging');
  }
  @ViewChild(Perform) set capture(value:Perform|undefined){
    const item=this.pendingTake();
    if(value&&item)requestAnimationFrame(()=>{
      if(item===this.pendingTake()&&this.mode()==='Animation'&&this.art()&&this.viewer()===value.viewer()){
        this.pendingTake.set(null);value.openSaved(item);
      }
    });
  }
  performancePage=computed(()=>this.space()==='Project checks');
  separate=computed(()=>this.space()!=='Models');
  art=computed(()=>!this.separate()&&this.selected()?.kind==='model');
  advanced=signal(localStorage.getItem('pd-model-advanced')==='yes');
  toggleAdvanced(){
    this.advanced.update(value=>!value);
    try{localStorage.setItem('pd-model-advanced',this.advanced()?'yes':'no');}catch{/* Session only. */}
  }
  mode=signal('Modeling');
  modes=['Modeling','Textures','Rigging','Animation','Sounds'];
  subjects=['Discuss','Optimize','Add animation','Add rigging','Add sound','Review'] as const;
  subject=signal<Topic|'Review'>('Discuss');
  guideTopic=computed<Topic>(()=>{const s=this.subject();return s==='Review'?'Discuss':s;});
  @ViewChild(Guide) guide?:Guide;
  runId=signal('');
  inbox=signal<Notice[]>([]);
  alerts=signal(false);
  private pendingNotice?:Notice;
  private reading=false;
  seen=signal(new Set<string>((localStorage.getItem('copper-seen')||'').split(',')));
  unread=computed(()=>this.inbox().filter(n=>!this.seen().has(n.key)&&!n.working));
  projectNames=computed(()=>new Map(this.projects().map(p=>[p.id,p.name])));
  async poll(){
    if(this.desktop.browser||this.reading)return;
    this.reading=true;
    try{
      const items=await this.read<Notice[]>('copper/library/activity/inbox');
      // While someone is choosing a conversation, append incoming rows
      // instead of replacing the destination under the pointer.
      if(this.alerts()){
        const order=new Map(this.inbox().map((n,i)=>[n.id,i]));
        items.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
      }
      this.inbox.set(items);
    }
    catch{/* Keep the previous activity list when the host is offline. */}
    finally{this.reading=false;}
  }
  mark(items:Notice[]){
    const keys=new Set([...this.seen(),...items.map(i=>i.key)].slice(-400));
    this.seen.set(keys);localStorage.setItem('copper-seen',[...keys].join(','));
  }
  follow(n:Notice){
    this.alerts.set(false);
    if(n.project!==this.project()){
      this.switchProject(n.project);this.pendingNotice=n;return;
    }
    this.mark([n]);
    if(n.thread){this.openSpace('Models');this.openProjectChat();return;}
    const a=this.assets().find(a=>a.id===n.asset);
    if(n.monitor){
      if(a&&!this.stale())this.inspect(a);
      else this.openSpace('Project checks');
      return;
    }
    if(!a){this.alerts.set(true);return;}
    this.inspect(a);
    if(n.review)this.edit('',n.id);
    else if(n.topic)this.ask(n.topic);
  }
  visit(event:{model:Asset;run?:string}){
    this.inspect(event.model);
    if(event.run)this.edit('',event.run);
  }
  changeTopic(choice:Topic|'Review'){
    if(choice==='Review'&&this.art())this.edit();
    else if(choice!=='Review')this.ask(choice);
  }
  evidence=signal('');
  @HostListener('document:click',['$event'])
  closeMenu(e:MouseEvent){
    if(!(e.target as Element)?.closest?.('.notifications'))this.alerts.set(false);
  }
  brief=signal('');
  flight=signal(false);
  collapsed=signal(localStorage.getItem('library-hidden')==='yes');
  tagSet=signal<string[]>([]);
  tags=signal<Tags|null>(null);
  mapped=signal<Record<string,boolean>>({});
  perf=signal('');
  textures=computed(()=>this.mode()==='Textures'?this.viewer()?.textures()??[]:[]);
  private tagGeneration=0;
  private tagTimer?:ReturnType<typeof setTimeout>;
  private loadMap(){
    // The previous Environments view stored both additions and exclusions.
    try{
      const data=JSON.parse(localStorage.getItem('map-list:'+this.project())||'{}');
      this.mapped.set(Object.fromEntries(Object.entries(data).filter((pair):pair is [string,boolean]=>typeof pair[1]==='boolean')));
    }catch{this.mapped.set({});}
  }
  collapse(){this.collapsed.update(v=>!v);localStorage.setItem('library-hidden',this.collapsed()?'yes':'no');}
  fly(enable:boolean){this.viewer()?.flight(enable);this.flight.set(enable);this.camera.set('perspective');}
  async measure(){
    const v=this.viewer();if(!v)return;
    this.perf.set('Measuring…');
    const fps=await v.benchmark();
    if(this.viewer()===v)this.perf.set(fps+' fps · browser preview');
  }
  async refreshTags(start=true,force=false){
    if(this.portable())return;
    const gen=++this.tagGeneration;
    clearTimeout(this.tagTimer);
    const path='copper/library/'+this.project();
    try{
      const t=await this.read<Tags>(path+'/tags');
      if(gen!==this.tagGeneration||t.revision!==this.doc()?.revision)return;
      this.tags.set(t);
      if(start&&t.enabled&&!t.running&&(!t.error||force)&&t.count<this.assets().length){
        const r=await fetch('/api/'+path+'/sync',{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},body:'{}'});
        if(!r.ok)throw Error();
      }else if(!t.running)return;
      if(gen===this.tagGeneration)this.tagTimer=setTimeout(()=>void this.refreshTags(false),2500);
    }catch{if(gen===this.tagGeneration)this.tags.set({byId:this.tags()?.byId??{},count:0,running:false,enabled:false,revision:'',error:'Tags unavailable'});}
  }
  tag(t:string){this.tagSet.update(set=>set.includes(t)?set.filter(v=>v!==t):[...set,t]);this.list.nativeElement.scrollTop=0;}
  ask(topic:Topic,evidence=''){
    this.evidence.set(evidence);this.projectChat.set(false);
    this.subject.set(topic);this.runId.set('');
    this.changeLayout(this.layout()==='chat'?'chat':'split');
  }
  edit(brief='',run=''){
    this.projectChat.set(false);this.subject.set('Review');
    this.runId.set(run);this.brief.set(brief);this.changeLayout('chat');
  }
  private injector=inject(Injector);
  inspect(a:Asset,chat=''){
    const project=this.project();
    this.collapsed.set(false);
    this.projectChat.set(false);
    this.openSpace('Models',a);
    if(this.layout()==='chat')this.changeLayout('split');
    if(chat)this.ask(a.kind==='model'?'Optimize':'Discuss',chat);
    // The catalog rows are recreated after leaving Checks. Keep a newer
    // selection or project change from scrolling to an unrelated row.
    afterNextRender(()=>{
      if(this.separate()||this.project()!==project||this.key()!==a.id)return;
      // Center within the catalog without moving the whole page on narrow screens.
      const list=this.list.nativeElement,row=list.querySelector('.asset.chosen');
      if(row){
        const item=row.getBoundingClientRect();
        list.scrollTop+=item.top-list.getBoundingClientRect().top+(item.height-list.clientHeight)/2;
      }
    },{injector:this.injector});
  }
  @ViewChild(Thread) thread?:Thread;
  @ViewChild(BrowserCopper) portableChat?:BrowserCopper;
  @ViewChild(CopperStudio) reviewChat?:CopperStudio;
  composer=computed(()=>composerFor(this.portable(),this.trying(),this.inProject()));
  private activeComposer(){
    return this.composer()==='browser'?this.portableChat:this.composer()==='guide'?this.guide:this.thread;
  }
  prepareQuestion(q:Question){
    if(this.project()!==q.project||q.asset&&q.asset!==this.selected()?.id)return q.done('The selection changed. Open Copper again.');
    // A review or portable composer is destroyed when its conversation changes.
    const changing=q.asset?this.inProject()||this.subject()!=='Discuss'||!!this.evidence():!this.inProject();
    if(this.reviewChat?.text().trim()||changing&&this.portableChat?.question().trim()){
      return q.done('Finish or clear the current chat draft before switching conversations.');
    }
    this.navigate('Models');
    if(q.asset)this.ask('Discuss');else this.openProjectChat();
    afterNextRender(()=>{
      if(this.project()!==q.project||q.asset&&q.asset!==this.selected()?.id)return q.done('The selection changed. Open Copper again.');
      const chat=this.activeComposer();
      if(!chat)return q.done('Wait for this project to finish opening, then try again.');
      const draft=chat instanceof BrowserCopper?chat.question:chat.text;
      if(draft().trim()&&q.text)return q.done('You have an unsent message here. Open chat to finish it first.');
      if(q.text)draft.set(q.text);
      q.done();
      chat.focusComposer();
    },{injector:this.injector});
  }
  openProjectChat(){
    this.projectChat.set(true);
    this.changeLayout(this.layout()==='chat'||!this.selected()?'chat':'split');
  }
  openSpace(name:Space,chosen?:Asset){
    if(name!=='Models')this.landing.set('work');
    this.frame.leave();
    if(this.space()===name&&!chosen)return;
    this.preview.transport.clear();this.brief.set('');
    this.space.set(name);this.full.set(false);
    this.inspector.nativeElement.scrollTop=0;
    if(this.separate()){this.unload();this.layout.set('preview');return;}
    if(chosen){
      this.query.set('');this.chooseFilter('');this.reviewOnly.set(false);
      const row=this.assets().find(a=>a.id===chosen.id)??chosen;
      if(this.activeCategory()&&this.activeCategory()!==assetCategory(row))this.categoryFilter('');
    }
    const asset=chosen??this.preferred();
    if(!asset){this.unload();this.key.set('');return;}
    this.select(asset);
  }
  private selectionKey(){return (this.activeCategory()==='Maps'?'environment:':'selection:')+this.project();}
  preferred(){
    const items=this.assets().filter(a=>a.kind==='model'||a.kind==='sound');
    const inCategory=this.activeCategory()?items.filter(a=>assetCategory(a)===this.activeCategory()):[];
    const options=inCategory.length?inCategory:items;
    const last=localStorage.getItem(this.selectionKey());
    return options.find(a=>a.id===this.key())??options.find(a=>a.id===last)??options[0];
  }
  projects=signal<Project[]>([]);
  private restoreLocal?:string;
  private initialProject(){
    if(this.desktop.browser)return 'cloud-browser';
    if(this.startOnHome||!this.preferences.restore())return 'workshop';
    const id=localStorage.getItem('project')||'workshop';
    if(id==='creations')return 'workshop';
    if(!id.startsWith('cloud-'))return id;
    this.restoreLocal=id.slice(6);
    return 'workshop';
  }
  project=signal(this.initialProject());
  doc=signal<Snapshot|null>(null);
  report=signal<Report>({});
  key=signal('');
  filter=signal('');
  query=signal('');
  full=signal(false);
  stale=signal(false);
  offline=signal(false);
  copied=signal(false);
  pathMessage=signal('');
  private copiedTimer?:number;
  loading=signal(false);
  modelError=signal(false);
  wire=signal(false);
  grid=signal(true);
  still=signal(false);
  viewer=signal<Viewer|null>(null);
  info=computed(()=>this.viewer()?.stats);
  renderView=signal('preview');
  camera=signal('perspective');
  elapsed=signal(0);
  speed=signal(1);
  posed=signal(false);
  duration=computed(()=>this.info()?.clipDurations[this.clip()]??0);
  playing=signal(false);
  clip=signal(0);
  waveform=signal<number[]>([]);
  icons={model:'box',sound:'audio-lines',scene:'clapperboard',procedural:'file-code'};
  labels={model:'Model',sound:'Sound',scene:'Scene',procedural:'Script'};
  filters=[{key:'',name:'All'},{key:'model',name:'Models'},{key:'sound',name:'Sounds'}];
  assetCategory=assetCategory;
  categoryName=categoryName;
  modelCategories=computed(()=>{
    const names=new Set(modelCategories);
    for(const a of this.collection())if(a.kind==='model'){
      names.add(assetCategory(a));
      if(a.categoryHint)names.add(a.categoryHint);
    }
    names.delete('Maps');
    return ['Maps',...[...names].sort((a,b)=>a.localeCompare(b))];
  });
  private gameGenre=computed(()=>this.projectBrief()?.genre||'');
  private scan=computed(()=>{
    const assets=this.doc()?.assets??[];
    const groups=scanGroups(assets,[this.gameGenre(),...this.game()?.actions??[]].join(' '));
    // Give Copper anonymous role hints derived from the scan. Never send
    // project paths, script names as callers, personal overrides or notes.
    const hints=new Map<string,string>();
    for(const a of assets)if(a.kind==='model'){
      const family=suggestedCategory(a);
      const group=family==='Props'?groups.get(a.id):family;
      if(group)hints.set(a.id,group);
    }
    return {groups,hints};
  });
  private organizedAsset(a:Asset){
    return classify(a,this.categoryOverrides().get(a.id),this.organizer.category(a),this.scan().groups.get(a.id),this.mapped()[a.id]);
  }
  resourcePath(a:Asset){
    if(this.trying()||this.demo()||(this.portable()&&!a.id.startsWith('file:')))return '';
    return relativeResource(a);
  }
  assetFolders=computed(()=>distinguishingFolders(this.collection().filter(a=>!!this.resourcePath(a))));
  catalogAssets=computed(()=>new Map(this.assets().map(a=>[a.id,a])));
  openCatalogAsset(id:string){
    const asset=this.catalogAssets().get(id);
    if(asset){this.inspect(asset);this.details.set(true);}
  }
  catalogCategories=computed(()=>new Map(this.assets().filter(a=>a.kind==='model').map(a=>[a.id,assetCategory(a)])));
  private categoryScope=computed(()=>categoryKey(this.feedbackOwner(),this.project()));
  private categories=linkedSignal(()=>readCategories(this.categoryScope()));
  categorySaveFailed=linkedSignal(()=>{this.categoryScope();return false;});
  categoryOverrides=computed(()=>{
    const {overrides,proofs}=this.categories();
    if(!proofs?.size)return overrides;
    const assets=new Map(this.doc()?.assets.map(a=>[a.id,a.fileHash]));
    return new Map([...overrides].filter(([id])=>!proofs.has(id)||assets.get(id)===proofs.get(id)?.hash));
  });
  activeCategory=computed(()=>this.categories().active);
  hasMaps=computed(()=>this.collection().some(a=>assetCategory(a)==='Maps'));
  browseModels(){
    this.query.set('');this.reviewOnly.set(false);this.chooseFilter('model');
    this.chooseCategory('');this.details.set(true);this.mode.set('Modeling');
  }
  newCategory=signal('');
  private categoryTarget='';
  editCategory(a:Asset,select:HTMLSelectElement,dialog:HTMLDialogElement){
    if(select.value!=='+'){this.setCategory(a,select.value);return;}
    select.value=this.categoryOverrides().get(a.id)||'';
    this.startCategory(a,dialog);
  }
  startCategory(a:Asset,dialog:HTMLDialogElement){
    this.categoryTarget=JSON.stringify([this.categoryScope(),a.id]);
    this.newCategory.set('');dialog.showModal();
  }
  addCategory(a:Asset,dialog:HTMLDialogElement){
    if(!categoryName(this.newCategory()))return;
    if(this.categoryTarget===JSON.stringify([this.categoryScope(),a.id]))this.setCategory(a,this.newCategory());
    dialog.close();
  }
  chooseCategory(active:string){
    const returning=this.activeCategory()==='Maps'&&!active;
    this.categoryFilter(active);
    // Selection follows the filter for local models. A category change must
    // never download a linked drive file or a catalog-only cloud asset.
    if(this.portable()||(!active&&!returning))return;
    const candidates=this.visible().filter(a=>!a.id.startsWith('project:'));
    const current=candidates.find(a=>a.id===this.key());
    const prior=localStorage.getItem(this.selectionKey());
    const last=candidates.find(a=>a.id===prior);
    const next=(returning?last:current)??(returning?current:last)??candidates[0];
    if(next&&next.id!==this.key())this.select(next,true);
  }
  categoryFilter(active:string,overrides=this.categories().overrides,proofs=this.categories().proofs){
    const next={active,overrides,proofs};
    this.categories.set(next);
    this.categorySaveFailed.set(!saveCategories(this.categoryScope(),next));
    this.list.nativeElement.scrollTop=0;
  }
  async setCategory(a:Asset,value:string){
    if(a.kind!=='model'||value&&!categoryName(value))return;
    if(value&&a.id.startsWith('file:')){
      const checked=await this.identifyModel(a);
      if(!checked)return;
      a=checked;
    }
    const overrides=new Map(this.categories().overrides),proofs=new Map(this.categories().proofs);
    if(value&&a.fileHash)proofs.set(a.id,{hash:a.fileHash,size:a.bytes});
    else proofs.delete(a.id);
    if(value)overrides.set(a.id,categoryName(value));
    else overrides.delete(a.id);
    const next=categoryName(value)||a.categoryHint||suggestedCategory(a);
    // Follow the edited model into its new group if the list was scoped.
    this.categoryFilter(this.activeCategory()?next:'',overrides,proofs);
    if(this.query()&&!this.visible().some(row=>row.id===a.id))this.query.set('');
  }
  // A single candidate is a local preview. It never replaces the scanned
  // record, takes its ID, or goes through the project import/save path.
  private trial=signal<{project:string;original:string;version:string;asset:Asset;url:string}|undefined>(undefined);
  trying=computed(()=>!!this.trial()&&this.trial()?.project===this.project()&&this.trial()?.asset.id===this.key());
  openTrial({file,model}:MatchedPair){
    const original=this.selected();
    if(!original)return;
    const asset:Asset={id:'trial:'+model.candidate,version:model.candidate,kind:'model',
      path:file.name,name:'Candidate · '+file.name,bytes:file.size,mtime:file.lastModified,uses:[],aliases:[],geometryPending:true};
    this.clearTrial();
    this.trial.set({project:this.project(),original:original.id,version:String(original.version??original.mtime),asset,url:URL.createObjectURL(file)});
    this.select(asset,true);
  }
  clearTrial(){
    const trial=this.trial();
    if(trial){URL.revokeObjectURL(trial.url);this.trial.set(undefined);}
  }
  backToOriginal(){
    const source=this.assets().find(a=>a.id===this.trial()?.original);
    this.clearTrial();
    const next=source??this.preferred();
    if(next)this.select(next,true);
    else{this.unload();this.key.set('');}
  }
  private localAssets=computed(()=>{
    const rows=this.doc()?.assets??[],trial=this.trial();
    if(trial?.project!==this.project())return rows;
    // Show evidence for the source alongside the candidate. Never run source
    // pose controls or apply its animation tracks to a different skeleton.
    const original=rows.find(a=>a.id===trial.original&&String(a.version??a.mtime)===trial.version)?.gameLinks;
    const gameLinks=original?{rig:original.rig,animation:original.animation,sounds:original.sounds}:undefined;
    return [...rows,{...trial.asset,gameLinks}];
  });
  assets=computed(()=> this.localAssets().map((a):Asset=>{
    const shared=this.projectRow(a.id)?.entry;
    const raw=shared?.tags??[...new Set([...this.organizer.labels(a),...(this.tags()?.byId[a.id]??a.tags??[])])];
    const tags=this.demo()?raw.filter(t=>t!=='Unlinked'):raw;
    const review=shared?{...a.review,reason:shared.review==='review'||shared.review==='replace'?'Needs review':undefined}:a.review;
    return this.organizedAsset({...a,review,tags});
  }));
  findingKey=computed(()=>checksKey(this.project(),this.desktop.browser?account()?.memberId:undefined));
  findingChoices=linkedSignal(()=>savedChoices(this.findingKey()));
  measured({asset,facts}:{asset:Asset;facts?:Asset['facts']}){
    const a=this.checkAssets().find(a=>a.id===asset.id);
    if(!this.portable()||!a?.geometryPending||a.version!==asset.version||a.mtime!==asset.mtime)return;
    const tags=facts?[facts.bones?'Rigged':a.gameLinks?.rig.length?'Game rig':'',
      facts.clips.length?'Animated':a.gameLinks?.animation.length?'Game motion':'',facts.textures?'Textured':''].filter(Boolean):a.tags;
    this.folder(this.project()).recordInspection(a.id,facts,tags);
    this.doc.update(doc=>doc&&({...doc,assets:doc.assets.map(row=>row.id===a.id?{...row,tags,facts,geometryPending:false}:row)}));
  }
  checkAssets=computed(()=>this.assets().filter(a=>a.id!==this.trial()?.asset.id&&(this.project()!=='cloud-browser'||a.id!=='rig')));
  findings=computed(()=>findings(this.checkAssets(),this.findingChoices(),this.demo(),!this.portable()));
  checkOrigin=computed(()=>this.fromChecks()?this.checksView().active():'');
  modelFindings=computed(()=>{
    const id=this.key(),origin=this.checkOrigin();
    return this.findings().filter(f=>f.a.id===id&&(!f.ack||f.key===origin));
  });
  urgent=computed(()=>urgentCount(this.findings()));
  urgentLabel=computed(()=>this.urgent()+' open critical or high priority '+(this.urgent()===1?'finding':'findings'));
  collection=computed(()=>[...this.assets(),...this.catalogExtras()].filter(a=>a.kind==='model'||a.kind==='sound'));
  tagOptions=computed(()=>tagCounts(this.visible()));
  dependencies=computed(()=>this.assets().filter(a=>a.uses.includes(this.selected()?.path??'')));
  typeMatch(a:Asset,kind:string){return !kind||a.kind===kind;}
  models=computed(()=>this.assets().filter(a=>a.kind==='model'));
  taskTargets=computed(()=>projectTaskTargets(this.models(),this.key()));
  categoryCandidates=computed(()=> {
    if(this.separate())return [];
    const q=this.query().trim().toLowerCase(),kind=this.filter();
    return this.collection().filter(a=>this.typeMatch(a,kind)&&this.tagSet().every(t=>a.tags?.includes(t))
      &&(!this.reviewOnly()||!!reason(a))&&(matches(a,q)||assetCategory(a).toLowerCase().includes(q)||this.localReminders().get(a.id)?.matched));
  });
  categoryOptions=computed(()=>{
    const choices=categoryCounts(this.categoryCandidates()),active=this.activeCategory();
    if(this.filter()!=='sound'&&!choices.some(c=>c.name==='Maps'))choices.push({name:'Maps',count:0});
    if(active&&!choices.some(c=>c.name===active))choices.push({name:active,count:0});
    return choices.sort((a,b)=>Number(b.name==='Maps')-Number(a.name==='Maps'));
  });
  visible=computed(()=>{
    const active=this.activeCategory();
    return active?this.categoryCandidates().filter(a=>assetCategory(a)===active):this.categoryCandidates();
  });
  selected=computed(()=> this.assets().find(a=>a.id===this.key()));
  filteredSelection=computed(()=>this.portable()&&this.selected()?.id.startsWith('file:')&&!this.visible().some(a=>a.id===this.key()));
  revealSelection(){
    const project=this.project(),id=this.key();
    this.query.set('');this.reviewOnly.set(false);this.chooseFilter('');
    if(this.activeCategory())this.categoryFilter('');
    this.collapsed.set(false);
    afterNextRender(()=>{
      if(this.separate()||this.project()!==project||this.key()!==id)return;
      this.list.nativeElement.querySelector<HTMLElement>('.asset.chosen .row-choice')?.focus();
    },{injector:this.injector});
  }
  demo=computed(()=>this.project()==='workshop');
  resolveAsset=(id:string,version:string)=>this.trial()?.project===this.project()&&this.trial()?.asset.id===id?this.trial()!.url:
    this.portable()?this.folder(this.project()).url(id):
    '/api/projects/'+encodeURIComponent(this.project())+'/assets/'+encodeURIComponent(id)+'/file?v='+encodeURIComponent(version);
  source=computed(()=>{
    // Read the selection so replacing the same model invalidates its previous object URL.
    const asset=this.selected();
    return this.resolveAsset(this.key(),String(asset?.version??asset?.mtime));
  });
  @ViewChild('surface',{static:true}) surface!:ElementRef<HTMLElement>;
  @ViewChild('search',{static:true}) search!:ElementRef<HTMLInputElement>;
  @ViewChild('list',{static:true}) list!:ElementRef<HTMLElement>;
  private media?: AbortController;
  @ViewChild('inspector',{static:true}) inspector!:ElementRef<HTMLElement>;
  private epoch=0;
  private running=false;
  private timer = this.desktop.browser?undefined:setInterval(()=>{void this.sync();void this.poll();},4000);

  private foundationView=viewChild(FoundationPanel);
  private performanceView=viewChild(Perform);
  private checkExit(){
    const flags=new Set<ExitRisk>();
    const studio=this.soundPanel,editor=studio?.editor(),settings=this.settingsPanel;
    const performance=this.performanceView()?.exitRisk();
    if(performance)flags.add(performance);
    if(editor?.recording())flags.add('recording');
    if(editor?.hasUnsaved()||studio?.saving())flags.add('sound');
    if(this.foundationView()?.unsaved())flags.add('game');
    if(Thread.hasDraft(this.thread)||Guide.hasDraft(this.guide)||
        this.portableChat?.question().trim()||this.reviewChat?.text().trim())flags.add('message');
    if(this.feedbackView()?.optimizations()?.unsaved())flags.add('decision');
    if(settings?.unsaved()||settings?.saving())flags.add('profile');
    const assets=this.projectPanel;
    if(assets?.sheet().nativeElement.open&&assets.editing())flags.add('details');
    const files=this.files();
    if(files?.pending().length)flags.add('assets');
    const risk=this.modelSync.exitRisk();
    if(risk)flags.add(risk);
    if(!this.library.ready()||this.library.problem()||this.library.loading().size||this.library.errors().size||
        files?.problem()||assets?.activity()||editor?.busy())flags.add('unknown');
    return {flags:[...flags],review:()=>{
      if(flags.has('profile')&&settings){settings.open('Account');return;}
      if(settings?.modal.nativeElement.open)settings.modal.nativeElement.close();
      if(document.querySelector('dialog:modal'))return;
      if(flags.has('sound')&&editor){editor.open();return;}
      if(flags.has('message')){
        if(this.portableChat?.question().trim()){this.portableChat.focusComposer();return;}
        if(this.thread?.text().trim()){this.openProjectChat();this.thread.focusComposer();return;}
        if(this.reviewChat?.text().trim()){document.querySelector<HTMLTextAreaElement>('gam-copper textarea')?.focus();return;}
        if(this.guide?.text().trim()){this.guide.focusComposer();return;}
      }
      if(flags.has('assets')){assets?.show();return;}
      if(risk)document.querySelector('[aria-label="Model sync"]')?.scrollIntoView({block:'nearest'});
    }};
  }
  constructor(){
    effect(cleanup=>{
      const game=this.project(),key=this.findingKey();
      this.syncError.set('');
      if(this.portable()||!/^[a-f0-9]{16}$/.test(game)){this.checkSync.set(undefined);return;}
      const sync=new DesktopChecks(game,savedChoices(key),choices=>{
        if(this.checkSync()!==sync||this.findingKey()!==key)return;
        this.findingChoices.set(choices);
        const mirror=Object.fromEntries(Object.entries(choices).map(([id,{priority,ack}])=>[id,{priority,ack}]));
        try{localStorage.setItem(key,JSON.stringify(mirror));}catch{}
      },message=>{if(this.checkSync()===sync)this.syncError.set(message);});
      this.checkSync.set(sync);
      const refresh=()=>{if(!document.hidden)sync.refresh();};
      window.addEventListener('focus',refresh);
      document.addEventListener('visibilitychange',refresh);
      cleanup(()=>{
        window.removeEventListener('focus',refresh);
        document.removeEventListener('visibilitychange',refresh);
      });
      sync.refresh();
    });
    inject(DuplicateOpener).open=result=>this.bench!.openDuplicate(result);
    this.desktop.exitReview=()=>this.checkExit();
    // Focus the landing action once, after account loading. Never pull focus
    // back from someone already exploring the workspace.
    let landing:HTMLButtonElement|undefined;
    afterRenderEffect(()=>{
      const button=this.resumeGame()?.nativeElement;
      if(!button){landing=undefined;return;}
      if(landing===button||this.bench?.busy())return;
      landing=button;
      this.restoreGameFocus();
    });
    effect(cleanup=>{
      const home=this.gameHome(),owner=this.feedbackOwner();
      this.gamePictures.set({});this.savedPartNames.set({});
      if(!home)return;
      let active=true;
      cleanup(()=>{active=false;});
      void import('./starter-preview').then(async({savedImages})=>{
        // A welcome card never downloads files. Hide a missing custom part
        // until the user opens the project rather than showing a stock substitute.
        const pieces=home.recipe.swaps?await (await import('./piece-library')).restorePieces(owner,home.game,home.recipe,true):{};
        if(!active)return;
        this.savedPartNames.set(Object.fromEntries(Object.entries(pieces).map(([role,item])=>[role,item.name])));
        const images=await savedImages(home.recipe,pieces);
        if(active)this.gamePictures.set(images);
      }).catch(()=>{/* The saved name and palette also work without WebGL. */});
    });
    if(billingIntent)afterNextRender(()=>this.settingsPanel?.open('Usage'));
    if(ownerPanel)afterNextRender(()=>{
      if(ownerPanel==='cloud-metrics')this.metrics?.open();
      if(ownerPanel==='beta-invites')this.invitations?.open();
    });
    effect(cleanup=>{
      const scope=this.fileScope();
      const store=untracked(()=>this.startFiles(scope));
      cleanup(()=>store?.close());
    });
    // Link only persisted folder IDs from a successful owner catalog read.
    // Existing project IDs, native roots, Studio libraries and Drive links stay in place.
    effect(()=>{
      const catalog=this.pilot.catalog();
      if(!catalog||!this.syncAvailable()||!this.pilot.active)return;
      for(const group of this.groups()){
        const id=group.remote,key=this.sharedKey(group.id);
        if(!id||!catalog.projects.some(f=>f.id===id)||!this.cloudGroup(group.id)||
          this.briefs().some(p=>p.folder===id||p.key===key&&p.folder)||this.linkedFoldersInFlight.has(id))continue;
        this.linkedFoldersInFlight.add(id);
        void memberRequest({op:'projectSync',action:'linkFolder',key,id}).catch(()=>this.linkedFoldersInFlight.delete(id));
      }
    });
    this.library.onSave=item=>void this.saveStudio(item);
    if(this.desktop.browser)this.gameTimer=window.setInterval(()=>void this.refreshGame(),15000);
    effect(()=>{
      const doc=this.doc(),game=this.game(),key=browserScope()+'.'+this.project()+'.'+(game?.name||'');
      const genre=this.gameGenre(),hints=this.scan().hints,release=this.release().organization;
      const categories=[...new Set(hints.values())];
      untracked(()=>this.organizer.use(key,game,doc?.catalog??doc?.assets??[],{genre,categories,hints,release}));
    });
    this.loadMap();
    if(this.pilot.driveEnabled)this.pollClock=window.setInterval(()=>this.discoverRemote(false),3000);
    effect(()=>{
      if(this.pilot.active)untracked(()=>{
        this.lastCloudRead=Date.now();
        if(this.pilot.catalog())this.tree.discover(this.pilot.catalog()!.projects,this.desktop.browser);
        else void this.refreshRemote().catch(()=>{});
      });
    });
    if(this.desktop.browser){
      afterNextRender(()=>this.showBrowserModel());
    }else{void this.sync();void this.poll();}
    const member=computed(()=>account()?.memberId||this.desktop.member()?.id||'');
    effect(cleanup=>{
      const owner=member();
      if(!owner||updatesOnly)return;
      // Coalesce repeated hints. A subscription acknowledgement also reconciles
      // writes made while the connection was starting or asleep.
      const queue=new Set<string>();
      let clock=0;
      const drain=()=>{
        const bench=this.bench;
        if(!bench||bench.busy()){
          clock=window.setTimeout(drain,350);
          return;
        }
        if(queue.delete('assets'))this.files()?.changed();
        if(queue.delete('projects'))void bench.reloadProjects().catch(()=>{});
        if(queue.delete('creations')){
          this.modelSync.changed();
          if(bench.mode()==='My Creations'&&bench.sheet().nativeElement.open)bench.list();
        }
        if(queue.delete('gallery')){
          const gallery=bench.gallery();
          if(gallery.key()&&gallery.dialog().nativeElement.open)void gallery.refresh();
        }
      };
      const stop=liveUpdates(owner,({kind,key})=>{
        if(member()!==owner||kind==='offline')return;
        if(kind==='online')for(const k of ['assets','projects','creations','gallery'])queue.add(k);
        else if(!key||key===(kind==='gallery'?this.bench?.gallery().key():this.files()?.key))queue.add(kind);
        clearTimeout(clock);clock=window.setTimeout(drain,150);
      });
      cleanup(()=>{stop();clearTimeout(clock);});
    });
    effect(()=>{
      const owner=member(),project=this.project(),creations=this.desktop.browser?'cloud-browser':'creations';
      const scope=this.studioOwner(),group=this.group();
      // A local mount and its temporary Models view belong to one project.
      // Only catalog credit records share that view's namespace.
      const credits=group?.folders.includes(project)?'cloud-'+group.id:project;
      untracked(()=>{
        void this.library.open(scope,project,credits);
        void this.modelSync.resumeFor(owner,creations,project);
      });
    });
    // Update the downloadable file without tearing down the current camera,
    // inspector, or conversation when background work finishes.
    this.modelSync.deliver=async(id,result)=>{
      const doc=this.doc();
      if(!doc?.assets.some(a=>a.id===id&&a.creation?.key===result.key))return;
      const project=this.projectKey(),owner=this.feedbackOwner();
      if(!result.path){
        const file=cloudFile(result),store=this.files(),row=this.projectRow(id);
        const asset=await this.folder(doc.id).import(file,row?.entry.id);
        if(store&&row&&id.startsWith('project:')){
          await store.save({...row.entry,preview:undefined,facts:undefined},file,row.binding,row.token);
        }
        this.doc.update(current=>current?.id===doc.id?{...current,assets:current.assets.map(a=>
          a.id===id?{...a,...asset}:a)}:current);
      }else{
        const response=await fetch('/api/copper/creations',{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},body:'{}'});
        if(!response.ok)throw Error('Saved online. Reopen My Creations to refresh Desktop.');
        const refreshed:Snapshot=await response.json();
        if(this.doc()?.id===refreshed.id)this.doc.set(refreshed);
      }
      if(owner===this.feedbackOwner()&&this.projectKey()===project&&this.doc()?.id===doc.id){
        this.recordVisit('edit',result.key,project);
        this.bench?.invalidateHomeList();
      }
    };
    effect(()=>{
      const asset=this.selected(),ref=asset?.creation;
      this.modelSync.selected=ref&&asset?asset.id:'';
      if(asset&&ref&&this.library.ready()&&this.doc()?.id===this.project())
        untracked(()=>void this.modelSync.open(asset.id,ref));
    });
    effect(cleanup=>{
      const viewer=this.viewer();
      if(!viewer||!this.playing()||!this.art())return;
      const clock=setInterval(()=>this.elapsed.set(viewer.time()),40);
      cleanup(()=>clearInterval(clock));
    });
  }
  unload(){
    this.drawerMounted.set(false);this.flight.set(false);this.perf.set('');
    this.media?.abort();this.viewer.set(null);this.playing.set(false);this.loading.set(false);
  }
  ngOnDestroy(){this.desktop.exitReview=undefined;this.clearTrial();clearTimeout(this.resumeClock);clearInterval(this.gameTimer);clearInterval(this.pollClock);this.clearFile();this.tagGeneration++;clearTimeout(this.tagTimer);clearInterval(this.timer);this.unload();this.folders.forEach(folder=>folder.dispose());}
  @HostListener('window:keydown',['$event'])
  shortcuts(e:KeyboardEvent) {
    if(document.querySelector('dialog[open]:not(.embedded),:popover-open'))return;
    if(e.key==='Escape'&&this.alerts()){this.alerts.set(false);return;}
    if(e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement)return;
    if(e.key==='Escape'&&this.preview.state()){this.preview.transport.stop();return;}
    if(e.key==='Escape'&&!e.defaultPrevented&&!e.repeat&&this.fromFeedback()&&!this.flight()&&!this.full()&&!(e.target instanceof HTMLInputElement)){
      e.preventDefault();this.returnToFeedback();return;
    }
    if(this.separate()||this.homeVisible())return;
    if(e.key==='Escape'&&this.flight()){this.fly(false);return;}
    if(e.key==='Escape'&&!e.defaultPrevented&&!e.repeat&&this.fromChecks()&&!this.full()&&!(e.target instanceof HTMLInputElement)){
      e.preventDefault();this.navigate('Project checks');return;
    }
    if (e.key==='Escape') {this.full.set(false);return;}
    if (e.key==='/' && !(e.target instanceof HTMLInputElement)) {e.preventDefault();if(this.collapsed())this.collapse();requestAnimationFrame(()=>this.search.nativeElement.focus());}
  }
  async read<T>(url:string):Promise<T>{
    const r=await fetch('/api/'+url,{cache:'no-store',signal:AbortSignal.timeout(12000)});
    if (!r.ok) throw Error(String(r.status));
    return r.json();
  }
  async sync() {
    if(this.desktop.browser)return;
    if(this.running) return;
    this.running=true;
    const epoch=this.epoch;
    try {
      const [projects,report]=await Promise.all([this.read<Project[]>('projects'),this.read<Report>('projects/workshop/report')]);
      if (this.epoch!==epoch) return;
      this.projects.set(projects.filter(p=>p.id!=='creations'));this.report.set(report);
      if(this.portable()){
        this.offline.set(false);
        return;
      }
      const id=projects.some(p=>p.id===this.project()) ? this.project() : 'workshop';
      this.project.set(id);
      const doc=await this.read<Snapshot>('projects/'+id+'?since='+(this.doc()?.revision || ''));
      if (this.epoch!==epoch) return;
      const recovered=this.stale()&&!doc.failed;
      this.offline.set(false);this.stale.set(doc.failed);
      if(recovered&&!doc.assets)void this.refreshTags();
      if (!doc.assets) return;
      const old=this.selected();
      if(this.doc()?.id!==doc.id){this.tags.set(null);this.loadMap();}
      this.doc.set(doc);
      if(doc.revision&&!doc.failed)void this.refreshTags();
      const notice=this.pendingNotice;
      if(notice&&notice.project===id){this.pendingNotice=undefined;this.follow(notice);return;}
      const next=this.preferred();
      if (!next){this.unload();this.key.set('');return;}
      if (!old || old.id!==next.id || old.version!==next.version || old.mtime!==next.mtime || old.path!==next.path) this.select(next);
    } catch {if(this.epoch===epoch)this.offline.set(true);}
    finally {this.running=false;if(this.epoch!==epoch)void this.sync();}
  }
  switchProject(id:string,refresh=false,chosen?:Asset){
    this.landing.set('work');
    this.checksLink.set('');
    this.feedbackLink.set('');
    if(!id.startsWith('cloud-')||id==='cloud-browser')this.rememberStartupGame();
    if(this.desktop.browser&&id==='workshop')id='cloud-browser';
    if(id===this.project()&&!refresh)return;
    if(id!==this.project()){this.newGameFolder.set('');this.revealProblem.set('');}
    this.dismissReceipt();
    this.importError.set('');
    this.contextFocus.set('');this.reviewOnly.set(false);this.pendingNotice=undefined;this.mode.set('Modeling');this.pendingTake.set(null);
    this.studioStart.set('');this.studioModel.set('');this.contribution.set('');
    if(!this.projectChat())this.layout.set('preview');
    this.preview.transport.clear();this.epoch++;
    const localGroup=!this.desktop.browser&&this.briefs().some(row=>row.local&&'cloud-'+row.key===id);
    if(localGroup||(!id.startsWith('cloud-')&&!id.startsWith('drive-')))localStorage.setItem('project',id);
    this.clearTrial();this.unload();this.doc.set(null);this.project.set(id);
    this.tagGeneration++;clearTimeout(this.tagTimer);this.tags.set(null);this.brief.set('');
    this.query.set('');this.filter.set('');this.tagSet.set([]);this.key.set('');this.stale.set(false);
    this.list.nativeElement.scrollTop=0;
    if(this.portable()){
      this.cloudOpen.set(true);this.showBrowserModel(chosen);
      if(!this.desktop.browser)void this.sync();
    }
    else{this.localOpen.set(true);void this.sync();}
  }
  chooseFilter(f:string){
    this.tagSet.set([]);this.filter.set(f);this.list.nativeElement.scrollTop=0;
    if(f&&this.activeCategory()&&!this.collection().some(a=>a.kind===f&&assetCategory(a)===this.activeCategory()))this.categoryFilter('');
  }
  readonly size=assetSize;
  storageSize(n:number){return !n?'0 MiB':n>=1048576?(n/1048576).toFixed(2)+' MiB':Math.max(1,Math.round(n/1024))+' KiB';}
  fileName(p:string){return p.split('/').pop()!;}
  select(a:Asset,fromList=false){
    this.contextFocus.set('');
    this.pendingTake.set(null);
    if(fromList){
      this.projectChat.set(false);
      if(this.layout()==='chat')this.changeLayout('split');
    }
    this.subject.set('Discuss');this.runId.set('');this.evidence.set('');
    this.mode.set('Modeling');this.brief.set('');
    this.preview.transport.stop();
    this.unload();
    const signal=(this.media=new AbortController()).signal;
    this.wire.set(false);this.grid.set(true);this.clip.set(0);
    this.elapsed.set(0);this.speed.set(1);this.posed.set(false);
    this.camera.set('perspective');this.renderView.set('preview');
    this.inspector.nativeElement.scrollTop=0;
    this.modelError.set(false);this.copied.set(false);this.still.set(false);
    this.key.set(a.id);
    if(!this.trying()){
      localStorage.setItem(this.selectionKey(),a.id);
      if(a.kind==='model')localStorage.setItem('model:'+this.project(),a.id);
    }
    this.waveform.set([]);
    this.loading.set(a.kind==='model');
    if(this.separate()){this.loading.set(false);return;}
    if(a.kind==='model') void this.loadModel(this.source(),signal);
    if(a.kind==='sound' && a.bytes<16000000) void this.loadWave(this.source(),signal);
  }
  async loadModel(url:string,signal:AbortSignal){
    try {
      const {renderAsset}=await import('./viewport');
      if(signal.aborted)return;
      const model=await renderAsset(this.surface.nativeElement,url,signal);
      if(signal.aborted){model.dispose();return;}
      this.viewer.set(model);
      if(this.portable()||this.trying()){
        const {triangles,meshes,clips,bones,textured}=model.stats;
        const links=this.selected()?.gameLinks;
        const tags=[bones?'Rigged':links?.rig.length?'Game rig':'',clips.length?'Animated':links?.animation.length?'Game motion':'',textured?'Textured':''].filter(Boolean);
        const facts={triangles,instances:meshes,clips,bones,textures:textured};
        if(this.trying()){
          this.trial.update(t=>t&&({...t,asset:{...t.asset,tags,facts,geometryPending:false}}));
          return;
        }
        this.folder(this.project()).recordInspection(this.key(),facts,tags);
        this.doc.update(doc=>doc&&({...doc,assets:doc.assets.map(a=>a.id===this.key()?{...a,tags,facts,geometryPending:false}:a)}));
        const row=this.projectRow(this.key()),store=this.files();
        // Keep a small preview of models already opened. Browsing Checks must
        // never hydrate the rest of a linked folder or write to the game.
        const folder=this.folder(this.project());
        if(!row?.entry.preview&&!folder.preview(this.key())&&this.key()!=='rig'){
          try{folder.rememberPreview(this.key(),model.capture(144));}catch{/* Optional local preview. */}
        }
        // Only enrich newly created project copies. Viewing an existing
        // cloud version or an external preview must never write anything.
        if(store&&row&&!row.entry.preview&&row.entry.source!=='game'&&!row.version&&(!store.cloud||row.pending)){
          try{
            const preview=await thumbnail(model.capture(128));
            if(!signal.aborted&&preview&&store===this.files()&&row.token===this.projectRow(this.key())?.token){
              const clips=facts.clips.filter(c=>!/[\\/]/.test(c)).slice(0,40).map(s=>clean(s,80));
              await store.save({...row.entry,preview,facts:{...facts,clips},tags:row.entry.tags.length?row.entry.tags:tags},undefined,row.binding,row.token);
            }
          }catch{/* Optional previews must never prevent playback or replace a concurrent edit. */}
        }
      }
    }catch{
      if(!signal.aborted){
        this.modelError.set(true);
        if(this.portable()&&this.selected()?.geometryPending){
          this.folder(this.project()).recordInspection(this.key());
          this.doc.update(doc=>doc&&({...doc,assets:doc.assets.map(a=>a.id===this.key()?{...a,geometryPending:false}:a)}));
        }
      }
    }
    finally{if(!signal.aborted)this.loading.set(false);}
  }
  async loadWave(url:string,signal:AbortSignal){
    try{
      const bytes=await (await fetch(url,{signal})).arrayBuffer();
      const audio=await new OfflineAudioContext(1,1,24000).decodeAudioData(bytes);
      if(signal.aborted)return;
      const data=audio.getChannelData(0), peaks:number[]=[];
      for(let i=0;i<156;i++){
        let value=0;
        for(let j=Math.floor(i*data.length/156);j<(i+1)*data.length/156;j++)value=Math.max(value,Math.abs(data[j]));
        peaks.push(value);
      }
      const max=Math.max(...peaks,.001);
      this.waveform.set(peaks.map(v=>5+91*v/max));
    }catch{/* Native playback remains available when decoding a waveform fails. */}
  }
  angle(name:string){this.camera.set(name);this.viewer()?.angle(name);}
  showRender(){if(this.playing())this.playback(this.clip(),false);this.still.set(true);}
  toggleWire(){this.wire.update(v=>!v);this.viewer()?.wire(this.wire());}
  toggleGrid(){this.grid.update(v=>!v);this.viewer()?.grid(this.grid());}
  playback(i=this.clip(),play=!this.playing()){
    this.clip.set(i);this.posed.set(true);this.playing.set(play&&this.duration()>0);
    this.viewer()?.play(i,this.playing());this.elapsed.set(this.viewer()?.time()??0);
  }
  seek(t:number){
    this.playing.set(false);this.posed.set(true);
    this.viewer()?.seek(this.clip(),t);this.elapsed.set(this.viewer()?.time()??0);
  }
  rate(scale:number){this.speed.set(scale);this.viewer()?.speed(scale);}
  rest(){this.playing.set(false);this.posed.set(false);this.viewer()?.rest();this.elapsed.set(0);}
  async copy(file:string){
    clearTimeout(this.copiedTimer);
    try{
      await navigator.clipboard.writeText('res://'+file);
      this.copied.set(true);this.pathMessage.set('Path copied');
    }catch{
      this.copied.set(false);this.pathMessage.set('Select the path to copy it manually.');
    }
    this.copiedTimer=window.setTimeout(()=>{this.copied.set(false);this.pathMessage.set('');},2200);
  }
}
enter().then(ok=>ok?bootstrapApplication(Workspace):undefined).catch(error=>console.error(error));
