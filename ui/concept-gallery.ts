import {buildAdvice} from './build-advice';
import {ReuseMatch} from './reuse-match';
import {Component,ElementRef,afterRenderEffect,computed,inject,input,output,signal,viewChild} from '@angular/core';
import {MeshyPlugin} from './meshy-plugin';
import {DatePipe} from '@angular/common';
import {Desktop} from './desktop';
import {Icon} from './icon';
import {account,memberRequest,refreshAccount,liveConnected} from './pilot';
import {artPrice,meshPrice,checkPrice,estimate,propPrice} from './credit-estimate';
import type {Workbench} from './workbench';
import type {MeshMode,MeshOrbit,Sculpture} from './sculpture';
import {downloadFile} from './foundation-vault';

type Verdict={reviews?:string[];split?:boolean;winner:'original'|'revision'|'tie';reason:string};
type Study={maximum?:boolean;progress?:string;parent?:string;weathered?:boolean;paired?:boolean;winner?:Verdict['winner'];id:string;type:'image'|'mesh'|'review';status:'queued'|'working'|'ready'|'failed';created:number;prompt:string;sources:string[];approved?:boolean;error?:string};
type Detail={image?:string;result?:string|Sculpture|Verdict};
const pending=(s:Study)=>s.status==='queued'||s.status==='working';

@Component({selector:'pd-concepts',imports:[DatePipe,Icon,MeshyPlugin,ReuseMatch],templateUrl:'./concept-gallery.html',styleUrl:'./concept-gallery.css'})
export class ConceptGallery {
  bench=input.required<Workbench>();
  private desktop=inject(Desktop);
  inspect=output<{file:File;key:string}>();
  dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  canvas=viewChild<ElementRef<HTMLCanvasElement>>('model');
  projects=computed(()=>this.bench().projects().filter(p=>!p.local&&p.key!=='workshop'));
  key=signal('');
  project=computed(()=>this.projects().find(p=>p.key===this.key()));
  entries=signal<Study[]>([]);
  selected=signal('');side=signal('');
  details=signal<Record<string,Detail>>({});
  current=computed(()=>this.entries().find(i=>i.id===this.selected()));
  comparison=computed(()=>this.entries().find(i=>i.id===this.side()));
  waiting=computed(()=>this.entries().find(pending));
  source=computed(()=>this.current()?.sources[0]||'');
  mesh=computed(()=>this.current()?.type==='mesh'?this.details()[this.selected()]?.result as Sculpture|undefined:undefined);
  organic=computed(()=>this.mesh()?.surfaces.some(s=>s.finish==='fur'||s.finish==='smooth'));
  check=computed(()=>this.entries().find(e=>e.type==='review'&&!e.paired&&e.sources[0]===this.selected()&&e.status==='ready'));
  message=computed(()=>this.details()[this.check()?.id||'']?.result as string|undefined);
  weathered=signal(false);
  private orbit:MeshOrbit={};
  private orbitSource='';
  readonly geometry=[
    {mode:'original',label:'Original detail'},
    {mode:'optimized',label:'Optimize only'},
    {mode:'joined',label:'Optimize and join'}
  ] as const;
  chooseGeometry(mode:MeshMode){
    this.weathered.set(false);
    this.meshMode.set(mode);
  }
  meshMode=signal<MeshMode>('joined');
  joined=signal(0);
  prompt=signal('');name=signal('');busy=signal(false);error=signal('');ready=signal(false);
  page=signal(0);images=computed(()=>this.entries().filter(e=>e.type==='image'&&e.status==='ready'));
  duplicate=computed(()=>{
    const text=this.prompt().trim().toLowerCase();
    return text&&this.images().find(i=>!i.sources.length&&i.prompt?.trim().toLowerCase()===text);
  });
  visible=computed(()=>this.images().slice(this.page()*6,this.page()*6+6));
  visibleDialog=signal(false);
  private generation=0;
  private listing=0;
  private selection=0;
  private timer?:number;
  constructor(){
    afterRenderEffect(cleanup=>{
      const el=this.canvas()?.nativeElement,spec=this.mesh(),weathered=this.weathered(),mode=this.meshMode();
      if(!el||!spec)return;
      if(this.source()!==this.orbitSource){this.orbitSource=this.source();this.orbit={};}
      let dispose:(()=>void)|undefined,ended=false;
      this.ready.set(false);this.joined.set(0);
      cleanup(()=>{ended=true;dispose?.();});
      void import('./sculpture').then(module=>{
        if(!ended){dispose=module.display(el,spec,weathered,(n,count)=>{this.triangles.set(n);this.joined.set(count);},mode,this.orbit);this.ready.set(true);}
      }).catch(()=>this.error.set('Preview needs WebGL. You can still download the GLB.'));
    });
  }
  private reviewSteps:{id:string;check:boolean}[]=[];
  private owner=computed(()=>account()?.memberId||this.desktop.member()?.id);
  private stopped=signal<{owner:string;key:string;steps:{id:string;check:boolean}[];rows:Study[]}|null>(null);
  stopSummary=computed(()=>{
    const receipt=this.stopped();
    if(!receipt||receipt.owner!==this.owner()||receipt.key!==this.bench().projectKey())return;
    let agent=0,render=0,unsettled=false,unchecked=false;
    for(const step of receipt.steps){
      const row=receipt.rows.find(r=>r.id===step.id);
      if(!row||pending(row)){unsettled=true;continue;}
      if(row.status!=='ready')continue;
      const price=step.check?checkPrice:meshPrice;
      agent+=price.agent;render+=price.render;
      unchecked=!step.check&&!!row.parent;
    }
    return {agent,render,unsettled,unchecked};
  });
  dismissStop(){this.stopped.set(null);}
  stopReview(){
    const owner=this.owner();
    if(owner)this.stopped.set({owner,key:this.key(),steps:this.reviewSteps.slice(),rows:this.entries()});
    this.dialog().nativeElement.close();
  }
  private cancel(){
    this.orbit={};this.orbitSource='';
    this.phase.set('');this.meshMode.set('joined');this.rounds.set(1);this.retained.set('');this.weathered.set(false);this.generation++;this.loading.clear();clearTimeout(this.timer);this.entries.set([]);this.details.set({});
    this.selected.set('');this.side.set('');this.page.set(0);this.error.set('');this.busy.set(false);
  }
  close(){this.visibleDialog.set(false);this.cancel();this.prompt.set('');this.key.set('');}
  private lesson?:HTMLDialogElement;
  async showLesson(trigger:HTMLButtonElement){
    if(this.lesson?.open||document.querySelector('dialog:modal'))return;
    const dialog=document.createElement('dialog');
    dialog.setAttribute('aria-label','How Copper builds a prop');
    dialog.style.cssText='width:100%;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:var(--base);overflow:auto;overscroll-behavior:contain;scroll-padding-top:66px';
    const back=document.createElement('button');
    back.type='button';back.slot='back';
    back.textContent=this.dialog().nativeElement.open?'← Back to Concepts':'← Back to Studio';
    back.style.cssText='margin:0;padding:8px 10px;font-size:13px;min-height:42px;border-radius:9px;background:var(--raised);color:var(--copper)';
    back.addEventListener('click',()=>dialog.close());
    const host=document.createElement('div');
    const content=host.attachShadow({mode:'open'});
    const slot=document.createElement('slot');
    slot.name='back';
    content.append(slot,' Opening the saved example…');
    host.append(back);dialog.append(host);
    document.body.append(dialog);
    this.lesson=dialog;
    let dispose:(()=>void)|undefined;
    dialog.addEventListener('close',()=>{
      dispose?.();
      dialog.remove();
      if(this.lesson===dialog){
        this.lesson=undefined;
        if(trigger.isConnected)trigger.focus({preventScroll:true});
      }
    },{once:true});
    dialog.showModal();
    back.focus();
    try{
      const view=await import('./lesson/mount');
      if(dialog.open)dispose=view.mountLesson(content);
    }catch{
      content.replaceChildren(slot,' The example could not open. Close it and try again.');
    }
  }
  ngOnDestroy(){this.lesson?.close();this.cancel();}
  show(prompt=''){
    this.visibleDialog.set(true);
    this.refreshBalance();
    this.bench().frame.open('Concepts',this.dialog().nativeElement);
    const key=this.bench().projectKey();
    this.switch(this.bench().target()&&!this.bench().onDevice()?key:'',prompt);
    const run=this.generation;
    void this.bench().reloadProjects().then(()=>{
      if(run===this.generation&&this.bench().target()&&!this.bench().onDevice()&&!this.key())this.switch(key,prompt);
    }).catch(()=>{if(run===this.generation)this.error.set('Could not refresh the project list.');});
  }
  switch(key:string,prompt=''){
    this.cancel();this.key.set(key);this.prompt.set(prompt);
    if(key)void this.refresh(!prompt);
  }
  private async task(work:()=>Promise<void>){
    if(this.busy())return;
    const run=this.generation;
    this.busy.set(true);this.error.set('');
    try{await work();}catch(e){if(run===this.generation)this.error.set(e instanceof Error?e.message:'Unable to load. Refresh to check saved work.');}
    finally{if(run===this.generation)this.busy.set(false);}
  }
  create(){
    void this.task(async()=>{
      const name=this.bench().title().trim(),key=this.bench().projectKey(),run=this.generation;
      if(key==='workshop')return;
      if(!name||this.projects().some(p=>p.name.toLowerCase()===name.toLowerCase()))throw Error('A project with this name already exists. Select it above or rename this project in Project settings.');
      const row=await this.bench().blank(name,key);
      if(run!==this.generation||this.bench().projectKey()!==key)return;
      this.switch(row.key,this.prompt());
    });
  }
  async refresh(select=false){
    const run=this.generation,request=++this.listing,selection=this.selection;
    const current=()=>run===this.generation&&request===this.listing;
    clearTimeout(this.timer);
    try{
      const data=await memberRequest({op:'gallery',key:this.key()});
      if(!current())return;
      const list:Study[]=data.items;
      if(this.error().startsWith('Could not check saved'))this.error.set('');
      const old=this.waiting();
      this.entries.set(list);
      const receipt=this.stopped();
      if(receipt&&this.stopSummary()&&receipt.key===this.key())this.stopped.set({...receipt,rows:list});
      const finished=old&&list.find(i=>i.id===old.id&&!pending(i));
      if(finished)this.refreshBalance();
      const first=finished?.status==='ready'?finished:select?list.find(i=>i.status==='ready'&&i.type!=='review'):undefined;
      if(first&&selection===this.selection){
        const target=first.type==='review'?first.sources[0]:first.id;
        const decision=list.find(e=>e.paired&&e.status==='ready'&&e.sources[0]===target);
        const parent=list.find(e=>e.id===target)?.parent;
        if(parent&&decision&&decision.winner!=='revision'){
          this.select(parent);this.retained.set(target);void this.loadVisible();
        }else this.select(target);
        if(finished?.type==='image'){this.prompt.set('');this.page.set(0);}
      }
      if(finished?.status==='failed')this.error.set(finished.error||'Generation stopped.');
      void this.loadVisible();
    }catch{if(current())this.error.set('Could not check saved work. Refresh the gallery before submitting again.');}
    if(current()&&this.waiting())this.timer=window.setTimeout(()=>this.refresh(),liveConnected()?30000:4000);
  }
  private loading=new Set<string>();
  private async loadVisible(){
    const run=this.generation;
    const ids=[this.selected(),this.side(),this.source(),this.check()?.id,this.decision()?.id,...this.visible().map(i=>i.id)];
    for(const id of ids){
      if(run!==this.generation)return;
      if(!id||this.details()[id]||this.loading.has(id))continue;
      this.loading.add(id);
      try{
        const data=await memberRequest({op:'artwork',key:this.key(),id});
        if(run!==this.generation)return;
        this.details.update(d=>({...d,[id]:data.image?{image:'data:image/jpeg;base64,'+data.image}:{result:data.result}}));
      }catch{if(run===this.generation)this.error.set('Could not open this version. Refresh to reload.');}
      finally{if(run===this.generation)this.loading.delete(id);}
      await new Promise(done=>setTimeout(done,560));
    }
  }
  paginate(delta:number){this.page.update(n=>n+delta);void this.loadVisible();}
  select(id:string){
    this.selection++;this.retained.set('');this.rounds.set(1);
    if(id!==this.selected())this.weathered.set(!!this.entries().find(e=>e.id===id)?.weathered);
    this.selected.set(id);this.side.set('');this.error.set('');void this.loadVisible();
  }
  related(id:string){return this.entries().filter(i=>i.type==='mesh'&&i.status==='ready'&&i.sources[0]===id);}
  approve(){
    void this.task(async()=>{
      const run=this.generation;
      const {item}=await memberRequest({op:'approveArt',key:this.key(),id:this.selected()});
      if(run!==this.generation)return;
      this.listing++;
      this.entries.update(list=>list.map(i=>i.id===item.id?item:i));
    });
  }
  submit(type:Study['type'],maximum=false){
    if(this.waiting()||this.quotes()[type].short)return;
    void this.task(async()=>{
      const run=this.generation,id=crypto.randomUUID(),key=this.key(),sources=[this.selected(),this.side()].filter(Boolean);
      const request={op:'generateArt',type,key,id,sources,...(maximum&&type!=='image'?{maximum:true}:{})};
      const extra=type==='image'?{prompt:this.prompt().trim()}:type==='mesh'?{}:{render:(await import('./sculpture')).evidence([this.mesh()!],this.weathered(),this.meshMode())};
      let item:Study;
      try{({item}=await memberRequest({...request,...extra}));}
      catch(e){if(run===this.generation)await this.refresh();throw e;}
      if(run!==this.generation)return;
      this.listing++;
      this.entries.update(list=>[item,...list.filter(e=>e.id!==id)]);
      this.timer=window.setTimeout(()=>this.refresh(),2200);
    });
  }
  rounds=signal(1);
  private balanceStale=signal(false);
  refreshBalance(){
    if(this.desktop.hasUsage)void this.desktop.syncUsage(true);
    else void refreshAccount()?.then(()=>this.balanceStale.set(false),()=>this.balanceStale.set(true));
  }
  quotes=computed(()=>{
    const u=this.balanceStale()||this.desktop.usageError()?undefined:account()?.usage??this.desktop.usage();
    const build=propPrice('approved',this.rounds()),refine=propPrice('mesh',this.rounds());
    return {
      image:estimate(u,artPrice),mesh:estimate(u,meshPrice),review:estimate(u,checkPrice),
      build:{...estimate(u,build),...build},refine:{...estimate(u,refine),...refine},
      unavailable:!u
    };
  });
  advice=computed(()=>{
    const current=this.current(),mesh=!!this.mesh(),winner=this.verdict()?.winner;
    return buildAdvice(current?.prompt||'',mesh,winner==='tie'||winner==='original',
      !!current&&!mesh&&this.related(current.id).length>0);
  });
  progress(job:Study){
    const seconds=Math.max(0,Math.floor((Date.now()-job.created)/1000));
    return (job.progress||(job.status==='queued'?'Queued':'Starting'))+' · '+Math.floor(seconds/60)+'m '+seconds%60+'s elapsed';
  }
  triangles=signal(0);
  phase=signal('');
  retained=signal('');
  decision=computed(()=>this.entries().find(e=>e.paired&&e.status==='ready'&&e.sources[0]===(this.retained()||this.selected())));
  verdict=computed(()=>this.details()[this.decision()?.id||'']?.result as Verdict|undefined);
  versions=computed(()=>this.related(this.source()).reverse());
  // Poll only this receipt. A closed gallery must never start another paid step.
  runLoop(checkOnly=false,build=false){
    const current=this.current(),mesh=this.mesh();
    if(!current||this.waiting()||this.busy())return;
    const quote=this.quotes();
    if(checkOnly?quote.review.short:quote.unavailable||(build?quote.build:quote.refine).short)return;
    if(build?(current.type!=='image'||!current.approved):(!mesh||!this.ready()))return;
    const key=this.key(),run=this.generation,total=this.rounds()===2?2:1;
    const mode=this.meshMode();
    const detail=checkOnly?!!current.weathered:this.weathered();
    const active=()=>run===this.generation&&this.visibleDialog()&&this.dialog().nativeElement.open;
    const ensure=()=>{if(!active())throw Error('Review closed.');};
    void this.task(async()=>{
      clearTimeout(this.timer);this.listing++;this.retained.set('');
      this.dismissStop();this.reviewSteps=[];
      this.phase.set('Rendering the current mesh…');
      const result=async(id:string)=>{
        ensure();
        const data=await memberRequest({op:'artwork',key,id});
        ensure();
        this.details.update(d=>({...d,[id]:{result:data.result}}));
        return data.result;
      };
      const step=async(type:'mesh'|'refine'|'judge',source:string,render?:string,feedback?:string,reverse?:string)=>{
        ensure();
        const id=crypto.randomUUID();
        this.reviewSteps.push({id,check:type==='judge'});
        const {item:queued}=await memberRequest({op:'generateArt',key,id,type,sources:[source],...(render?{render}:{}),...(reverse?{reverse}:{}),
          ...(type==='refine'?{weathered:detail}:{}),...(feedback?{feedback}:{})});
        ensure();
        if(queued)this.entries.update(list=>[queued,...list.filter(e=>e.id!==id)]);
        // Allow the queued worker to finish its full reasoning and settlement window.
        const until=Date.now()+575000;
        let delay=1600;
        while(Date.now()<until){
          await new Promise(done=>setTimeout(done,delay));
          ensure();delay=4000;
          const list:Study[]=(await memberRequest({op:'gallery',key})).items;
          ensure();this.entries.set(list);
          const item=list.find(e=>e.id===id);
          if(!item)throw Error('Review unavailable. Reopen the gallery to check saved work.');
          if(pending(item))continue;
          this.refreshBalance();
          if(item.status==='failed')throw Error(item.error||'Review stopped.');
          return {id,value:await result(id)};
        }
        throw Error('Review timed out. Refresh before trying again.');
      };
      try{
        const {evidence,comparisonEvidence}=await import('./sculpture');
        ensure();
        let previous=current.id,original=mesh,feedback=this.decision()?.id;
        if(build){
          this.phase.set('Building the first mesh from your approved art…');
          const created=await step('mesh',current.id);
          previous=created.id;original=created.value;
        }
        if(!original)throw Error('Could not open this mesh.');
        for(let round=1;round<=total;round++){
          const label='Round '+round+' of '+total+' · ';
          let id:string,candidate:Sculpture;
          if(checkOnly){
            if(!current.parent)throw Error('Choose a revision first.');
            previous=current.parent;original=await result(previous) as Sculpture;
            id=current.id;candidate=mesh!;
          }else{
            this.phase.set(label+'Checking clay views, then revising geometry and paint…');
            const res=await step('refine',previous,evidence([original],detail,mode),feedback);
            id=res.id;candidate=res.value;
          }
          this.phase.set(label+'Checking both viewing orders against the approved concept…');
          const {render,reverse}=comparisonEvidence(original,candidate,detail,mode);
          const vote=await step('judge',id,render,undefined,reverse);
          ensure();
          if(vote.value.winner!=='revision'){
            this.select(previous);this.weathered.set(detail);this.retained.set(id);return;
          }
          if(checkOnly||round===total){this.select(id);this.weathered.set(detail);return;}
          previous=id;original=candidate;feedback=vote.id;
        }
      }catch(error){
        if(active())await this.refresh(true);
        throw error;
      }finally{if(active())this.phase.set('');}
    });
  }
  saveImage(){
    const image=this.details()[this.selected()]!.image!;
    const bytes=Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0));
    downloadFile(new Blob([bytes],{type:'image/jpeg'}),'Copper-'+this.selected().slice(0,8)+'.jpg');
  }
  export(open=false){
    void this.task(async()=>{
      const run=this.generation,key=this.key();
      const spec=this.mesh()!,weathered=this.weathered(),name=spec.title.replace(/[^a-zA-Z0-9 _-]/g,'').trim().slice(0,60)||'Copper model';
      const blob=await (await import('./sculpture')).exportMesh(spec,weathered,this.meshMode());
      const file=new File([blob],name+(weathered?'-weathered':'')+'.glb',{type:blob.type});
      if(run!==this.generation||key!==this.bench().projectKey()||!this.dialog().nativeElement.open)return;
      if(open){this.inspect.emit({file,key});this.dialog().nativeElement.close();}
      else downloadFile(file,file.name);
    });
  }
}
