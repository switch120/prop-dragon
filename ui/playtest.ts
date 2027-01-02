import {Component,computed,effect,ElementRef,input,output,signal,untracked,ViewChild} from '@angular/core';
import type {Frame,Mode,Progress,Proposal,commands} from '../api/sandbox-data';
import type {Asset} from './findings';
import {workshop} from './browser-library';
import {identity} from './hybrid-library';
import type {Viewer} from './art-tools';

async function rpc<T>(method:string,body:unknown):Promise<T>{
  const res=await fetch('/api/copper/sandbox/'+method,{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},
    body:JSON.stringify(body),keepalive:method==='stop',signal:AbortSignal.timeout(30000)});
  const data=await res.json();
  if(!res.ok)throw Error(typeof data.message==='string'?data.message:'Could not reach the local sandbox.');
  return data;
}
@Component({selector:'pd-playtest',templateUrl:'./playtest.html',styleUrl:'./playtest.css'})
export class Playtest{
  readonly desktop=!!window.dragon;
  project=input.required<string>();
  model=input.required<Asset>();
  viewer=input.required<Viewer|null>();
  placement=input.required<number>();
  pauseEditor=output<void>();
  @ViewChild('sheet',{static:true})sheet!:ElementRef<HTMLDialogElement>;
  eligible=computed(()=>!workshop&&/^[a-f0-9]{16}$/.test(this.project())&&/^[a-f0-9]{24}$/.test(this.model().id)&&this.model().path.toLowerCase().endsWith('.glb'));
  mode=signal<Mode|'model'>('model');
  plan=signal<Proposal|undefined>(undefined);
  stage=signal('');
  error=signal('');
  frame=signal<Frame|undefined>(undefined);
  warnings=signal(0);
  live=signal(false);
  pending=signal(false);
  listen=signal(false);
  duration=signal(0);
  private run='';
  private generation=0;
  private timer?:number;
  private ack=0;
  private audio?:AudioContext;
  private history:{key:string;action?:string;ticks?:number;after:number}[]=[];
  constructor(){
    effect(()=>{
      this.project();this.model().id;this.model().version;this.placement();this.viewer();
      untracked(()=>this.close());
    });
  }
  private target(){return {project:this.project(),asset:this.model().id,index:this.placement(),mode:this.mode()};}
  private problem(e:unknown){return e instanceof Error?e.message:'Desktop could not run the review.';}
  async open(mode:Mode){
    if(!this.eligible()||!this.viewer())return;
    this.close();
    this.pauseEditor.emit();
    const token=this.generation;
    this.mode.set(mode);
    this.sheet.nativeElement.showModal();
    this.stage.set('Checking the model and installed suite…');
    try{
      const [p,hash]=await Promise.all([rpc<Proposal>('plan',this.target()),identity(this.viewer()!.sourceBytes())]);
      if(token!==this.generation)return;
      if(p.source!==hash)throw Error('The game model has changed. Rescan the project.');
      this.plan.set(p);this.stage.set('');
    }catch(e){if(token===this.generation)this.error.set(this.problem(e));}
  }
  async start(){
    const p=this.plan();
    if(!p||this.live())return;
    const token=this.generation;
    this.error.set('');this.live.set(true);this.stage.set('Preparing the disposable copy…');
    try{
      const {id}=await rpc<{id:string}>('start',{...this.target(),source:p.source,revision:p.revision,suite:p.suite,scenario:p.scenario,confirm:true});
      if(token!==this.generation){void this.stop(id);return;}
      this.run=id;
      void this.poll(token);
    }catch(e){if(token===this.generation){this.live.set(false);this.error.set(this.problem(e));}}
  }
  private async poll(token:number){
    try{
      const s=await rpc<Progress>('status',{id:this.run,after:this.frame()?.seq??0});
      if(token!==this.generation)return;
      if(s.failed||s.phase==='Closed')throw Error(s.failed||'Sandbox ended.');
      this.stage.set(s.phase);this.warnings.set(s.warnings);
      if(s.frame){
        this.frame.set(s.frame);
        if(s.frame.ack>=this.ack)this.pending.set(false);
        if(this.listen())this.playAudio(s.frame);
      }
      this.timer=window.setTimeout(()=>void this.poll(token),this.frame()?140:700);
    }catch(e){
      if(token!==this.generation)return;
      this.error.set(this.problem(e));this.stage.set('Stopped');this.pending.set(true);
      void this.stop(this.run);this.run='';
    }
  }
  async send(key:typeof commands[number],index?:number){
    if(!this.run||this.pending())return;
    const token=this.generation;
    this.pending.set(true);this.ack=Infinity;
    const ticks=key==='action'&&!this.plan()?.scenario?this.duration()||undefined:undefined;
    const after=this.frame()?.seq??0;
    try{
      const {ack}=await rpc<{ack:number}>('command',{id:this.run,key,index,ticks});
      if(token!==this.generation)return;
      this.ack=ack;
      if((this.frame()?.ack??0)>=ack)this.pending.set(false);
      const item=index===undefined?undefined:this.plan()?.actions[index];
      this.history.push({key,after,action:item?.name,ticks:ticks??item?.ticks});
    }catch(e){if(token===this.generation){this.error.set(this.problem(e));this.pending.set(false);}}
  }
  sound(){
    if(!this.audio)this.audio=new AudioContext();
    this.listen.update(v=>!v);
    if(this.listen())void this.audio.resume();else void this.audio.suspend();
  }
  private playAudio(f:Frame){
    if(!this.audio||!f.audio||!f.rate)return;
    const data=Uint8Array.from(atob(f.audio),b=>b.charCodeAt(0));
    if(!data.length||data.length%8!==0)return;
    const interleaved=new Float32Array(data.buffer);
    const buf=this.audio.createBuffer(2,data.length/8,f.rate);
    for(let i=0;i<2;i++){
      const out=buf.getChannelData(i);
      for(let j=0;j<out.length;j++)out[j]=Math.max(-1,Math.min(1,interleaved[2*j+i]||0))*.3;
    }
    const source=this.audio.createBufferSource();
    source.buffer=buf;source.connect(this.audio.destination);source.start();
  }
  receipt(){
    const {seq,detail,visible}=this.frame()!;
    const json=JSON.stringify({format:'copper-run-1',plan:this.plan(),commands:this.history,seq,detail,visible,warnings:this.warnings()},null,2);
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    a.download='Copper-'+this.mode()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  private async stop(id:string){try{await rpc('stop',{id});}catch{/* The service also expires idle sessions. */}}
  close(){
    this.generation++;
    window.clearTimeout(this.timer);
    if(this.run)void this.stop(this.run);
    this.run='';this.ack=0;this.history=[];
    void this.audio?.close();this.audio=undefined;this.listen.set(false);
    this.plan.set(undefined);this.frame.set(undefined);this.pending.set(false);this.live.set(false);
    this.duration.set(0);this.warnings.set(0);this.error.set('');this.mode.set('model');
    this.sheet?.nativeElement.close();
  }
  ngOnDestroy(){this.close();}
}
