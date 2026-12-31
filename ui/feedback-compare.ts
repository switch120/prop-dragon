import {Icon} from './icon';
import {compareWaves} from './feedback-wave';
import {Component,ElementRef,input,output,signal,viewChild} from '@angular/core';
import type {Feedback} from './feedback';
import type {flightPreview} from './flight-preview';

export type Decision='pending'|'approved'|'rejected';
export type Preview={token:string;key:string;decision:Decision;info:{digest:string;source:string;summary:string;
  profile?:{held:number;air:number;y:number}}};
export async function digest(data:ArrayBuffer|Uint8Array<ArrayBuffer>){
  const bytes=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}

@Component({selector:'pd-feedback-compare',imports:[Icon],styleUrls:['./feedback-panel.css','./feedback-compare.css'],templateUrl:'./feedback-compare.html'})
export class FeedbackCompare{
  row=input.required<Feedback>();
  preview=input.required<Preview>();
  base=input.required<string>();
  busy=input(false);
  blocked=input(false);
  applied=input(false);
  restored=input(false);
  next=input(false);
  decide=output<Decision>();
  canvas=viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  viewer?:Awaited<ReturnType<typeof flightPreview>>;
  playing=signal(false);
  ready=signal(false);
  failure=signal(false);
  scale=signal(1);
  waves=signal<ReturnType<typeof compareWaves>|null>(null);
  cursor=signal(0);
  pair=signal(false);
  private urls:string[]=[];
  private gap?:ReturnType<typeof setTimeout>;
  private audioFrame=0;
  sound=signal(-1);
  ms=signal(0);
  private audio?:HTMLAudioElement;
  private frame=0;
  private stop=new AbortController();
  async ngAfterViewInit(){
    const p=this.preview(),signal=this.stop.signal;
    try{
      const bytes=await Promise.all(['original','candidate'].map(async (side,i)=>{
        const r=await fetch(this.base()+'/'+p.token+'/'+side,{signal});
        if(!r.ok)throw Error();
        const data=await r.arrayBuffer();
        if(await digest(data)!==(i?p.info.digest:p.info.source))throw Error();
        return data;
      }));
      if(signal.aborted)return;
      if(p.info.profile){
        const canvas=this.canvas()!.nativeElement;
        const {flightPreview}=await import('./flight-preview');
        if(signal.aborted)return;
        this.viewer=await flightPreview(canvas,bytes,p.info.profile);
        if(signal.aborted)return this.viewer.dispose();
        this.seek(0);
      }else{
        this.waves.set(compareWaves(bytes[0],bytes[1]));
        this.urls=bytes.map(b=>URL.createObjectURL(new Blob([b],{type:'audio/wav'})));
      }
      this.ready.set(true);
    }catch{this.failure.set(true);}
  }
  stopSound(){
    clearTimeout(this.gap);
    cancelAnimationFrame(this.audioFrame);
    this.audio?.pause();this.audio=undefined;
    this.sound.set(-1);this.pair.set(false);this.cursor.set(0);
  }
  listen(index:number,both=false){
    const stop=both?this.pair():this.sound()===index;
    this.stopSound();
    if(stop)return;
    this.pair.set(both);
    this.play(index);
  }
  private play(index:number){
    this.sound.set(index);
    const audio=this.audio=new Audio(this.urls[index]);
    const track=()=>{
      if(this.audio!==audio)return;
      this.cursor.set(audio.currentTime/this.waves()!.duration);
      this.audioFrame=requestAnimationFrame(track);
    };
    audio.onended=()=>{
      if(this.audio!==audio)return;
      cancelAnimationFrame(this.audioFrame);
      if(this.pair()&&index===0){
        this.cursor.set(0);this.sound.set(-1);
        this.gap=setTimeout(()=>this.play(1),400);
      }else this.stopSound();
    };
    audio.play().then(track).catch(()=>{
      if(audio!==this.audio)return;
      this.stopSound();this.failure.set(true);this.ready.set(false);
    });
  }
  seek(ms:number){
    this.ms.set(ms);
    if(this.viewer)this.scale.set(this.viewer.seek(ms));
  }
  get end(){return Math.max(500,this.viewer?.duration??0);}
  scrub(ms:number){
    if(this.playing())this.toggle();
    this.seek(Math.max(0,Math.min(this.end,ms)));
  }
  toggle(){
    if(this.playing()){cancelAnimationFrame(this.frame);this.playing.set(false);return;}
    this.playing.set(true);
    const start=performance.now()-this.ms()*4;
    const draw=(now:number)=>{this.seek(Math.max(0,Math.floor((now-start)/4)%(this.end+1)));this.frame=requestAnimationFrame(draw);};
    this.frame=requestAnimationFrame(draw);
  }
  ngOnDestroy(){
    this.stop.abort();this.stopSound();this.urls.forEach(url=>URL.revokeObjectURL(url));
    cancelAnimationFrame(this.frame);this.viewer?.dispose();
  }
}
