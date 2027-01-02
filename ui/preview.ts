import {readSamples,type Sound} from './audio-tools';

export function fraction(clientX:number,left:number,width:number) {
  return width>0 ? Math.min(1,Math.max(0,(clientX-left)/width)) : 0;
}

export type Progress={key:string;title:string;ratio:number;elapsed:number;duration:number;error?:string};

// A single transport for list auditions. Neither the comparison buffers nor
// their selection, pitch and mix settings participate in this playback path.
export class ClipPlayer {
  private context?:AudioContext;
  private request?:AbortController;
  private source?:AudioBufferSourceNode;
  private last?:{key:string|File;buffer:AudioBuffer};
  private frame=0;
  constructor(private report:(state:Progress|null)=>void,
              private read=readSamples,private create=()=>new AudioContext()){}

  async start(sound:Sound,point:number,finished?:(duration:number)=>void) {
    this.stop();
    const controller=this.request=new AbortController();
    const {signal}=controller;
    const {key,title}=sound;
    const ratio=Math.max(0,Math.min(1,point));
    this.report({key,title,ratio,elapsed:0,duration:0});
    try {
      const ctx=this.context??=this.create();
      // Resume on the user gesture, before the file or its metadata arrives.
      const identity=sound.file??sound.key;
      const [buffer]=await Promise.all([
        this.last?.key===identity ? this.last.buffer : this.read(sound,signal,ctx.sampleRate),
        ctx.resume()
      ]);
      if(signal.aborted)return;
      if(!buffer.length||!Number.isFinite(buffer.duration))throw Error('Empty audio');
      this.last={key:identity,buffer};
      const source=this.source=ctx.createBufferSource();
      source.buffer=buffer;
      source.connect(ctx.destination);
      const duration=buffer.duration;
      const start=Math.min(Math.floor(ratio*buffer.length),buffer.length-1)/buffer.sampleRate;
      const at=ctx.currentTime;
      source.onended=()=>{
        if(this.source!==source)return;
        this.stop();
        finished?.(duration);
      };
      source.start(at,start);
      const update=()=>{
        if(signal.aborted)return;
        const elapsed=Math.min(duration,start+Math.max(0,ctx.currentTime-at));
        this.report({key,title,elapsed,duration,ratio:elapsed/duration});
        this.frame=requestAnimationFrame(update);
      };
      update();
    }catch(error){
      if(signal.aborted)return;
      this.stop();
      this.report({key,title,ratio,elapsed:0,duration:0,error:error instanceof Error?error.message:'Playback unavailable'});
    }
  }

  stop(){
    this.request?.abort();this.request=undefined;
    if(this.frame)cancelAnimationFrame(this.frame);
    this.frame=0;
    if(this.source){
      this.source.onended=null;
      this.source.stop();this.source.disconnect();this.source=undefined;
    }
    this.report(null);
  }
  clear(){this.stop();this.last=undefined;}
  dispose(){this.clear();void this.context?.close();}
}
