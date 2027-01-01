import {Component,computed,effect,inject,input,OnDestroy,output,signal,untracked} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {Icon} from './icon';
import type {Asset} from './findings';
import {StudioLibrary,type StudioItem} from './studio-library';
import {Drawing} from './motion-drawing';
import {bodies,motionPose,fitDrawing,motions,motionTrack,readTracks,removeBranch,skeleton,validJoints,type Joint,type Body} from './motion-library';
import {rotationAt,rotationKeys} from './performance-motion';

function rigData(item:StudioItem){
  const meta=item.meta??{};
  const body=bodies.find(b=>b===meta['body'])??'Custom';
  const joints=validJoints(meta['joints'])?meta['joints']:skeleton(body);
  const aspect=Number(meta['aspect']);
  return {body,joints,aspect:aspect>=.1&&aspect<=10?aspect:1};
}

@Component({
  selector:'pd-rig-reference',imports:[Drawing,Icon],
  template:`
    <div><b>{{item().title}}</b><small>{{data().body}} · {{data().joints.length}} joints</small>
      <pd-motion-drawing [joints]="data().joints" [image]="image()" [aspect]="data().aspect"/>
      @if(item().notes){<p>{{item().notes}}</p>}
      <small>2D reference only · Original rig unchanged</small>
      <button (click)="download()"><gam-icon name="download"/> Rig plan JSON</button>
    </div>`,
  styles:`
    :host{display:block;margin:14px 18px}
    div{display:grid;gap:6px;background:#131619;padding:12px;border-radius:8px;overflow-wrap:anywhere}
    pd-motion-drawing{height:155px}
    p{white-space:pre-wrap;font-size:13px}
    button{margin-top:6px;color:var(--copper);font-size:13px}
  `
})
export class RigReference {
  item=input.required<StudioItem>();
  data=computed(()=>rigData(this.item()));
  image=signal('');
  constructor(){
    effect(cleanup=>{
      const blob=this.item().blob;
      const url=blob?URL.createObjectURL(blob):'';
      this.image.set(url);
      cleanup(()=>URL.revokeObjectURL(url));
    });
  }
  download(){
    const item=this.item();
    const detail={format:'rig-plan/1',model:item.modelId,title:item.title,notes:item.notes,
      coordinates:'Normalized from top left, zero-based parent indices, -1 denotes the root',...this.data()};
    const a=document.createElement('a');
    a.download='rig-plan.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify(detail,null,2)],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
  }
}

const rigNotes=['Front view with shoulders, elbows, wrists, knees and ankles.','Side view with paired legs and a tail chain.',
  'Describe how the parts connect and move. Select a parent joint, then add one child at a time.'];
const included:StudioItem[]=[
  ...bodies.map((body,i):StudioItem=>({
    kind:'rig',title:body,notes:i===2?'':rigNotes[i],id:'body-'+i,project:'',updated:0,
    meta:{body,joints:skeleton(body),aspect:1,source:'Prop Dragon',template:body}
  })),
  ...motions.map((m,i):StudioItem=>({
    kind:'animation',title:m.title,notes:m.notes,id:'clip-'+i,project:'',updated:0,
    meta:{duration:m.seconds,tracks:[motionTrack(m)],aspect:1,source:'Prop Dragon',template:m.title}
  }))
];

@Component({selector:'pd-motion-studio',imports:[DecimalPipe,Icon,Drawing],
  templateUrl:'./motion-studio.html',styleUrl:'./motion-studio.css'})
export class MotionStudio implements OnDestroy {
  project=input.required<string>();
  assets=input.required<Asset[]>();
  unloaded=input<{id:string;name:string}[]>([]);
  viewAsset=output<string>();
  projectMatches=computed(()=>this.unloaded().filter(m=>m.name.toLowerCase().includes(this.modelSearch().trim().toLowerCase())));
  kind=input.required<'animation'|'rig'>();
  initial=input('');
  start=input('');
  applyToModel=output<{model:Asset;item:StudioItem}>();
  library=inject(StudioLibrary);
  rig=computed(()=>this.kind()==='rig');
  label=computed(()=>this.rig()?'rig':'animation');
  search=signal('');
  choices=computed(()=>this.library.items().filter(i=>i.kind===this.kind()));
  filtered=computed(()=>this.choices().filter(i=>i.title.toLowerCase().includes(this.search().trim().toLowerCase())));
  templates=computed(()=>included.filter(i=>i.kind===this.kind()));
  item=signal<StudioItem|null>(null);
  saved=computed(()=>!!this.item()?.project);
  title=signal('');
  notes=signal('');
  blob=signal<Blob|undefined>(undefined);
  url=signal('');
  filename=signal('');
  aspect=signal(1);
  body=signal<Body>('Biped');
  bodies=bodies;
  joints=signal(skeleton('Biped'));
  joint=signal(0);
  message=signal('');
  failure=signal('');
  busy=signal(false);
  deleting=signal(false);
  modelId=signal('');
  modelSearch=signal('');
  models=computed(()=>this.assets().filter(a=>a.kind==='model'));
  model=computed(()=>this.models().find(a=>a.id===this.modelId()));
  matches=computed(()=>this.models().filter(a=>(a.name+' '+a.path).toLowerCase().includes(this.modelSearch().trim().toLowerCase())));
  duration=signal(0);
  time=signal(0);
  playing=signal(false);
  tracks=computed(()=>this.blob()===this.item()?.blob?
    readTracks(this.item()?.meta?.['tracks'],this.duration()):[]);
  hasClip=computed(()=>!this.blob()&&!!this.tracks().length);
  frames=computed(()=>this.tracks().map(t=>rotationKeys(t,1)));
  frame=computed(()=>{
    const degrees=rotationAt(this.frames()[0]??[],this.time());
    return this.thumbnail(this.item(),degrees);
  });
  ready=computed(()=>this.library.ready()&&!this.busy()&&!!this.title().trim()&&(this.rig()?
    (this.body()!=='Custom'||(!!this.notes().trim()&&this.joints().length>1))&&this.joints().every(j=>j.name.trim()):
    this.hasClip()||!!this.blob()&&this.duration()>0));
  copy=computed(()=>this.saved()&&this.modelId()!==(this.item()?.modelId??''));
  private timer=0;
  private epoch=0;
  private last='';
  constructor(){
    effect(()=>{
      const key=[this.project(),this.kind(),this.initial(),this.start()].join('|');
      if(key===this.last)return;
      const item=this.templates().find(i=>'template:'+i.title===this.start())??this.choices().find(i=>i.id===this.start());
      if(this.start()&&!item&&this.last===key+'?')return;
      this.last=this.start()&&!item?key+'?':key;
      untracked(()=>this.open(item??null));
    });
  }
  thumbnail(item:StudioItem|null,angle=0){
    if(item?.kind==='rig')return rigData(item).joints;
    return motionPose(item?.meta?.['template'],angle);
  }
  private media(blob?:Blob,filename=''){
    this.stop();
    URL.revokeObjectURL(this.url());
    this.blob.set(blob);this.filename.set(filename);
    this.url.set(blob?URL.createObjectURL(blob):'');
    this.time.set(0);this.duration.set(0);
  }
  open(item:StudioItem|null){
    this.epoch++;
    this.failure.set('');this.message.set('');this.deleting.set(false);this.busy.set(false);
    this.item.set(item);this.title.set(item?.title??'');this.notes.set(item?.notes??'');
    this.media(item?.blob,item?.filename);
    const data=item?rigData(item):null;
    this.aspect.set(data?.aspect??1);this.body.set(data?.body??'Biped');
    this.joints.set(data?.joints??skeleton('Biped'));this.joint.set(0);
    this.duration.set(Number(item?.meta?.['duration'])||0);
    this.modelSearch.set('');
    const id=item?.modelId??this.initial();
    this.modelId.set(this.models().some(a=>a.id===id)?id:'');
  }
  chooseModel(id:string){this.modelId.set(id);this.modelSearch.set('');}
  async importFile(input:HTMLInputElement){
    const file=input.files?.[0];input.value='';
    if(!file||this.busy())return;
    this.message.set('');this.failure.set('');
    if(!file.size||file.size>(this.rig()?20:256)*1024*1024||
      !(this.rig()?/^image\/(png|jpeg|webp)$/.test(file.type):file.type.startsWith('video/'))){
      this.failure.set(this.rig()?'Choose a PNG, JPEG or WebP under 20 MB.':'Choose a video under 256 MB.');return;
    }
    if(this.rig()){
      if(!await this.fit(file,this.body()))return;
    }
    if(!this.title().trim()||!!this.item()&&!this.saved())this.title.set(file.name.replace(/\.[^.]+$/,'').slice(0,100));
    this.media(file,file.name);
  }
  metadata(video:HTMLVideoElement){
    if(video.src!==this.url())return;
    if(video.videoWidth&&video.videoHeight)this.aspect.set(video.videoWidth/video.videoHeight);
    if(Number.isFinite(video.duration)&&video.duration>0&&video.duration<=86400){
      this.duration.set(video.duration);this.failure.set('');
    }else if(!this.duration())this.failure.set('A time range is needed. Try an MP4 or WebM with a finite length.');
  }
  videoError(video:HTMLVideoElement){
    if(video.src!==this.url())return;
    this.duration.set(0);this.failure.set('Could not read the video. Try MP4 or WebM.');
  }
  shape(body:Body){
    if(!this.saved()&&bodies.some(b=>b===this.title()))this.title.set(body);
    if(rigNotes.includes(this.notes()))this.notes.set(body==='Custom'?'':rigNotes[bodies.indexOf(body)]);
    if(this.blob()){void this.fit(this.blob()!,body);return;}
    this.joint.set(0);this.body.set(body);this.joints.set(skeleton(body));
    this.message.set('');
  }
  private async fit(file:Blob,body:Body){
    const generation=++this.epoch;
    this.busy.set(true);this.failure.set('');
    let bitmap:ImageBitmap|undefined;
    try{
      bitmap=await createImageBitmap(file);
      if(generation!==this.epoch)return false;
      const aspect=bitmap.width/bitmap.height;
      if(aspect<.1||aspect>10)throw Error();
      const canvas=document.createElement('canvas');
      const width=canvas.width=Math.round(256*Math.min(aspect,1));
      const height=canvas.height=Math.round(width/aspect);
      const ctx=canvas.getContext('2d')!;
      ctx.drawImage(bitmap,0,0,width,height);
      const guess=fitDrawing(body,ctx.getImageData(0,0,width,height).data,width,height);
      this.joint.set(0);this.body.set(body);this.aspect.set(aspect);this.joints.set(guess??skeleton(body));
      this.message.set(guess?'Aligned to the drawing. Check joint positions.':'Template centered. Drag joints to match the picture.');
      return true;
    }catch{
      if(generation===this.epoch)this.failure.set('Could not read this picture. Try a different PNG or JPEG.');
      return false;
    }finally{
      bitmap?.close();
      if(generation===this.epoch)this.busy.set(false);
    }
  }
  modify(index:number,change:Partial<Joint>){
    this.joint.set(index);
    this.joints.update(all=>all.map((j,i)=>i===index?{...j,...change}:j));
  }
  add(){
    const parent=this.joint(),j=this.joints()[parent],n=this.joints().length;
    if(n>=128)return;
    this.joints.update(all=>[...all,{name:'Joint '+n,parent,x:j.x+(j.x>.8?-.12:.12),y:j.y+(j.y>.8?-.08:.08)}]);
    this.joint.set(n);
  }
  remove(){
    const parent=this.joints()[this.joint()].parent;
    this.joints.update(all=>removeBranch(all,this.joint()));
    this.joint.set(Math.max(0,parent));
  }
  play(){
    if(this.playing()){this.stop();return;}
    if(this.time()>=this.duration())this.time.set(0);
    const start=performance.now()-this.time()*1000;
    const tick=()=>{
      this.time.set(Math.min(this.duration(),(performance.now()-start)/1000));
      if(this.time()>=this.duration())this.stop();else this.timer=requestAnimationFrame(tick);
    };
    this.playing.set(true);tick();
  }
  stop(){this.playing.set(false);cancelAnimationFrame(this.timer);}
  async save(apply=false){
    if(!this.ready())return;
    const model=this.model(),item=this.item(),project=this.project();
    const generation=++this.epoch;
    this.busy.set(true);this.failure.set('');this.message.set('');
    try{
      const keep=this.blob()===item?.blob;
      const source=keep?item?.meta?.['source']:undefined;
      const template=this.rig()?this.body():keep?item?.meta?.['template']:undefined;
      const common={source:source??'Local',template,aspect:this.aspect()};
      const meta=this.rig()?{...common,body:this.body(),joints:this.joints()}:
        {...common,duration:this.duration(),tracks:this.tracks(),cues:keep?item?.meta?.['cues']:undefined};
      const saved=await this.library.save({id:this.saved()&&!this.copy()?item?.id:undefined,
        kind:this.kind(),title:this.title().trim(),notes:this.notes().trim(),modelId:model?.id,
        filename:this.filename()||undefined,blob:this.blob(),meta});
      if(generation!==this.epoch||project!==this.project())return;
      this.search.set('');this.open(saved);
      this.message.set(this.rig()&&model&&'creation' in model&&model.creation?'Saved locally. Syncing to My Creations.':'Saved to this project on your device.');
      if(apply&&model)this.applyToModel.emit({model,item:saved});
    }catch{
      if(generation===this.epoch)this.failure.set('Could not save. Check available space and retry.');
    }finally{if(generation===this.epoch)this.busy.set(false);}
  }
  async erase(){
    const item=this.item();
    if(!this.saved()||!item||this.busy())return;
    const generation=++this.epoch;
    this.busy.set(true);
    try{await this.library.remove(item.id);if(generation===this.epoch)this.open(null);}
    catch{if(generation===this.epoch)this.failure.set('Could not delete this item.');}
    finally{if(generation===this.epoch)this.busy.set(false);}
  }
  ngOnDestroy(){this.epoch++;this.stop();URL.revokeObjectURL(this.url());}
}
