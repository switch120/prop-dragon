import {Component, computed, ElementRef, inject, input, output, OnDestroy, signal, ViewChild} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import type {Viewer} from './art-tools';
import {Icon} from './icon';
import {StudioLibrary,type StudioItem} from './studio-library';
import {matchBones,readTracks} from './motion-library';
import {insertPose, rotationAt, rotationKeys, trackPoint, type GrayFrame, type Point, type Pose, type Track} from './performance-motion';

type Note = {time:number; phase:'Before'|'During'|'After'; text:string};
@Component({
  selector:'gam-perform', imports:[Icon, DecimalPipe],
  templateUrl:'./perform.html',styleUrl:'./perform.css',
})
export class Perform implements OnDestroy {
  viewer = input.required<Viewer>();
  project=input('');
  modelId=input('');
  library=inject(StudioLibrary);
  saved=signal<StudioItem|null>(null);
  saving=signal(false);
  virtual=signal(false);
  pending=signal<Track[]>([]);
  private data?:Blob;
  compact=input(false);
  referenceNotes=output<string>();
  name = input.required<string>();
  @ViewChild('video',{static:true}) player!:ElementRef<HTMLVideoElement>;
  @ViewChild('workspace',{static:true}) dialog!:ElementRef<HTMLDialogElement>;
  @ViewChild('stage',{static:true}) slot!:ElementRef<HTMLElement>;
  bones = computed(() => this.viewer().stats.boneNames.slice(0,this.viewer().stats.bones));
  reference = signal(false);
  voice = signal(false);
  status = signal<'empty'|'asking'|'recording'|'saving'|'ready'>('empty');
  message = signal('');
  label = signal('');
  duration = signal(0);
  time = signal(0);
  playing = signal(false);
  notes = signal<Note[]>([]);
  selected = signal(0);
  pivot = signal<Point|null>(null);
  tracks = signal<Track[]>([]);
  current = computed(() => this.tracks().find(t => t.index===this.selected()));
  pose = computed(() => this.current()?.poses.find(p => Math.abs(p.time-this.time())<0.006));
  aspect = signal(16/9);
  keys = computed(() => this.tracks().map(t => ({...t, keys:rotationKeys(t,this.aspect())})));
  canAnimate = computed(() => !this.reference() && this.status()==='ready' && !this.pending().length && this.keys().some(t=>t.keys.length>=2));
  axes = ['x','y','z'] as const;
  private preview?:ReturnType<Viewer['beginPerformance']>;
  private recorder?:MediaRecorder;
  private stream?:MediaStream;
  private url = '';
  private started = 0;
  private raf = 0;
  private limit?:ReturnType<typeof setTimeout>;
  private epoch = 0;
  private tracking?:{frame:GrayFrame; pose:Pose; time:number; index:number};

  open() {
    this.reference.set(!this.bones().length);
    const suggested = this.bones().findIndex(n => /upper.?arm|shoulder|arm|elbow/i.test(n));
    this.selected.set(Math.max(0,suggested));
    this.dialog.nativeElement.showModal();
    this.preview = this.viewer().beginPerformance(this.slot.nativeElement);
  }
  openSaved(item:StudioItem){
    if(item.kind!=='animation'||item.project!==this.project()||item.modelId!==this.modelId()||
      this.dialog.nativeElement.open)return;
    this.open();
    this.saved.set(item);
    const meta=item.meta??{};
    const aspect=Number(meta['aspect']);
    this.aspect.set(aspect>0&&Number.isFinite(aspect)?aspect:1);
    this.duration.set(Number(meta['duration'])||0);
    const cues=Array.isArray(meta['cues'])?meta['cues'].filter((n:Note)=>
      n&&typeof n.text==='string'&&['During','After'].includes(n.phase)&&Number.isFinite(n.time)):[];
    this.notes.set(item.notes?[{phase:'Before',time:0,text:item.notes},...cues]:cues);
    const {matched,unbound}=matchBones(readTracks(meta['tracks'],this.duration()),this.bones());
    this.tracks.set(matched);this.pending.set(unbound);
    if(matched.length)this.choose(matched[0].index);
    if(item.blob)this.load(item.blob,item.filename??item.title);
    else{
      this.virtual.set(true);this.label.set(item.title);this.status.set('ready');this.poseAt(0);
    }
  }
  bind(){
    const [track,...rest]=this.pending(),index=this.selected();
    if(!track||this.current()||!this.bones()[index])return;
    this.change({...track,index,bone:this.bones()[index]});this.pending.set(rest);
  }
  moveClip(){
    const [track]=this.tracks(),index=this.selected();
    if(!this.virtual()||this.tracks().length!==1||this.current()||!this.bones()[index])return;
    this.tracks.set([{...track,index,bone:this.bones()[index]}]);
    this.poseAt(this.time());
  }
  exitRisk(){
    const status=this.status();
    if(status==='asking'||status==='recording'||status==='saving')return 'recording';
    if(this.saving())return 'performance';
    if(status!=='ready')return this.notes().length?'performance':undefined;
    const item=this.saved();
    if(!item)return 'performance';
    const before=this.notes().filter(n=>n.phase==='Before').map(n=>n.text).join('\n');
    const cues=this.notes().filter(n=>n.phase!=='Before');
    if(before!==item.notes||JSON.stringify(cues)!==JSON.stringify(item.meta?.['cues']??[])||
       JSON.stringify(this.tracks())!==JSON.stringify(item.meta?.['tracks']??[]))return 'performance';
    return undefined;
  }
  async save(){
    const project=this.project(),modelId=this.modelId(),source=this.saved();
    if(!project||!modelId||this.saving()||this.status()!=='ready'||this.pending().length||!this.duration())return;
    const epoch=this.epoch;
    this.saving.set(true);this.message.set('');
    try{
      const item=await this.library.save({kind:'animation',modelId,id:source?.id,
        title:source?.title??this.label().replace(/\.[^.]+$/,'')+' · '+this.name(),
        notes:this.notes().filter(n=>n.phase==='Before').map(n=>n.text).join('\n'),
        filename:this.data?this.label():undefined,blob:this.data,
        meta:{...source?.meta,aspect:this.aspect(),duration:this.duration(),tracks:this.tracks(),
          cues:this.notes().filter(n=>n.phase!=='Before')}});
      if(epoch===this.epoch&&project===item.project){
        this.saved.set(item);this.message.set('Saved to Studio with directions and motion tracks.');
      }
    }catch{if(epoch===this.epoch)this.message.set('Could not save the take. Check the local library and available space.');}
    finally{if(epoch===this.epoch)this.saving.set(false);}
  }
  mode(reference:boolean) {
    this.reference.set(reference);
    this.pivot.set(null);
    this.tracking=undefined;
    this.poseAt(this.time());
  }
  private poseAt(time:number) {
    this.time.set(time);
    this.preview?.pose(this.reference()?[]:this.keys().map(t => ({
      index:t.index, axis:t.axis, degrees:rotationAt(t.keys,time),
    })));
  }
  private clock = () => {
    if(this.status()==='recording') this.time.set((performance.now()-this.started)/1000);
    else if(this.virtual()&&this.playing()){
      const time=Math.min(this.duration(),(performance.now()-this.started)/1000);
      this.poseAt(time);
      if(time>=this.duration()){this.playing.set(false);return;}
    }
    else if(this.playing()) this.poseAt(this.player.nativeElement.currentTime);
    else return;
    this.raf=requestAnimationFrame(this.clock);
  };
  async record() {
    if(this.status()!=='empty')return;
    if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      this.message.set('Camera recording is unavailable. Import a local video instead.');return;
    }
    this.status.set('asking');
    this.message.set('');
    const epoch=++this.epoch;
    try {
      const stream=await navigator.mediaDevices.getUserMedia({
        video:{width:{ideal:1280},height:{ideal:720}}, audio:this.voice(),
      });
      if(epoch!==this.epoch) {stream.getTracks().forEach(t=>t.stop());return;}
      this.stream=stream;
      const video=this.player.nativeElement;
      video.muted=true;
      video.srcObject=stream;
      await video.play();
      if(epoch!==this.epoch)return;
      const recorder=this.recorder=new MediaRecorder(stream);
      const chunks:Blob[]=[];
      recorder.ondataavailable=e=>{if(e.data.size && epoch===this.epoch)chunks.push(e.data);};
      recorder.onstop=()=>{
        if(epoch!==this.epoch)return;
        this.releaseDevices();
        if(!chunks.length){this.clear();this.message.set('Recording empty. Try another take.');return;}
        const data=new Blob(chunks,{type:recorder.mimeType||chunks[0].type});
        this.load(data,'Performance.'+(data.type.includes('mp4')?'mp4':'webm'));
      };
      recorder.onerror=()=>{
        if(epoch===this.epoch){this.clear();this.message.set('Recording failed. Try importing a video.');}
      };
      recorder.start(500);
      this.started=performance.now();
      this.status.set('recording');
      this.clock();
      this.limit=setTimeout(()=>this.stop(),90_000);
    } catch {
      if(epoch!==this.epoch)return;
      this.clear();
      this.message.set('Camera or microphone unavailable. Check browser permissions or import a video.');
    }
  }
  stop() {
    if(this.status()!=='recording')return;
    this.status.set('saving');
    this.duration.set((performance.now()-this.started)/1000);
    this.releaseDevices();
  }
  private releaseDevices() {
    clearTimeout(this.limit);
    cancelAnimationFrame(this.raf);
    if(this.recorder && this.recorder.state!=='inactive')this.recorder.stop();
    this.recorder=undefined;
    this.stream?.getTracks().forEach(t=>t.stop());
    this.stream=undefined;
    this.player.nativeElement.srcObject=null;
  }
  importVideo(input:HTMLInputElement) {
    const file=input.files?.[0];input.value='';
    if(!file || this.status()!=='empty')return;
    if(!file.type.startsWith('video/')){this.message.set('Choose a video file.');return;}
    this.load(file,file.name);
  }
  private load(data:Blob,name:string) {
    this.data=data;
    this.label.set(name);
    this.message.set('');
    const video=this.player.nativeElement;
    video.muted=false;
    this.status.set('ready');
    video.src=this.url=URL.createObjectURL(data);
    this.poseAt(0);
  }
  metadata() {
    const video=this.player.nativeElement;
    if(video.videoWidth && video.videoHeight)this.aspect.set(video.videoWidth/video.videoHeight);
    if(this.status()==='ready' && Number.isFinite(video.duration) && video.duration>0)this.duration.set(video.duration);
  }
  videoError() {
    if(this.status()==='ready')this.message.set('Video could not be decoded. Clear the take and try MP4 or WebM.');
  }
  playChanged(on:boolean) {
    if(this.status()!=='ready'||this.virtual())return;
    this.playing.set(on);
    cancelAnimationFrame(this.raf);
    if(on){this.pivot.set(null);this.clock();}
    else this.poseAt(this.player.nativeElement.currentTime);
  }
  play(){
    if(!this.virtual()){
      const video=this.player.nativeElement;
      if(video.paused)void video.play();else video.pause();
      return;
    }
    cancelAnimationFrame(this.raf);
    this.playing.update(v=>!v);
    if(!this.playing())return;
    if(this.time()>=this.duration())this.poseAt(0);
    this.started=performance.now()-this.time()*1000;
    this.clock();
  }
  seek(time:number) {
    if(this.status()!=='ready'||!this.duration())return;
    if(this.virtual()){
      this.playing.set(false);cancelAnimationFrame(this.raf);
      this.poseAt(Math.max(0,Math.min(this.duration(),time)));return;
    }
    const video=this.player.nativeElement;
    video.pause();
    this.pivot.set(null);
    video.currentTime=Math.max(0,Math.min(this.duration(),time));
    this.poseAt(video.currentTime);
  }
  direction(input:HTMLTextAreaElement) {
    const text=input.value.trim();
    if(!text)return;
    const phase=this.status()==='empty'?'Before':this.playing()||this.status()==='recording'?'During':'After';
    this.notes.update(notes=>[...notes,{text,time:this.time(),phase}]);
    input.value='';
  }
  removeNote(index:number){this.notes.update(notes=>notes.filter((_,i)=>i!==index));}
  choose(index:number){this.selected.set(index);this.pivot.set(null);this.tracking=undefined;}
  change(patch:Partial<Track>) {
    const index=this.selected();
    const current:Track=this.current()??{index,bone:this.bones()[index],axis:'z',gain:1,poses:[]};
    this.tracks.update(all=>[...all.filter(t=>t.index!==index),{...current,...patch}]);
    this.poseAt(this.time());
  }
  dropPose(pose:Pose){this.change({poses:this.current()?.poses.filter(p=>p!==pose)??[]});}
  mark(event:MouseEvent) {
    if(this.reference()||this.status()!=='ready'||!this.duration()||this.tracking||this.pending().length)return;
    const video=this.player.nativeElement;
    if(video.seeking)return;
    video.pause();
    const box=video.getBoundingClientRect();
    const width=Math.min(box.width,box.height*this.aspect()), height=width/this.aspect();
    const x=(event.clientX-box.left-(box.width-width)/2)/width;
    const y=(event.clientY-box.top-(box.height-height)/2)/height;
    if(x<0||y<0||x>1||y>1)return;
    const pivot=this.pivot();
    this.message.set('');
    this.poseAt(video.currentTime);
    if(!pivot)this.pivot.set({x,y});
    else this.savePose({time:video.currentTime,pivot,tip:{x,y}});
  }
  private savePose(pose:Pose) {
    if(Math.hypot(pose.pivot.x-pose.tip.x,pose.pivot.y-pose.tip.y)<0.02){
      this.message.set('Mark two points farther apart.');return;
    }
    this.pivot.set(null);
    this.change({poses:insertPose(this.current()?.poses??[],pose)});
  }
  private frame():GrayFrame {
    const canvas=document.createElement('canvas');
    const width=canvas.width=Math.max(1,Math.round(256*Math.min(1,this.aspect())));
    const height=canvas.height=Math.max(1,Math.round(width/this.aspect()));
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(this.player.nativeElement,0,0,width,height);
    const pixels=ctx.getImageData(0,0,width,height).data, values=new Uint8Array(width*height);
    for(let i=0;i<values.length;i++)values[i]=(pixels[i*4]+2*pixels[i*4+1]+pixels[i*4+2])/4;
    return {width,height,values};
  }
  trackNext() {
    const pose=this.pose();
    if(!pose||this.playing()||this.player.nativeElement.seeking)return;
    const time=Math.min(pose.time+0.1,this.duration());
    if(time-pose.time<0.01)return;
    this.message.set('');
    this.tracking={frame:this.frame(),pose,time,index:this.selected()};
    this.seek(time);
  }
  seeked() {
    const video=this.player.nativeElement;
    if(this.status()!=='ready')return;
    this.poseAt(video.currentTime);
    const probe=this.tracking;
    this.tracking=undefined;
    if(!probe||probe.index!==this.selected()||Math.abs(probe.time-this.time())>0.006)return;
    const after=this.frame();
    const pivot=trackPoint(probe.frame,after,probe.pose.pivot),tip=trackPoint(probe.frame,after,probe.pose.tip);
    if(pivot&&tip)this.savePose({time:this.time(),pivot,tip});
    else this.message.set('Motion unclear. Mark the new pivot and tip manually.');
  }
  downloadModel() {
    if(!this.canAnimate()||!this.preview)return;
    try {
      const tracks=this.keys().map(({index,axis,keys})=>({index,axis,keys:keys.map(({time,degrees})=>({time,degrees}))}));
      const data=this.preview.exportGlb(tracks,this.duration());
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}));
      a.download=(this.name().replace(/\.glb$/i,'').replace(/[^\w.-]+/g,'-').slice(0,80)||'model')+'-perform.glb';
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      a.click();
      this.message.set('Animated copy prepared. Video and direction stay separate.');
    }catch{
      this.message.set('Could not export this rig. Use an embedded GLB with identifiable joints, or export JSON.');
    }
  }
  download(take:boolean) {
    const a=document.createElement('a');
    if(take){a.href=this.url;a.download=this.label();}
    else {
      const data={format:'perform/1',model:this.name(),mode:this.reference()?'reference':'motion',
        source:this.label(),duration:this.duration(),direction:this.notes(),
        units:'Seconds, normalized video points, local degrees relative to the opening pose',
        tracks:this.reference()?[]:this.keys().filter(t=>t.keys.length).map(({poses,...t})=>t)};
      a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      a.download='performance.json';
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    }
    a.click();
  }
  clear() {
    this.epoch++;
    this.status.set('empty');
    this.releaseDevices();
    const video=this.player.nativeElement;
    video.pause();video.removeAttribute('src');video.load();
    URL.revokeObjectURL(this.url);this.url='';
    this.data=undefined;this.saved.set(null);this.saving.set(false);this.virtual.set(false);this.pending.set([]);
    this.tracking=undefined;
    this.tracks.set([]);this.pivot.set(null);this.playing.set(false);
    this.duration.set(0);this.label.set('');this.message.set('');
    this.notes.update(notes=>notes.filter(n=>n.phase==='Before'));
    this.poseAt(0);
  }
  shareReference(){
    this.referenceNotes.emit(['Video reference · '+this.duration().toFixed(1)+' seconds',
      ...this.notes().map(n=>n.phase+' '+n.time.toFixed(1)+'s '+n.text),
      ...this.tracks().map(t=>t.bone+' · '+t.poses.length+' poses')].join('\n'));
    this.dialog.nativeElement.close();
  }
  close() {
    this.clear();
    this.preview?.close();this.preview=undefined;
    this.notes.set([]);this.voice.set(false);
  }
  ngOnDestroy(){this.close();}
}
