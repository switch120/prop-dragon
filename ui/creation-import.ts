import {Component,computed,effect,ElementRef,inject,input,output,signal,untracked,viewChild} from '@angular/core';
import {Desktop} from './desktop';
import {Icon} from './icon';
import {renderAsset} from './viewport';

type Mode='files'|'place'|'replace';
type Transform={position?:number[];rotation?:number[];scale?:number};
type Target=Transform&{mode?:Mode;scene?:string;node?:string};
type Ticket=Target&{id:string;intent:string;creation:string;revision?:number};
type Placement={id:string;model:string;mode:Mode;scene?:string;node?:string};
type Plan=Placement&{digest:string;source:string;files:{path:string;before:string|null;after:string;diff:string}[]};
type Scene={path:string;nodes:{path:string;place:boolean;replace:boolean;scripted:boolean;type:string}[]};
type Source={name:string;revision:number;bytes:Uint8Array};
export type Transfer={file:File;title:string;key:string;version:number;action:'save'|'import'};
export type ImportRequest={action:'status'|'inspect';project:string}|{action:'dismiss'|'undo'|'apply';project:string;id:string}|
  ({action:'save'}&Source)|({action:'plan';project:string;request?:string}&Source&Target);
export type ImportReply={requests?:Ticket[];last?:Placement|null;scenes?:Scene[];truncated?:boolean;plan?:Plan;
  cancelled?:boolean;installed?:Placement;undone?:Placement;notice?:string;saved?:string};

@Component({selector:'pd-creation-import',imports:[Icon],templateUrl:'./creation-import.html',styleUrl:'./creation-import.css'})
export class CreationImport {
  project=input.required<string>();scope=input.required<string>();title=input.required<string>();
  discuss=output<{text:string;project:string;done:(error?:string)=>void}>();
  changed=output<void>();filter=output<string>();
  private api=inject(Desktop).api?.creationImport;
  enabled=computed(()=>!!this.project()&&!!this.api);
  dialog=viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  requests=signal<Ticket[]>([]);ticket=signal<Ticket|null>(null);
  last=signal<Placement|null>(null);result=signal<Placement|null>(null);
  selection=signal<Transfer|null>(null);
  busy=signal('');problem=signal('');notice=signal('');inboxError=signal('');
  scenes=signal<Scene[]>([]);limited=signal(false);
  mode=signal<Mode|''>('');scene=signal('');node=signal('');
  matches=computed(()=>this.scenes().find(row=>row.path===this.scene())?.nodes.filter(n=>this.mode()==='replace'?n.replace:n.place)??[]);
  target=computed(()=>this.matches().find(n=>n.path===this.node()));
  plan=signal<Plan|null>(null);preview=signal('');
  paused=signal(false);
  intent=signal('');position=[0,0,0];rotation=[0,0,0];scale=1;
  private epoch=0;private polling=0;
  private editor=viewChild<ElementRef<HTMLElement>>('modelView');
  private scopeKey=computed(()=>JSON.stringify([this.scope(),this.project()]));
  constructor(){
    effect(cleanup=>{
      this.scopeKey();
      untracked(()=>{
        this.epoch++;this.close();this.requests.set([]);this.ticket.set(null);this.last.set(null);
        this.inboxError.set('');this.notice.set('');this.busy.set('');
        if(this.enabled()){
          const poll=()=>{if(!document.hidden&&!this.busy())void this.refresh();};
          poll();
          const t=window.setInterval(poll,8000);window.addEventListener('focus',poll);
          cleanup(()=>{clearInterval(t);window.removeEventListener('focus',poll);});
        }
      });
    });
    effect(cleanup=>{
      const host=this.editor()?.nativeElement,model=this.selection();
      if(!host||!model||!this.plan())return;
      const controller=new AbortController(),url=URL.createObjectURL(model.file);
      this.preview.set('Loading model…');
      void renderAsset(host,url,controller.signal).then(view=>{
        if(!controller.signal.aborted)this.preview.set(view.stats.meshes+' meshes · Model preview');
      }).catch(()=>{if(!controller.signal.aborted)this.preview.set('Preview unavailable. Inspect the model in Studio.');});
      cleanup(()=>{controller.abort();URL.revokeObjectURL(url);});
    });
  }
  private async call(arg:ImportRequest){
    const result=await this.api!(arg);
    if(result.error||!result.value)throw Error(result.error||'Could not complete that action.');
    return result.value;
  }
  async refresh(){
    if(!this.enabled())return;
    const seq=++this.polling,epoch=this.epoch;
    try{
      const data=await this.call({action:'status',project:this.project()});
      if(seq!==this.polling||epoch!==this.epoch)return;
      this.requests.set(data.requests||[]);this.last.set(data.last||null);this.inboxError.set('');
      if((!this.selection()||this.paused())&&this.ticket()&&!this.requests().some(x=>x.id===this.ticket()?.id))this.choose(null);
    }catch(e){if(seq===this.polling&&epoch===this.epoch)this.inboxError.set((e as Error).message);}
  }
  private async task(label:string,work:(current:()=>boolean)=>Promise<void>){
    if(this.busy())return;
    const epoch=this.epoch,scope=this.scopeKey();
    const current=()=>epoch===this.epoch&&scope===this.scopeKey();
    this.busy.set(label);this.problem.set('');this.notice.set('');
    try{await work(current);}catch(e){if(current())this.problem.set((e as Error).message);}
    finally{if(current())this.busy.set('');}
  }
  choose(ticket:Ticket|null){
    if(this.paused()&&ticket?.id!==this.ticket()?.id)this.close();
    this.ticket.set(ticket);this.filter.emit(ticket?.creation??'');this.problem.set('');
  }
  dismiss(ticket:Ticket){
    void this.task('Dismissing…',async current=>{
      await this.call({action:'dismiss',project:this.project(),id:ticket.id});
      if(current()){if(this.ticket()?.id===ticket.id)this.choose(null);await this.refresh();}
    });
  }
  private async source(input:Transfer){
    if(input.file.size>128*1024*1024)throw Error('Choose a GLB under 128 MiB.');
    return {name:input.title,revision:input.version,bytes:new Uint8Array(await input.file.arrayBuffer())};
  }
  transfer(input:Transfer,fromLibrary=false){
    if(this.busy())return;
    if(input.action==='save'){
      void this.task('Preparing model…',async current=>{
        const data=await this.source(input);
        if(!current())return;
        const reply=await this.call({action:'save',...data});
        if(current()&&reply.saved)this.notice.set('Saved '+reply.saved+'. In another project, add it from the Asset library.');
      });return;
    }
    if(!this.enabled())return;
    if(fromLibrary&&this.ticket())this.choose(null);
    const ticket=this.ticket();
    if(ticket&&(ticket.creation.toLowerCase()!==input.title.trim().toLowerCase()||
      ticket.revision!==undefined&&input.version!==ticket.revision)){
      this.problem.set('This request is for '+ticket.creation+(ticket.revision?' v'+ticket.revision:'')+'. Select that model or leave the request to start a separate import.');return;
    }
    this.paused.set(false);this.selection.set(input);this.scenes.set([]);this.plan.set(null);this.result.set(null);this.problem.set('');
    this.intent.set(ticket?.intent||'');this.position=ticket?.position?.slice()||[0,0,0];
    this.rotation=ticket?.rotation?.slice()||[0,0,0];this.scale=ticket?.scale??1;
    this.mode.set(ticket?.mode??(ticket?.scene?'place':''));
    this.scene.set(ticket?.scene||'');this.node.set(ticket?.node||'');
    this.dialog().nativeElement.showModal();
    void this.task('Checking saved scenes…',async current=>{
      const data=await this.call({project:this.project(),action:'inspect'});
      if(!current())return;
      this.scenes.set(data.scenes??[]);this.limited.set(!!data.truncated);
      if(ticket?.scene&&!this.scenes().some(s=>s.path===ticket.scene)||ticket?.node&&!this.target()){
        this.problem.set('The requested scene or node is unavailable. Choose another saved target or discuss the integration with Copper.');
      }
    });
  }
  changeMode(mode:Mode){
    if(mode===this.mode())return;
    this.mode.set(mode);this.node.set('');this.problem.set('');
  }
  numeric(v:string){return v.trim()?Number(v):NaN;}
  review(){
    const model=this.selection(),mode=this.mode();
    if(!model||!mode)return;
    void this.task('Checking model and destination…',async current=>{
      if(mode!=='files'&&!this.target())throw Error('Choose a scene and node for this placement.');
      if(mode==='place'&&![...this.position,...this.rotation,this.scale].every(Number.isFinite))throw Error('Enter a number for each transform.');
      const source=await this.source(model);
      if(!current())return;
      const reply=await this.call({action:'plan',project:this.project(),mode,...source,
        ...(this.ticket()?{request:this.ticket()!.id}:{}),
        ...(mode!=='files'?{scene:this.scene(),node:this.node()}:{}),
        ...(mode==='place'?{position:this.position,rotation:this.rotation,scale:this.scale}:{})});
      if(current()&&reply.plan){this.plan.set(reply.plan);this.dialog().nativeElement.querySelector('.content')?.scrollTo(0,0);}
    });
  }
  apply(){
    const plan=this.plan();if(!plan)return;
    void this.task('Waiting for Desktop confirmation…',async current=>{
      const reply=await this.call({project:this.project(),action:'apply',id:plan.id});
      if(!current()||reply.cancelled||!reply.installed)return;
      this.plan.set(null);this.result.set(reply.installed);this.notice.set(reply.notice||'');
      this.choose(null);this.last.set(reply.installed);this.changed.emit();await this.refresh();
    });
  }
  undo(){
    const last=this.last();if(!last)return;
    void this.task('Checking the last import…',async current=>{
      const reply=await this.call({project:this.project(),action:'undo',id:last.id});
      if(!current()||!reply.undone)return;
      this.last.set(null);this.close();this.notice.set('Undid the import of '+last.model+'.');
      this.changed.emit();await this.refresh();
    });
  }
  chat(){
    const item=this.selection();if(!item)return;
    const target=this.scene()&&this.mode()!=='files'?' Target scene res://'+this.scene()+(this.node()?' · node '+this.node():'')+'.':'';
    const source=item.key.startsWith('library:')?'the Asset library':'My Creations';
    const text='Help me integrate '+item.title+' (v'+item.version+', '+item.file.name+') in '+this.title()+'.'+target+
      ' '+this.intent().trim()+' The model is in '+source+'. Plan the integration and checks before editing. Do not assume the model is installed.';
    this.discuss.emit({text,project:this.project(),done:error=>{if(error)this.problem.set(error);else {this.paused.set(true);this.dialog().nativeElement.close();}}});
  }
  resume(){
    if(!this.paused()||!this.selection())return;
    this.paused.set(false);this.dialog().nativeElement.showModal();
  }
  close(){
    this.paused.set(false);
    this.dialog().nativeElement.close();this.selection.set(null);this.plan.set(null);this.result.set(null);
    this.scenes.set([]);this.problem.set('');
  }
}
