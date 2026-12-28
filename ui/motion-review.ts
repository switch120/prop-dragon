import {type MatchedPair,verifyPair} from './hybrid-library';
import {reportSummary} from '../api/hybrid-review';
import {CuePlayer} from './cue-player';
import {cueBank,tracedEvent} from './hybrid-data';
import {Component,ElementRef,ViewChild,computed,effect,input,output,signal,untracked} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import type {Viewer} from './art-tools';
import {type Sound,projectSound} from './audio-tools';
import type {Asset} from './findings';
import type {Comparison,motionStage} from './motion-stage';
import {maxPacket,type MotionEvent} from '../api/motion-data';

@Component({selector:'pd-motion-review',imports:[DecimalPipe],templateUrl:'./motion-review.html',styleUrl:'./motion-review.css'})
export class MotionReview{
  paired=input<MatchedPair>();
  model=input.required<Asset>();
  viewer=input.required<Viewer|null>();
  project=input.required<string>();
  assets=input.required<Asset[]>();
  local=input<Sound[]>();
  pauseEditor=output<void>();
  discuss=output<string>();
  discussComparison(){
    const r=this.comparison(),s=this.stage();
    if(!r||!s)return;
    const scope=r.capture?.coverage==='rig'?'captured rig and parts':r.capture?.coverage==='body'?'body only':r.bake?'transform keys':'separate candidate file';
    const cues=s.choices.reduce((n,c)=>n+c.events.filter(e=>e.cue).length,0);
    // Numbers and fixed categories only. No source code, filenames, raw
    // poses or strings from the imported package enter the chat draft.
    const best=r.checks?.best;
    const summary=[
      'Review this proposed GLB migration ('+scope+').',
      s.choices.length+' actions, '+s.joints+' candidate joints and '+cues+' cue markers.',
      'Source '+r.source.byteLength+' bytes, candidate '+r.bytes.byteLength+' bytes.',
      r.bake?'Keys reduced from '+r.bake.inputKeys+' to '+r.bake.outputKeys+'.':'',
      best?'Best import over '+best.samples+' poses at '+best.hz+' Hz, optimizer '+(best.optimizer?'on':'off')+', track pruning '+(best.prune?'on':'off')+'. Peak joint offset '+best.jointMM.toFixed(4)+' mm. Visibility differences '+best.misses+'.':'',
      this.paired()?reportSummary(this.paired()!.report):r.checks?.summary??'No game benchmark.',
      'Which behavior should stay in Godot, which clips can be shared, and what would you verify before changing code?'
    ].filter(Boolean).join(' ');
    this.close();this.discuss.emit(summary);
  }
  @ViewChild('review',{static:true})dialog!:ElementRef<HTMLDialogElement>;
  @ViewChild('surface',{static:true})canvas!:ElementRef<HTMLCanvasElement>;
  installed=signal(false);
  stage=signal<Awaited<ReturnType<typeof motionStage>>|null>(null);
  active=signal(0);
  choice=computed(()=>this.stage()?.choices[this.active()]);
  comparison=signal<Comparison|null>(null);
  time=signal(0);
  speed=signal(.5);
  playing=signal(false);
  bones=signal(false);
  status=signal('');
  delta=signal('');
  sound=signal(false);
  soundStatus=signal('');
  private player=new CuePlayer();
  private sounds=computed(()=>this.local()??this.assets().filter(a=>a.kind==='sound').map(a=>projectSound(this.project(),a)));
  available=computed(()=>cueBank(this.model(),this.sounds()));
  private routes=computed(()=>new Map(this.paired()?.model.routes?.map(r=>[r.cue,r])));
  endpoint=computed(()=>{
    if(this.paired())return '';
    const p=this.project(),id=this.model().id;
    return this.local()===undefined&&/^[0-9a-f]{16}$/.test(p)&&/^[0-9a-f]{24}$/.test(id)?
      '/api/projects/'+p+'/assets/'+id+'/motion':'';
  });
  private task?:AbortController;
  private animation=0;
  constructor(){
    effect(cleanup=>{
      const url=this.endpoint(),viewer=this.viewer();
      this.model().version;this.paired();
      this.installed.set(false);
      const controller=new AbortController();
      if(url&&viewer)void fetch(url,{method:'HEAD',signal:controller.signal}).then(r=>{
        if(!controller.signal.aborted&&r.ok&&r.headers.get('content-type')==='application/octet-stream')this.installed.set(true);
      }).catch(()=>{});
      cleanup(()=>{controller.abort();untracked(()=>this.close());});
    });
  }
  async open(file?:File){
    const v=this.viewer();if(!v)return;
    this.close();
    this.pauseEditor.emit();
    const task=this.task=new AbortController(),signal=task.signal;
    this.dialog.nativeElement.showModal();
    this.status.set('Preparing both views…');
    try{
      const {unpackMotion,bakeMotion,importChecks}=await import('./motion-bake');
      const source=v.sourceBytes(),paired=this.paired();
      let result:Comparison;
      if(file&&file.size>maxPacket)throw Error('Choose a file under 160 MiB.');
      if(file&&/\.glb$/i.test(file.name)){
        result={source,bytes:await file.arrayBuffer()};
        if(paired)await verifyPair(paired,source,result.bytes);
      }else{
        let packet:ArrayBuffer|undefined;
        if(file)packet=await file.arrayBuffer();
        else if(this.installed()){
          const response=await fetch(this.endpoint(),{signal});
          if(!response.ok||Number(response.headers.get('content-length'))>maxPacket)throw Error('Capture unavailable. Reopen the model or choose a local capture.');
          packet=await response.arrayBuffer();
        }
        const parsed=packet?await unpackMotion(source,packet):undefined;
        signal.throwIfAborted();
        const capture=parsed?.capture;
        const bake=bakeMotion(parsed?.rig??source,capture?.actions??this.model().gameLinks?.takes??[],capture?.mount);
        result={source,bytes:bake.bytes,bake,capture,checks:await importChecks(bake.bytes,capture?.checks,capture?.revision)};
      }
      signal.throwIfAborted();
      const {motionStage}=await import('./motion-stage');
      signal.throwIfAborted();
      const stage=await motionStage(this.canvas.nativeElement,result,signal);
      if(signal.aborted){stage.dispose();return;}
      if(paired&&stage.choices.length!==paired.model.clips){stage.dispose();throw Error('Library clip count disagrees with this report.');}
      this.stage.set(stage);this.comparison.set(result);
      this.status.set('');this.choose(0);
    }catch(error){
      if(!signal.aborted)this.status.set(error instanceof Error?error.message:'Unable to read this motion file.');
    }
  }
  close(){
    this.task?.abort();this.task=undefined;this.pause();
    this.dialog?.nativeElement.close();
    this.stage()?.dispose();this.stage.set(null);this.comparison.set(null);
    this.sound.set(false);this.bones.set(false);this.soundStatus.set('');this.delta.set('');
    this.player.dispose();
  }
  ngOnDestroy(){this.close();}
  choose(index:number){this.pause();this.active.set(index);this.soundStatus.set('');this.render(0);}
  private render(t:number){
    this.time.set(t);this.delta.set(this.stage()?.seek(this.active(),t)??'');
  }
  private quiet(){this.player.stop();}
  pause(){this.playing.set(false);cancelAnimationFrame(this.animation);this.quiet();}
  seek(t:number){this.pause();this.render(t);}
  step(direction:number){
    const c=this.choice();if(!c)return;
    const t=this.time(),epsilon=1e-6;
    const next=direction>0?c.times.find(x=>x>t+epsilon):c.times.findLast(x=>x<t-epsilon);
    this.seek(next??Math.max(0,Math.min(c.duration,t+direction/60)));
  }
  toggleSound(){this.quiet();this.sound.update(v=>!v);this.soundStatus.set('');}
  cue(event:MotionEvent){
    if(!this.sound())return;
    const observed=tracedEvent(event,this.active(),this.paired()?.model.events,this.sounds());
    if(observed){this.player.playEvent(observed,message=>this.soundStatus.set(message));return;}
    const key=event.cue??'',route=this.routes().get(key);
    if(this.paired()?.model.routes&&!route&&!event.stop)return;
    // The report never supplies a playable URL. Resolve only existing project files.
    const sound=route?this.sounds().find(s=>s.cue?.path===route.path):this.available()(key).sound;
    this.player.play(route?{...event,rate:route.rate,offset:route.offset??event.offset}:event,sound,message=>this.soundStatus.set(message));
  }
  play(){
    if(this.playing()){this.pause();return;}
    const c=this.choice();if(!c?.duration)return;
    this.quiet();
    if(this.time()>=c.duration-1e-6)this.render(0);
    this.playing.set(true);
    let last=performance.now();
    for(const e of c.events)if(Math.abs(e.time-this.time())<=1e-6)this.cue(e);
    const tick=(now:number)=>{
      const prev=this.time(),t=Math.min(c.duration,prev+Math.max(0,now-last)*this.speed()/1000);
      last=now;
      for(const e of c.events)if(e.time>prev+1e-6&&e.time<=t+1e-6)this.cue(e);
      this.render(t);
      if(t<c.duration)this.animation=requestAnimationFrame(tick);else this.playing.set(false);
    };
    this.animation=requestAnimationFrame(tick);
  }
  save(){
    const c=this.comparison();if(!c?.bake)return;
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([c.bytes],{type:'model/gltf-binary'}));
    a.download=this.model().name.replace(/\.glb$/i,'')+'-copper.glb';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
}
