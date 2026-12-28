import type {MotionEvent} from '../api/motion-data';
import type {Sound} from './audio-tools';

// Only trusted project handles and local Studio recordings supply audio URLs.
export class CuePlayer{
  private voices=new Set<HTMLAudioElement>();
  private urls=new Map<File,string>();
  stop(){
    for(const a of this.voices){a.pause();a.removeAttribute('src');a.load();}
    this.voices.clear();
  }
  dispose(){this.stop();for(const u of this.urls.values())URL.revokeObjectURL(u);this.urls.clear();}
  play(event:MotionEvent,sound:Sound|undefined,notify:(message:string)=>void){
    if(event.stop){this.stop();return;}
    if(!event.cue)return;
    let url=sound?.url;
    if(sound?.file){
      if(!this.urls.has(sound.file))this.urls.set(sound.file,URL.createObjectURL(sound.file));
      url=this.urls.get(sound.file);
    }
    if(!url){notify('No unique recording for '+event.name);return;}
    if(this.voices.size>=12)return;
    const a=new Audio(url);
    a.volume=.35;a.playbackRate=event.rate??1;a.preservesPitch=false;
    if(event.offset)a.currentTime=event.offset;
    this.voices.add(a);a.onended=()=>this.voices.delete(a);
    void a.play().catch(()=>{if(this.voices.delete(a))notify('Could not play '+event.name);});
  }
}
