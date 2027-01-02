import {Component, computed, effect, input, output, signal, viewChild} from '@angular/core';
import {DecimalPipe} from '@angular/common';
import {Revisions,type CreationRef} from './revisions';
import {Icon} from './icon';
import type {renderAsset, Review} from './viewport';

export type Viewer=Awaited<ReturnType<typeof renderAsset>>;
type Shot={image:string;label:string};
type Source={id:string;path:string;uses:string[];aliases:string[];version?:string;mtime:number};

@Component({
  selector:'art-tools',imports:[Icon,DecimalPipe,Revisions],templateUrl:'./art-tools.html'
})
export class ArtTools {
  readonly revisions=viewChild(Revisions);
  viewer=input.required<Viewer>();
  mode=input.required<string>();
  source=input.required<Source>();
  project=input.required<string>();
  clip=input.required<number>();
  posed=input.required<boolean>();
  playing=input.required<boolean>();
  rest=output<void>();
  creation=input<CreationRef>();
  modelUrl=input('');
  meta=computed(()=>this.viewer().stats);
  material=signal(0);
  colors=signal<Record<number,string>>({});
  palette=['#e58b52','#e0c969','#61c9b8','#79acf8','#b395ef'];
  joint=signal(-1);
  mesh=signal(true);
  textures=signal(true);
  skeleton=signal(true);
  motion=signal<ReturnType<Viewer['motion']>|undefined>(undefined);
  report=signal<Review|null>(null);
  shots=signal<Shot[]>([]);
  note=signal('');
  downloadStatus=signal('');
  returnToStills(dialog:HTMLDialogElement){
    // Restoring focus is up to us if Clear or Remove destroyed the opener.
    requestAnimationFrame(()=>{
      if(!dialog.open&&document.activeElement===document.body)
        dialog.parentElement?.querySelector<HTMLButtonElement>('.art-actions button')?.focus();
    });
  }
  notice=signal('');
  labels=['A','B','C'];
  clipLabel=computed(()=>this.meta().clips[this.clip()]);
  constructor(){
    effect(()=>{
      const v=this.viewer(),rig=this.mode()==='Rigging',animation=this.mode()==='Animation';
      v.skeleton(rig && this.skeleton());
      v.mesh(!rig || this.mesh());
      v.rigTextures(!rig || this.textures());
      v.highlightBone(rig||animation?this.joint():-1);
    });
    effect(()=>{this.clip();this.joint();this.motion.set(undefined);});
  }
  tint(value:string|null){
    const index=this.material();
    this.viewer().tint(index,value);
    const colors={...this.colors()};
    if(value)colors[index]=value;else delete colors[index];
    this.colors.set(colors);
  }
  measure(){
    try{this.motion.set(this.viewer().motion(this.joint(),this.clip()));}
    catch{this.motion.set(null);}
  }
  remove(index:number){this.shots.update(all=>all.filter((_,i)=>i!==index));}
  sequence(dialog:HTMLDialogElement){
    if(this.shots().length)return;
    try{
      const frames=this.viewer().sequence(this.clip(),this.posed(),this.playing());
      if(!frames.length)return;
      this.shots.set(frames.map(({image,time})=>({image,label:this.clipLabel()+' · '+time.toFixed(2)+' s'})));
      this.notice.set('');dialog.showModal();
    }catch{this.notice.set('Could not capture the clip. Try a smaller preview.');}
  }
  capture(){
    if(this.shots().length>=3)return;
    try{
      const v=this.viewer();
      const pose=this.posed()?this.clipLabel()+' · '+v.time().toFixed(2)+' s':'Rest pose';
      const image=v.capture();
      if(!image.startsWith('data:image/png'))throw Error();
      this.shots.update(all=>[...all,{image,label:pose}]);
      this.notice.set('');
    }catch{this.notice.set('Could not capture this view. Try a smaller preview.');}
  }
  inspect(){
    this.notice.set('');
    try{this.report.set(this.viewer().review());}
    catch{this.report.set(null);this.notice.set('The model checks could not finish. Inspect the source in Blender.');}
  }
  download(){
    const asset=this.source(),joint=this.joint(),sample=this.motion();
    const record={
      project:this.project(),asset:asset.id,path:asset.path,version:asset.version??asset.mtime,
      aliases:asset.aliases,uses:asset.uses,stats:this.meta(),review:this.report(),
      comparison:this.shots().map(({image,label},i)=>({still:this.labels[i],label,image})),
      joint:joint>=0?this.meta().boneNames[joint]:undefined,
      note:this.note().trim()||undefined,
      motion:sample?{clip:this.clipLabel(),joint:this.meta().boneNames[joint],units:'source units',...sample}:undefined
    };
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
    link.download='model-checks-'+asset.id+'.json';
    try{
      link.click();
      this.downloadStatus.set('Download requested · '+link.download+'. Check Downloads to confirm. Nothing was shared.');
    }finally{setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
  }
}
