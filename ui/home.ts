import {afterNextRender,EnvironmentInjector,inject,Component,ElementRef,computed,effect,input,output,signal,viewChild} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import type {Workspace} from './main';
import type {Workbench,Creation} from './workbench';
import type {Tour} from './tour';
import type {FoundationPanel} from './foundation-panel';
import type {FeedbackPanel} from './feedback-panel';
import {Icon} from './icon';
import {plans} from '../shared/membership';
import {homeFiles} from './project-files';
import {fileSize} from './project-assets';
import {projectLocation,studioLocation} from './asset-privacy';
import {savedComparison} from './game-change';
import {objectiveLabel} from './foundation-guidance';
import type {DeviceArt} from './device-art';
import {recentCreation,hasReview,rankWork,recentId,visits} from './home-history';

type Action={title:string;detail:string;icon:string;run:()=>void};
type Work=Action&{id:string;at:number;kind:string;label?:string;preview?:string};
const icons:Record<string,string>={model:'box',sound:'audio-lines',animation:'clapperboard',rig:'waypoints',image:'image',source:'file-code'};

@Component({selector:'pd-studio-home',imports:[Icon,DatePipe,DecimalPipe],templateUrl:'./home.html',styleUrl:'./home.css'})
export class StudioHome {
  art=input.required<DeviceArt>();
  app=input.required<Workspace>();
  bench=input.required<Workbench>();
  foundry=input.required<FoundationPanel>();
  queue=input.required<FeedbackPanel>();
  tour=input.required<Tour>();
  blocked=input(false);
  allProjects=output<void>();
  newProject=output<void>();
  usage=output<void>();
  changes=output<void>();
  resumeGame=viewChild<ElementRef<HTMLButtonElement>>('resumeGame');
  private heading=viewChild<ElementRef<HTMLElement>>('heading');
  focusPrimary(){
    if(document.querySelector('dialog:modal'))return;
    (this.resumeGame()??this.heading())?.nativeElement.focus({preventScroll:true});
  }

  private owner=computed(()=>this.app().feedbackOwner());
  private history=computed(()=>visits(this.owner()));
  private injector=inject(EnvironmentInjector);
  private lastModel=computed(()=>recentCreation(this.history(),new Set(this.bench().projects().map(p=>p.key))));
  creationProject=computed(()=>{
    const b=this.bench(),a=this.app();
    const key=b.hasProject()?b.projectKey():this.lastModel()?.project??this.game()?.game.key;
    return key&&b.projectListState()==='ready'&&b.projects().some(p=>p.key===key)
      ?a.savedProjects().find(p=>p.key===key):undefined;
  });
  showCreations(openKey?:string,make=false){
    const project=this.creationProject(),a=this.app(),b=this.bench(),owner=this.owner();
    if(!project){
      if(make)this.allProjects.emit();
      else b.show('My Creations');
      return;
    }
    const show=()=>{
      if(a.feedbackOwner()!==owner||b.projectKey()!==project.key||!b.hasProject()||
         !b.projects().some(p=>p.key===project.key))return;
      if(make)a.starterPanel?.open();
      else b.show('My Creations',false,openKey);
    };
    if(b.projectKey()===project.key)show();
    else{
      a.navigate('Models');
      // The generated game refreshes the asset selection and can close the
      // library. Finish that refresh before opening a specific creation.
      const ready=a.chooseGroup(project.id);
      afterNextRender(()=>void Promise.resolve(ready).then(()=>{
        if(!a.homeVisible()&&!a.frame.page()&&a.space()==='Models')show();
      }),{injector:this.injector});
    }
  }
  private catalog=signal<{owner:string;key:string;items:Creation[];error?:boolean}|null>(null);
  private reload=signal(0);
  private snapshots=signal<{owner:string;rows:Awaited<ReturnType<typeof homeFiles>>[]}|null>(null);
  private inactive=computed(()=>{
    const a=this.app(),active=this.files()?.key,history=this.history();
    const projects=a.savedProjects().filter(p=>p.key!==active&&(p.cloud?a.syncAvailable()&&a.briefs().some(b=>b.key===p.key):!a.desktop.browser));
    return rankWork(projects.map(p=>({id:recentId('project',p.id),at:0,project:p})),history).slice(0,4).map(x=>x.project);
  });
  private cached=computed(()=>{
    const state=this.snapshots();
    if(!state||state.owner!==this.owner())return [];
    return this.inactive().flatMap(project=>{
      const row=state.rows.find(r=>r.key===project.key);
      return row?[{project,row}]:[];
    });
  });
  connected=computed(()=>this.bench().connected()&&this.owner()!=='local');
  readonly online=computed(()=>this.app().modelSync.online());
  readonly recentModels=computed(()=>{
    const data=this.catalog();
    return data?.owner===this.owner()&&data?.key===this.creationProject()?.key&&this.connected()?data.items:[];
  });
  readonly unavailable=computed(()=>this.catalog()?.error&&this.catalog()?.owner===this.owner()&&this.catalog()?.key===this.creationProject()?.key);
  retry(){this.reload.update(n=>n+1);}
  constructor(){
    effect(cleanup=>{
      const owner=this.owner(),projects=this.inactive();
      let active=true;
      cleanup(()=>{active=false;});
      if(!projects.length){this.snapshots.set(null);return;}
      Promise.all(projects.map(p=>homeFiles(owner,p.key).catch(()=>null))).then(rows=>{
        if(active&&this.owner()===owner)this.snapshots.set({owner,rows:rows.filter(r=>r!==null)});
      });
    });
    effect(cleanup=>{
      const refresh=this.reload()>0;
      const owner=this.owner(),key=this.creationProject()?.key;
      if(!key||!this.connected()||!this.online()||(this.app().webMember()?.hasModel===false&&!this.history().some(v=>v.id.startsWith('["creation",')||v.id.startsWith('["edit",')))){this.catalog.set(null);return;}
      // Request only the same first page of metadata as My Creations.
      // No model, preview, note or project file requests on entry.
      let active=true;
      cleanup(()=>{active=false;});
      this.bench().homeCreations(owner,key,refresh).then(items=>{
        if(active&&this.owner()===owner)this.catalog.set({owner,key,items});
      }).catch(()=>{if(active&&this.owner()===owner)this.catalog.set({owner,key,items:[],error:true});});
    });
  }
  name=computed(()=>{
    const label=this.app().desktop.member()?.displayName||this.bench().creator().displayName;
    return label&&!label.includes('@')?label.trim().split(/\s+/)[0]:'';
  });
  credits=computed(()=>this.app().desktop.usage()||this.app().webMember()?.usage);
  plan=computed(()=>this.app().webMember()?.plan||this.app().desktop.usage()?.plan||this.app().desktop.member()?.plan);
  storage=computed(()=>{
    const t=this.files()?.totals();
    if(t)return fileSize(t.stored)+' of '+fileSize(t.capacity)+' used';
    const allowance=plans.find(p=>p.name===this.plan())?.storage;
    return allowance?allowance+' storage':'';
  });
  game=computed(()=>this.app().gameHome());
  edited=computed(()=>{
    const g=this.game();
    return g&&this.foundry().editedDraft(g.game);
  });
  lastEdit=computed(()=>{
    const g=this.game();
    return g&&savedComparison(this.owner(),g.game);
  });
  goal=computed(()=>{
    const g=this.game();
    if(!g)return '';
    const r=g.recipe,object=g.parts.find(p=>p.role==='objective')?.model;
    if(r.mode==='adventure'&&!r.scenario&&!r.swaps?.objective&&object&&['Crystal','Relic'].includes(object))
      return 'Collect '+r.count+' '+object.toLowerCase()+(r.count===1?'':'s');
    return r.count+' '+objectiveLabel(r).toLowerCase();
  });
  files=computed(()=>{
    const a=this.app(),f=a.files();
    return f?.owner===this.owner()&&f.key===a.projectKey()?f:null;
  });
  review=computed(()=>{
    const q=this.queue();
    return q.scope()===this.app().feedbackScope()&&(!!q.optimizations()?.set().items.length||hasReview(q.scope()));
  });
  openReview(){
    const a=this.app();
    a.recordVisit('review',a.project());
    this.queue().openBatch();
  }
  importFiles(){
    const a=this.app();
    if(this.files()){
      if(this.files()?.cloud)a.projectPanel?.show();
      else a.projectPanel?.importLocal();
    }else a.pickHomeAsset();
  }
  start(){
    if(this.bench().full())this.app().browseGames();
    else this.app().openHomeGame(this.foundry());
  }
  resumeDraft(id:string){
    const draft=this.foundry().drafts().find(d=>d.id===id);
    if(!draft)return;
    const project=this.app().savedProjects().find(p=>p.game&&p.game.key===draft.source?.key&&!!p.game.local===draft.local);
    this.app().openHomeGame(this.foundry(),project?.id,id);
  }
  private openProject(id:string){
    const a=this.app();
    if(!a.savedProjects().some(p=>p.id===id))return;
    a.navigate('Models');a.chooseGroup(id);
  }
  work=computed(()=>{
    const a=this.app(),owner=this.owner(),bench=this.bench(),f=this.files(),list:Work[]=[];
    for(const p of a.savedProjects()){
      if(p.id===this.game()?.id)continue;
      list.push({id:recentId('project',p.id),at:0,title:p.name,kind:p.game?'Game':'Project',
        detail:[p.cloud?'Cloud':'On this device',p.design].filter(Boolean).join(' · '),icon:p.game?'gamepad-2':'folder',
        run:()=>p.game?a.openHomeGame(this.foundry(),p.id):this.openProject(p.id)});
    }
    for(const model of this.recentModels()){
      list.push({id:recentId('creation',model.key,this.creationProject()?.key),at:bench.date(model)||0,title:model.title,kind:'Model',
        detail:this.creationProject()?.name+' · My Creations'+(model.version?' · v'+model.version:''),icon:'box',run:()=>{
          if(this.owner()===owner&&this.recentModels().includes(model))this.showCreations(model.key);
        }});
    }
    if(f)for(const row of f.rows().values()){
      const e=row.entry;
      if(e.source==='foundation')continue;
      const open=(e.file||row.deviceFile)&&!row.conflict&&e.kind!=='source'&&e.kind!=='image';
      list.push({id:recentId('file',e.id,f.key),title:e.name,kind:e.kind,icon:icons[e.kind],at:row.savedAt||0,
        label:open?undefined:'View in project',
        detail:projectLocation(row,f.cloud),preview:e.preview?.startsWith('data:image/')?e.preview:undefined,run:()=>{
          if(f!==this.files()||f.rows().get(e.id)!==row)return;
          a.recordVisit('file',e.id,f.key);
          a.projectPanel?.show(e.id);
          if(open)a.projectPanel?.open(row);
        }});
    }
    for(const {project,row} of this.cached()){
      for(const item of row.items){
        list.push({id:recentId('file',item.id,project.key),at:item.at,title:item.name,kind:item.kind,
          detail:project.name+' · View in project',label:'View in project',icon:icons[item.kind],run:()=>a.openHomeFiles(row.key,item.id)});
      }
    }
    const scope=a.library.currentScope();
    if(a.library.ready()&&scope?.owner===a.studioOwner()&&scope?.project===a.project()){
      for(const item of a.library.items()){
        const kind=item.kind;
        if(kind==='model'||item.project!==scope.project)continue;
        list.push({id:recentId('take',item.id,scope.project),at:item.updated,title:item.title,kind,icon:icons[kind],
          detail:studioLocation({id:item.id,cloudAttachment:a.library.isAttachment(item)}),run:()=>{
            if(a.library.currentScope()!==scope)return;
            a.recordVisit('take',item.id,scope.project);a.openTool(kind,item.modelId||'',item.id);
          }});
      }
    }
    if(this.review())list.push({id:recentId('review',a.project()),at:0,kind:'Review',icon:'scan-search',
      title:'Optimization batch',detail:'Verify the prepared folder to resume',run:()=>this.openReview()});
    const ranked=rankWork(list,this.history());
    const last=this.lastModel();
    if(last&&last.project===this.creationProject()?.key){
      const index=ranked.findIndex(row=>row.id===recentId('creation',last.key,last.project));
      if(index>0)ranked.unshift(...ranked.splice(index,1));
    }
    return ranked;
  });
  expanded=signal(false);
  others=computed(()=>this.lead()?this.work().slice(1):this.work());
  recent=computed(()=>this.expanded()?this.others():this.others().slice(0,4));
  firstDraft=computed(()=>!this.game()?this.foundry().drafts()[0]:undefined);
  lead=computed(()=>!this.game()&&!this.firstDraft()?this.work()[0]:undefined);
  attention=computed(()=>{
    const a=this.app(),f=this.files(),q=this.queue(),list:Action[]=[];
    const add=(title:string,detail:string,icon:string,run:()=>void)=>list.push({title,detail,icon,run});
    const risk=a.modelSync.exitRisk();
    if(risk)add(risk==='waiting'?'Model waiting to sync':risk==='conflict'?'Model conflict':'Check model save',
      risk==='waiting'?'Draft on this device':'Check before closing','triangle-alert',()=>a.navigate('Models'));
    const note=f?.recoverableNote();
    if(note)add('Recover unsaved note',note.entry.name,'pen-line',()=>a.projectPanel?.showNote(note.entry.id));
    if(f?.conflicts().length)add('Resolve sync conflicts · '+f.conflicts().length,a.projectTitle()+' · This device','triangle-alert',()=>a.projectPanel?.show(f.conflicts()[0]?.entry.id));
    if(f?.problem())add('Check project sync',a.projectTitle(),'cloud',()=>a.projectPanel?.show());
    const waiting=(f?.pending().length||0)-(f?.conflicts().length||0);
    if(waiting)add('Waiting to sync · '+waiting,a.projectTitle()+' · This device','cloud',()=>this.changes.emit());
    for(const {project,row} of this.cached()){
      const entry=row.conflict||row.first;
      if(project.cloud&&entry)add((row.conflict?'Check conflicts in ':'Check sync in ')+project.name,
        row.pending+' pending at last check on this device','triangle-alert',()=>a.openHomeFiles(row.key,entry));
    }
    const remaining=this.foundry().drafts().filter(d=>d.id!==this.edited()?.id&&d.id!==this.firstDraft()?.id);
    if(remaining.length)add('Game drafts · '+remaining.length,'On this device · Kept for 7 days','history',()=>this.foundry().openDrafts());
    if(q.scope()===a.feedbackScope()){
      const pending=q.pending().length;
      const open=q.queued().filter(row=>!q.installed(row)&&!q.restored(row)&&q.label(row)!=='Rejected').length;
      if(open)add(pending?'Ready for review · '+pending:(a.portable()?'Private reminders':'Feedback queue')+' · '+open,a.projectTitle(),'pen-line',()=>q.open());
    }
    if(a.urgent()&&!a.demo())add('Priority checks · '+a.urgent(),a.projectTitle(),'scan-search',()=>a.navigate('Project checks'));
    return list;
  });
  tip=computed(()=>{
    if(this.edited()&&this.bench().full())return 'Your cloud project slots are full. Resume your draft to update the original after confirmation, or download a Godot ZIP.';
    if(this.edited())return 'Open your edited draft to try the changes. Update the saved game to keep its slot, or save a separate copy in a free slot.';
    if(this.firstDraft())return 'Your draft stays on this device for seven days after the last edit. Save it as a game to keep it longer.';
    if(this.review())return 'Reopen the same review folder to check its files and restore your choices. Private notes stay out of exports unless you include them.';
    if(this.game()&&this.recentModels().length)return 'Open a model in My Creations to try it in a compatible game for free. Save the game when you like the result.';
    if(this.game())return 'Try a different landscape and see how easily you can spot your character. Save as copy to keep both designs if you have a slot free.';
    if(this.cached().some(({row})=>row.conflict))return 'Review both versions before resolving a conflict. You can use the cloud version and keep a separate copy of your edits on this device.';
    if(this.files()||this.cached().some(({row})=>row.items.length))return 'Open Project assets to see which files are on this device and which have been copied to the cloud.';
    return 'Play a starter, then change one thing you notice. Try a different hero or a new landscape. You can preview it for free.';
  });
}
