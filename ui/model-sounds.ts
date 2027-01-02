import {Component,computed,effect,inject,input,output,signal,untracked} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {Icon} from './icon';
import {MiniWave} from './wave';
import {ListPlayer} from './list-player';
import type {Asset} from './findings';
import {type Sound,projectSound} from './audio-tools';
import {StudioLibrary,type StudioItem} from './studio-library';
import {linkContext,linkExists,projectTakes,sharedReferences,soundLink,soundLinks} from './model-sounds.data';

@Component({selector:'pd-model-sounds',imports:[Icon,MiniWave,NgTemplateOutlet],templateUrl:'./model-sounds.html',styleUrl:'./model-sounds.css'})
export class ModelSounds {
  project=input.required<string>();
  assets=input.required<Asset[]>();
  local=input<Sound[]>();
  model=input.required<Asset>();
  joints=input<string[]>([]);
  openStudio=output<string>();
  canTime=input(false);
  timing=output<{sound:Sound;link:StudioItem}>();
  private library=inject(StudioLibrary);
  private player=inject(ListPlayer);
  private modelId=computed(()=>this.model().id);
  private sounds=computed(()=>[
    ...projectTakes(this.library.items()),...(this.local()??[]),
    ...this.assets().filter(a=>a.kind==='sound').map(a=>projectSound(this.project(),a))
  ]);
  links=computed(()=>soundLinks(this.library.items(),this.model().id,this.sounds()));
  game=computed(()=>{
    const byPath=new Map(this.sounds().map(s=>[s.cue?.path,s]));
    return (this.model().gameLinks?.sounds??[]).map(link=>({link,sound:byPath.get(link.path)}));
  });
  shared=computed(()=>{
    const game=new Set(this.game().map(row=>row.sound));
    return sharedReferences(this.model(),this.sounds().filter(s=>!game.has(s)),this.links().map(row=>row.link));
  });
  search=signal('');
  options=computed(()=>{
    const term=this.search().trim().toLowerCase();
    return this.sounds().filter(s=>[s.title,s.cue?.path,s.category,...s.tags].some(t=>t?.toLowerCase().includes(term)));
  });
  key=signal('');
  selected=computed(()=>this.options().find(s=>s.key===this.key())??this.options()[0]);
  editing=signal('');
  action=signal('');
  joint=signal('');
  context=computed(()=>({action:this.action(),joint:this.joint()}));
  private titles(kind:'animation'|'rig'){
    return this.library.items().filter(i=>i.kind===kind&&i.modelId===this.model().id).map(i=>i.title);
  }
  actions=computed(()=>[...new Set([...(this.model().facts?.clips??[]),...(this.model().gameLinks?.animation.map(a=>a.name)??[]),...this.titles('animation'),this.action()].filter(Boolean))]);
  targets=computed(()=>[...new Set([...this.joints(),...(this.model().gameLinks?.rig.map(r=>r.name)??[]),...this.titles('rig'),this.joint()].filter(Boolean))]);
  describe(link:StudioItem){const c=linkContext(link);return [c.action,c.joint].filter(Boolean).join(' · ');}
  notes=signal('');
  status=signal('');
  saving=signal(false);
  duplicate=computed(()=>{
    const s=this.selected();
    return !!s&&linkExists(this.library.items(),this.model().id,s,this.notes(),undefined,this.context());
  });
  constructor(){
    effect(()=>{
      this.modelId();this.project();
      this.key.set(untracked(this.library.soundChoice));this.search.set('');this.cancel();
    });
  }
  async attach(){
    const s=this.selected();
    if(!s||this.saving()||this.duplicate())return;
    const id=this.model().id;
    await this.change(async()=>{
      await this.library.save(soundLink(id,s,this.notes(),this.context()),false);
      if(this.model().id===id){
        this.library.soundChoice.set(s.key);
        this.cancel();this.status.set(s.title+' linked in Studio. No timed cue added. Game files unchanged.');
      }
    });
  }
  edit(link:StudioItem){
    const c=linkContext(link);this.action.set(c.action);this.joint.set(c.joint);
    this.editing.set(link.id);this.notes.set(link.notes);this.status.set('');
  }
  async update(link:StudioItem,s?:Sound){
    if(this.saving())return;
    const notes=this.notes().trim();
    const context=this.context(),old=linkContext(link);
    if(notes===link.notes&&old.action===context.action&&old.joint===context.joint){this.cancel();return;}
    if(s&&linkExists(this.library.items(),this.model().id,s,notes,link.id,context)){
      this.status.set('Already attached with that cue.');return;
    }
    await this.change(async()=>{
      const saved=await this.library.save({id:link.id,kind:'sound',title:link.title,modelId:link.modelId,meta:{...link.meta,context},notes},false);
      if(this.editing()===link.id){
        this.cancel();
        if(saved.id!==link.id)this.status.set('Saved a local cue. The synced cue is unchanged.');
      }
    });
  }
  cancel(){this.editing.set('');this.action.set('');this.joint.set('');this.notes.set('');this.status.set('');}
  async remove(link:StudioItem){
    if(this.saving())return;
    this.player.transport.stop();
    await this.change(async()=>{
      await this.library.remove(link.id);
      if(this.editing()===link.id)this.cancel();
      if(this.model().id===link.modelId)this.status.set('Detached. The sound is still in your library.');
    });
  }
  private async change(commit:()=>Promise<void>){
    const id=this.model().id;
    this.saving.set(true);this.status.set('');
    try{await commit();}
    catch(e){if(this.model().id===id)this.status.set(e instanceof Error?e.message:'Unable to save the change.');}
    finally{this.saving.set(false);}
  }
}
