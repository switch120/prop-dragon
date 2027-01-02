import {formatName,type WaveFormat} from '../api/wav';
import {Component,computed,ElementRef,OnDestroy,input,output,signal,viewChild} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {Icon} from './icon';
import {type Sound,peaks} from './audio-tools';
import {type Edit,type Preset,takeFrames,editTake,envelope,findSteps,presets,synthesize,takeRate,untouched,waveFile} from './takes';

type Draft = {
  id:number; name:string; source:string; pcm:Float32Array; shape:number[]; edit:Edit;
  provenance:Record<string,unknown>;
};
const maxTakes=24, maxDuration=60, sessionFrames=takeRate*240;
const title=(s:string)=>s.trim().slice(0,80)||'Untitled take';

@Component({
  selector:'gam-add-sound',imports:[DecimalPipe,Icon],
  templateUrl:'./add-sound.html',styleUrl:'./add-sound.css'
})
export class AddSound implements OnDestroy {
  private sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  context=input(false);
  target=input<WaveFormat>();
  formatName=formatName;
  compatible=computed(()=>{
    const f=this.target();
    return !!f&&f.pcm&&f.channels===1&&f.bits===16&&f.rate>=8000&&f.rate<=96000;
  });
  outputRate=computed(()=>this.compatible()?this.target()!.rate:takeRate);
  added=output<Sound[]>();
  readonly tabs=['Record','Import','Synthesize'];
  readonly presets=presets;
  readonly rate=takeRate;
  readonly maxTakes=maxTakes;
  tab=signal('Record');
  preset=signal<Preset>('Wood step');
  pitch=signal(0);
  seconds=signal(0.5);
  drafts=signal<Draft[]>([]);
  // A saved take stays editable. A subsequent edit creates a new draft object.
  private rendered=new WeakMap<Sound,Draft>();
  private saved=new WeakSet<Draft>();
  markSaved(sound:Sound){
    const draft=this.rendered.get(sound);
    if(draft)this.saved.add(draft);
  }
  hasUnsaved(){return this.drafts().some(d=>!this.saved.has(d));}
  private available=computed(()=>sessionFrames-this.drafts().reduce((sum,t)=>sum+t.pcm.length,0));
  recordSeconds=computed(()=>Math.min(maxDuration,Math.floor(this.available()/takeRate)));
  selected=signal(0);
  current=computed(()=>this.drafts().find(d=>d.id===this.selected()));
  sourceWave=computed(()=>this.current()?.pcm);
  shape=computed(()=>{const pcm=this.sourceWave();return pcm?peaks(pcm):[];});
  result=computed(()=>{const d=this.current();return d?editTake(d.pcm,d.edit):null;});
  levels=computed(()=>{
    const data=this.result();
    let peak=0;
    if(data)for(const x of data)peak=Math.max(peak,Math.abs(x));
    return peak ? (20*Math.log10(peak)).toFixed(1)+' dBFS' : 'Silent';
  });
  busy=signal('');
  recording=signal(false);
  locked=computed(()=>!!this.busy()||this.recording());
  elapsed=signal(0);
  meter=signal(0);
  live=signal<number[]>([]);
  warning=signal('');
  note=signal('');
  devices=signal<MediaDeviceInfo[]>([]);
  device=signal('');
  playing=signal(false);
  progress=signal(0);
  private engine?:AudioContext;
  private preview?:AudioBufferSourceNode;
  private input?:MediaStream;
  private recorder?:MediaRecorder;
  private feed?:MediaStreamAudioSourceNode;
  private timer?:ReturnType<typeof setTimeout>;
  private frame=0;
  private ticket=0;
  private next=0;
  private seed=0;

  open(){
    this.resetMessage();
    this.sheet().nativeElement.showModal();
  }
  openPreset(preset:Preset){
    this.tab.set('Synthesize');this.preset.set(preset);this.open();
  }
  close(){this.release();this.sheet().nativeElement.close();}
  ngOnDestroy(){this.release();}
  private release(){
    this.ticket++;
    this.stopPlayback();
    this.cutInput();
    this.busy.set('');
    this.devices.set([]);this.device.set('');
    void this.engine?.close();this.engine=undefined;
  }
  private resetMessage(){this.warning.set('');this.note.set('');}
  private cutInput(){
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    const recorder=this.recorder;
    this.recorder=undefined;
    if(recorder&&recorder.state!=='inactive')recorder.stop();
    this.feed?.disconnect();this.feed=undefined;
    this.input?.getTracks().forEach(t=>t.stop());this.input=undefined;
    this.recording.set(false);this.elapsed.set(0);this.meter.set(0);this.live.set([]);
  }

  async inputs(){
    if(this.locked())return;
    this.resetMessage();
    const ticket=++this.ticket;
    try{
      const list=await navigator.mediaDevices.enumerateDevices();
      if(this.ticket!==ticket)return;
      const choices=list.filter(d=>d.kind==='audioinput'&&d.deviceId&&d.deviceId!=='default');
      this.devices.set(choices);
      if(!choices.some(d=>d.deviceId===this.device()))this.device.set('');
      if(!choices.length)this.note.set('The browser may hide device names until you allow recording.');
    }catch{if(this.ticket===ticket)this.warning.set('Input selection needs a secure browser connection and device access.');}
  }

  async record(){
    if(this.locked())return;
    this.stopPlayback();this.resetMessage();
    if(!this.room(1,takeRate))return;
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
      this.warning.set('Recording requires microphone support on localhost or HTTPS. You can still import a file.');
      return;
    }
    const ticket=++this.ticket;
    this.busy.set('Waiting for microphone access…');
    try{
      const ctx=this.engine??=new AudioContext();
      void ctx.resume().catch(()=>{});
      const stream=await navigator.mediaDevices.getUserMedia({audio:{
        deviceId:this.device()?{exact:this.device()}:undefined,channelCount:1,
        echoCancellation:false,noiseSuppression:false,autoGainControl:false
      },video:false});
      if(ticket!==this.ticket){stream.getTracks().forEach(t=>t.stop());return;}
      this.input=stream;
      this.feed=ctx.createMediaStreamSource(stream);
      const analyser=ctx.createAnalyser();
      analyser.fftSize=2048;
      this.feed.connect(analyser); // Never route a live input to the speakers.
      const recorder=this.recorder=new MediaRecorder(stream);
      const chunks:Blob[]=[];
      recorder.ondataavailable=e=>{if(ticket===this.ticket&&e.data.size)chunks.push(e.data);};
      recorder.onerror=()=>{
        if(ticket!==this.ticket)return;
        this.ticket++;this.cutInput();this.busy.set('');this.warning.set('Recording interrupted. Check the input and try again.');
      };
      recorder.onstop=()=>{
        if(ticket!==this.ticket)return;
        this.cutInput();
        const data=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type});
        void this.load([data],true);
      };
      recorder.start();
      this.recording.set(true);this.busy.set('');
      const start=performance.now(), buffer=new Float32Array(analyser.fftSize);
      let prior=0;
      const update=(now:number)=>{
        if(ticket!==this.ticket||!this.recording())return;
        if(now-prior>60){
          analyser.getFloatTimeDomainData(buffer);
          let peak=0;
          for(const sample of buffer)peak=Math.max(peak,Math.abs(sample));
          this.elapsed.set((now-start)/1000);
          this.meter.set(Math.min(100,100*Math.max(0,1+20*Math.log10(peak||1e-6)/48)));
          this.live.update(values=>[...values.slice(-99),Math.max(2,100*Math.sqrt(peak))]);
          prior=now;
        }
        this.frame=requestAnimationFrame(update);
      };
      this.frame=requestAnimationFrame(update);
      this.timer=setTimeout(()=>this.finish(),this.recordSeconds()*1000);
    }catch{
      if(ticket!==this.ticket)return;
      this.cutInput();this.busy.set('');
      this.warning.set('Cannot record from that microphone. Check site permissions or choose another input.');
    }
  }
  finish(){
    if(!this.recording())return;
    this.busy.set('Preparing take…');
    this.cutInput();
  }
  stopPlayback(){
    if(!this.preview)return;
    cancelAnimationFrame(this.frame);
    const node=this.preview;this.preview=undefined;node.onended=null;
    node.stop();node.disconnect();this.playing.set(false);this.progress.set(0);
  }
  async play(){
    if(this.playing()){this.stopPlayback();return;}
    const data=this.result();
    if(!data||this.locked())return;
    this.resetMessage();
    try{
      const engine=this.engine??=new AudioContext();
      const buffer=engine.createBuffer(1,data.length,takeRate);
      buffer.getChannelData(0).set(data);
      const source=engine.createBufferSource();
      source.buffer=buffer;source.connect(engine.destination);
      source.onended=()=>{if(this.preview===source)this.stopPlayback();};
      const start=engine.currentTime;
      source.start();
      this.preview=source;this.playing.set(true);
      const update=()=>{
        if(this.preview!==source)return;
        this.progress.set(Math.min(1,(engine.currentTime-start)/buffer.duration));
        this.frame=requestAnimationFrame(update);
      };
      update();
      await engine.resume();
    }catch{this.stopPlayback();this.warning.set('Playback is unavailable. Try downloading the WAV.');}
  }

  async files(input:HTMLInputElement) {
    const files=Array.from(input.files??[]);
    input.value='';
    if(files.length)await this.load(files,false);
  }
  drop(event:DragEvent){
    event.preventDefault();
    const files=Array.from(event.dataTransfer?.files??[]);
    if(files.length&&!this.locked())void this.load(files,false);
  }
  private async load(files:Blob[], mic:boolean){
    this.stopPlayback();this.resetMessage();
    const ticket=++this.ticket;
    this.busy.set('Decoding audio…');
    let skipped=0;
    for(const file of files){
      if(ticket!==this.ticket)return;
      if(this.drafts().length>=maxTakes||file.size>20*1024*1024||!file.size){skipped++;continue;}
      try{
        const audio=await new OfflineAudioContext(1,1,takeRate).decodeAudioData(await file.arrayBuffer());
        if(ticket!==this.ticket)return;
        if(!audio.length||(!mic&&audio.duration>maxDuration)){skipped++;continue;}
        const pcm=new Float32Array(Math.min(audio.length,(mic?this.recordSeconds():maxDuration)*takeRate));
        for(let c=0;c<audio.numberOfChannels;c++){
          const input=audio.getChannelData(c);
          for(let i=0;i<pcm.length;i++)pcm[i]+=input[i]/audio.numberOfChannels;
        }
        if(!this.room(1,pcm.length))break;
        const name=mic?'Take '+(this.next+1):(file as File).name.replace(/\.[^.]+$/,'');
        this.append(name,mic?'Recording':'Import',pcm,mic?{source:'Microphone'}:{source:'Import',filename:(file as File).name});
      }catch{skipped++;}
    }
    if(ticket!==this.ticket)return;
    this.busy.set('');
    if(skipped)this.warning.set(`${skipped} skipped. Check browser codec support, take capacity and the 20 MiB / 60 s limit.`);
  }
  private room(number:number, frames:number){
    if(this.drafts().length+number>maxTakes||frames>this.available()){
      this.warning.set('Free up space in the take list. It holds 24 takes or four minutes of source audio.');
      return false;
    }
    return true;
  }
  private append(name:string,source:string,pcm:Float32Array,provenance:Record<string,unknown>){
    const id=++this.next;
    this.drafts.update(all=>[{id,name:title(name),source,pcm,shape:envelope(pcm),edit:untouched(pcm),provenance},...all]);
    this.selected.set(id);
  }
  generate(){
    this.stopPlayback();this.resetMessage();
    const pcm=synthesize(this.preset(),++this.seed,this.pitch(),this.seconds());
    if(this.room(1,pcm.length))this.append(this.preset()+' '+this.seed,'Synth',pcm,
      {source:'Prop Dragon preset',preset:this.preset(),seed:this.seed,pitch:this.pitch(),seconds:this.seconds()});
  }
  choose(id:number){this.stopPlayback();this.resetMessage();this.selected.set(id);}
  remove(id:number){
    if(this.locked())return;
    this.drafts.update(all=>all.filter(t=>t.id!==id));
    if(id===this.selected())this.choose(this.drafts()[0]?.id??0);
  }
  rename(name:string){this.resetMessage();this.drafts.update(all=>all.map(d=>d.id===this.selected()?{...d,name}:d));}
  edit(changes:Partial<Edit>){
    this.stopPlayback();this.resetMessage();
    this.drafts.update(all=>all.map(d=>d.id===this.selected()?{...d,edit:{...d.edit,...changes}}:d));
  }
  trim(edge:'start'|'end',time:number){
    const d=this.current();
    if(!d||!Number.isFinite(time))return;
    const frame=Math.round(time*takeRate);
    const gap=Math.min(d.pcm.length,480);
    if(edge==='start')this.edit({start:Math.max(0,Math.min(frame,d.edit.end-gap))});
    else this.edit({end:Math.min(d.pcm.length,Math.max(frame,d.edit.start+gap))});
  }
  reset(){const draft=this.current();if(draft)this.edit(untouched(draft.pcm));}
  slices(){
    const data=this.result(), draft=this.current();
    if(!data||!draft)return;
    this.stopPlayback();this.resetMessage();
    const regions=findSteps(data);
    if(regions.length<2){this.warning.set('No separate steps found. Try a take with a short pause between impacts.');return;}
    if(!this.room(regions.length, regions.reduce((sum,s)=>sum+s.end-s.start,0)))return;
    for(let i=regions.length-1;i>=0;i--){
      const part=regions[i];
      this.append(title(draft.name)+' · '+(i+1),'Slice',data.slice(part.start,part.end),
        {...draft.provenance,slice:{from:draft.name,edit:draft.edit,part}});
    }
    this.note.set(`Created ${regions.length} slices. The original take is still in the list.`);
  }
  variants(){
    const draft=this.current();
    if(!draft)return;
    this.stopPlayback();this.resetMessage();
    if(!this.room(2,draft.pcm.length*2))return;
    // Share immutable source PCM. Every draft gets its own region and effects.
    const variants=[-2,2].map(pitch=>({...draft,id:++this.next,
      name:title(draft.name)+(pitch<0?' · Low':' · High'),edit:{...draft.edit,pitch}}));
    this.drafts.update(all=>[...variants,...all]);this.selected.set(variants[0].id);
    this.note.set('Two speed variations added. Listen to each take before saving.');
  }
  duration(d:Draft){
    const rate=this.outputRate();
    return takeFrames(d.pcm.length,d.edit,rate)/rate;
  }
  private async render(d:Draft):Promise<Sound> {
    const name=title(d.name);
    let pcm=editTake(d.pcm,d.edit);
    const rate=this.outputRate();
    if(rate!==takeRate){
      const context=new OfflineAudioContext(1,takeFrames(d.pcm.length,d.edit,rate),rate);
      const source=context.createBufferSource();
      source.buffer=context.createBuffer(1,pcm.length,takeRate);
      source.buffer.getChannelData(0).set(pcm);
      source.connect(context.destination);source.start();
      pcm=(await context.startRendering()).getChannelData(0);
    }
    const file=new File([waveFile(pcm,rate)],name.replace(/[^\p{L}\p{N} _.-]/gu,'_')+'.wav',{type:'audio/wav'});
    return {key:'take:'+d.id,title:name,category:'Private take',tags:[d.source],file,
      origin:String(d.provenance['source']),provenance:{...d.provenance,edit:d.edit,editRate:takeRate,rate},
      waveform:envelope(pcm),duration:pcm.length/rate};
  }
  async download(){
    const d=this.current();
    if(!d||this.locked())return;
    const ticket=++this.ticket;
    this.busy.set('Preparing WAV…');
    try{
      const take=await this.render(d),file=take.file!;
      if(ticket!==this.ticket)return;
      const link=document.createElement('a');
      link.href=URL.createObjectURL(file);link.download=file.name;link.click();
      this.note.set('Download requested for '+file.name+' · '+take.duration!.toFixed(2)+' s. Check Downloads. Studio saves are separate.');
      setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }catch{this.warning.set('Could not prepare the WAV.');}
    finally{if(ticket===this.ticket)this.busy.set('');}
  }
  async send(all=false){
    const draft=this.current();
    if(!draft||this.locked())return;
    const ticket=++this.ticket;
    this.busy.set('Preparing takes…');
    try{
      const sounds:Sound[]=[];
      for(const d of [draft,...(all?this.drafts().filter(t=>t.id!==draft.id):[])]){
        const sound=await this.render(d);
        this.rendered.set(sound,d);sounds.push(sound);
      }
      if(ticket!==this.ticket)return;
      this.close();this.added.emit(sounds);
    }catch{this.warning.set('Could not prepare the takes.');}
    finally{if(ticket===this.ticket)this.busy.set('');}
  }
}
