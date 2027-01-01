import {gameAdvice,type GameInfo} from '../api/game-details';
import {afterNextRender,Component,computed,ElementRef,inject,Injector,Input,input,model,output,signal,type TemplateRef,viewChild} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {priorities,type Finding,type Asset,type Choice,type Priority} from './findings';
import {assetCategory,categoryCounts,tagCounts} from './asset-categories';
import {canReview} from './optimization-advice';
import {guidance,checkQuestion,levels,type Level} from './check-guide';
import {displayName,type Feedback} from './feedback';
import {Icon} from './icon';
import {ModelComparison} from './model-comparison';
import {referenceEvidence} from './performance-evidence';
import {decisionStatus} from '../api/finding-queue';
import type {CheckEdit} from './desktop-checks';

// Electron already gives each member a separate storage partition. Keep
// existing native reviews. Signed-in Web members share a browser origin.
export function checksKey(project:string,webMember?:string){
  return webMember?'pd.findings.v1.'+JSON.stringify([webMember,project]):'findings:'+project;
}
export function savedChoices(key:string):Record<string,Choice>{
  try{
    const choices=JSON.parse(localStorage.getItem(key)||'{}');
    if(choices&&typeof choices==='object'&&!Array.isArray(choices))return choices;
  }catch{/* Invalid or unavailable device storage. */}
  return {};
}

// The editor replaces this component. Keep navigation state in the workspace,
// scoped to the current account and project. Never persist search text to disk.
export class ChecksView {
  query=signal('');priority=signal<Priority|''>('');group=signal('');done=signal(false);
  category=signal('');tag=signal('');expanded=signal('');
  guided=signal(false);active=signal('');level=signal<Level>('Step by step');
  listTop=0;guideTop=0;focus='';
  reset(category=''){
    this.query.set('');this.group.set('');this.priority.set('');this.tag.set('');
    this.category.set(category);this.active.set('');this.expanded.set('');
    this.focus='';this.listTop=this.guideTop=0;
  }
  private search=computed(()=>this.query().toLowerCase().trim());
  matches(f:Finding){
    const query=this.search(),type=this.group(),tag=this.tag();
    return (!this.category()||assetCategory(f.a)===this.category())&&
      (!type||type===f.title||type==='references'&&f.reference||type==='other'&&!f.reference)&&
      (!tag||f.a.tags?.includes(tag))&&(!query||[f.a.path,f.a.name,displayName(f.a),f.title,assetCategory(f.a),...f.a.tags??[]]
        .join(' ').toLowerCase().includes(query));
  }
  openGuide(f:Finding){
    // From Models, the last Checks filters may hide the requested finding.
    if(!this.matches(f))this.reset();
    if(this.priority()&&this.priority()!==f.priority)this.priority.set('');
    this.done.set(f.ack);this.active.set(f.key);this.guided.set(true);
    this.guideTop=0;this.focus=f.key;
  }
}

@Component({selector:'gam-performance',imports:[Icon,NgTemplateOutlet,ModelComparison],templateUrl:'./performance.html',styleUrl:'./performance.css'})
export class PerformancePanel {
  canReview=canReview;
  reviewModel=output<Finding>();
  @Input({required:true}) view!:ChecksView;
  preview=input.required<TemplateRef<{$implicit:Asset;root:HTMLElement}>>();
  game=input<GameInfo>();
  tips=computed(()=>this.game()?gameAdvice(this.game()!):[]);
  project=input.required<string>();assets=input.required<Asset[]>();
  // Unopened models can have zero findings. Use the whole catalog here.
  pending=computed(()=>this.assets().filter(a=>a.geometryPending));
  urlFor=input.required<(id:string,version:string)=>string>();
  scope=input.required<string>();
  native=input(false);
  selected=input<Asset>();
  reviewTarget=computed(()=>{
    const supported=this.assets().filter(a=>a.kind==='model'||a.kind==='sound');
    return supported.find(a=>a.id===this.selected()?.id)??supported[0];
  });
  requestEdit=output<Asset>();
  batchReview=output<void>();
  measured=output<{asset:Asset;facts?:Asset['facts']}>();
  references=referenceEvidence;
  scanning=signal(false);progress=signal('');
  private batch?:AbortController;
  cancelBatch(){
    this.batch?.abort();this.batch=undefined;this.scanning.set(false);
    this.progress.set('Stopped. Completed measurements are kept.');
  }
  ngOnDestroy(){this.batch?.abort();}
  async scan(){
    if(this.scanning())return;
    const run=this.batch=new AbortController(),scope=this.scope();
    const list=this.pending();
    this.scanning.set(true);
    let count=0,failed=0;
    try{
      const {measureAsset}=await import('./viewport');
      for(const asset of list){
        if(run.signal.aborted||scope!==this.scope())return;
        this.progress.set('Measuring '+(count+1)+' of '+list.length+' · '+displayName(asset));
        let facts:Asset['facts'];
        try{
          const url=this.urlFor()(asset.id,String(asset.version??asset.mtime));
          const m=await measureAsset(url,run.signal);
          facts={triangles:m.triangles,instances:m.meshes,clips:m.clips,bones:m.bones,textures:m.textured};
        }catch{failed++;}
        if(run.signal.aborted||scope!==this.scope())return;
        this.measured.emit({asset,facts});
        count++;
        await new Promise(done=>setTimeout(done,0));
      }
      if(!run.signal.aborted)this.progress.set('Measured '+(count-failed)+' of '+list.length+' models.'+(failed?' See Geometry unavailable for unreadable files.':''));
    }catch{if(!run.signal.aborted)this.progress.set('Could not complete measurements. Try again.');}
    finally{if(this.batch===run){this.batch=undefined;this.scanning.set(false);}}
  }
  inspectNext(){
    const asset=this.pending()[0];
    if(!asset)return;
    this.remember();this.view.focus='next-geometry';
    this.inspect.emit({asset});
  }
  storageKey=input.required<string>();
  inspect=output<{asset:Asset;question?:string}>();
  feedback=output<Finding>();queued=input<Feedback[]>([]);
  choices=model.required<Record<string,Choice>>();
  all=input.required<Finding[]>();
  saveFailed=signal(false);
  syncError=input('');
  shared=input(false);
  changeCheck=output<CheckEdit>();
  decisionStatus=decisionStatus;
  priorities=priorities;levels=levels;name=displayName;category=assetCategory;guide=guidance;
  private desk=viewChild.required<ElementRef<HTMLElement>>('desk');
  private injector=inject(Injector);
  private element(){return this.desk().nativeElement;}
  constructor(){
    afterNextRender(()=>this.restore());
  }
  remember(){
    if(this.view.guided())this.view.guideTop=this.element().scrollTop;
    else this.view.listTop=this.element().scrollTop;
  }
  private restore(){
    const desk=this.element(),v=this.view;
    desk.scrollTop=v.guided()?v.guideTop:v.listTop;
    if(!v.focus)return;
    const target=Array.from(desk.querySelectorAll<HTMLElement>('[data-finding]')).find(b=>b.dataset.finding===v.focus)
      ??(v.focus==='next-geometry'?desk.querySelector<HTMLElement>('.totals button'):null);
    v.focus='';
    if(target?.getClientRects().length){
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'nearest'});
    }
  }
  private rendered(fn:()=>void){afterNextRender(fn,{injector:this.injector});}
  groups=computed(()=>[...new Set(this.all().map(f=>f.title))].sort());
  categories=computed(()=>categoryCounts(this.all().filter(f=>f.ack===this.view.done()).map(f=>f.a)));
  private inCategory=computed(()=>this.all().filter(f=>!this.view.category()||assetCategory(f.a)===this.view.category()));
  tags=computed(()=>tagCounts(this.inCategory().filter(f=>f.ack===this.view.done()).map(f=>f.a)));
  hasCategory=computed(()=>this.categories().some(c=>c.name===this.view.category()));
  hasTag=computed(()=>this.tags().some(t=>t.name===this.view.tag()));
  filtered=computed(()=>!!(this.view.query()||this.view.group()||this.view.tag()||this.view.priority()||this.view.category()));
  private matches=computed(()=>this.all().filter(f=>this.view.matches(f)));
  current=computed(()=>this.matches().filter(f=>f.ack===this.view.done()));
  otherCount=computed(()=>this.matches().length-this.current().length);
  totals=computed(()=>priorities.map(priority=>({priority,n:this.current().filter(f=>f.priority===priority).length})));
  visible=computed(()=>this.current().filter(f=>!this.view.priority()||this.view.priority()===f.priority));
  section(f:Finding){return f.priority+' · '+f.title;}
  sections=computed(()=>{
    const map=new Map<string,Finding[]>();
    for(const f of this.visible()){
      const key=this.section(f);
      if(!map.has(key))map.set(key,[]);
      map.get(key)!.push(f);
    }
    return Array.from(map,([key,items])=>({key,items,first:items[0]}));
  });
  // Keep all in-scope findings for one asset together. Each is reviewed separately.
  stops=computed(()=>{
    const groups=new Map<string,Finding[]>();
    for(const f of this.visible()){
      if(!groups.has(f.a.id))groups.set(f.a.id,[]);
      groups.get(f.a.id)!.push(f);
    }
    return Array.from(groups.values());
  });
  active=computed(()=>this.visible().find(f=>f.key===this.view.active())??this.visible()[0]);
  index=computed(()=>this.stops().findIndex(group=>group[0].a.id===this.active()?.a.id));
  private notes=computed(()=>new Set(this.queued().map(r=>JSON.stringify([r.asset,r.capture.finding]))));
  hasNote(f:Finding){return this.notes().has(JSON.stringify([f.a.id,f.title]));}
  editable(a:Asset){return a.kind==='model'||a.kind==='sound';}
  toggle(key:string,event:Event){
    event.preventDefault();
    this.view.expanded.update(x=>x===key?'':key);
    // Opening a section below a long one can move its header off screen.
    const summary=event.currentTarget as HTMLElement;
    this.rendered(()=>summary.scrollIntoView({block:'nearest'}));
  }
  showReviewed(){
    const v=this.view;
    v.done.update(x=>!x);v.priority.set('');v.expanded.set('');v.active.set('');
  }
  review(f?:Finding){
    const v=this.view;
    this.remember();
    v.guided.set(true);v.active.set((f??this.active())?.key??'');v.guideTop=0;
    this.focusGuide();
  }
  back(){
    const v=this.view;
    v.guided.set(false);
    this.rendered(()=>this.restore());
  }
  private focusGuide(){
    this.rendered(()=>{
      const desk=this.element();
      desk.querySelector<HTMLElement>('.guide h2,.empty h2')?.focus({preventScroll:true});
      desk.scrollTop=0;
    });
  }
  move(offset:number){
    const next=this.stops()[this.index()+offset];
    if(next){this.view.active.set(next[0].key);this.focusGuide();}
  }
  visit(f:Finding,ask=false){
    this.remember();this.view.focus=f.key;this.view.active.set(f.key);
    this.inspect.emit({asset:f.a,question:ask?checkQuestion(f,this.view.level()):undefined});
  }
  changePriority(f:Finding,value:string){
    const priority=priorities.find(p=>p===value);
    this.update(f.key,{priority});
    // The parent recalculates all() on the next render. Follow the override
    // immediately instead of using the previous row's priority.
    const next=priority??f.automatic;
    const matches=!this.view.priority()||next===this.view.priority();
    if(this.view.guided())this.view.active.set(matches?f.key:'');
    else if(matches&&next!==f.priority){
      this.view.expanded.set(this.section({...f,priority:next}));
      this.view.focus=f.key;
      this.rendered(()=>this.restore());
    }
  }
  resolve(f:Finding){
    const group=this.stops()[this.index()]??[];
    const next=group.find(item=>item.key!==f.key)??this.stops()[this.index()+1]?.[0];
    this.update(f.key,{ack:f.ack?'':f.stamp});
    if(this.view.guided()){
      this.view.active.set(next?.key??'');
      this.focusGuide();
    }
  }
  update(key:string,value:Choice){
    const f=this.all().find(item=>item.key===key);
    if(this.shared()&&f){
      this.changeCheck.emit(value.ack!==undefined?
        {key,stamp:f.stamp,op:'decision',disposition:f.ack?'reopen':'reviewed'}:
        {key,stamp:f.stamp,op:'priority',priority:value.priority??null});
      return;
    }
    this.choices.update(c=>({...c,[key]:{...c[key],...value}}));
    try{
      localStorage.setItem(this.storageKey(),JSON.stringify(this.choices()));
      this.saveFailed.set(false);
    }catch{this.saveFailed.set(true);}
  }
}
