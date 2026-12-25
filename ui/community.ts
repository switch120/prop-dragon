import {Component,computed,inject,input,OnDestroy,output,signal} from '@angular/core';
import {DatePipe} from '@angular/common';
import {Icon} from './icon';
import {Drawing} from './motion-drawing';
import {bodies,motions,motionPose,skeleton,type Joint} from './motion-library';
import {StudioLibrary,type CreditDraft,type StudioKind} from './studio-library';
import {bundle,type AssetResolver,type ComponentRef as Part} from './contribution';
import {starterAssets,palettes,keys,type Theme} from './foundation';
import {Desktop} from './desktop';
import type {Asset} from './findings';

export type BrowseItem={kind:StudioKind;id:string;modelId?:string};
type Example=BrowseItem & {title:string;detail:string;points?:Joint[];motion?:typeof motions[number]};
const examples:Example[]=[
  {kind:'model',id:'rig',title:'Beacon',detail:'Workshop · Rigged GLB'},
  ...motions.map((m):Example=>({kind:'animation',id:'template:'+m.title,title:m.title,detail:m.bone+' · '+m.seconds+' s',
    motion:m,points:motionPose(m.title,m.angles[1])})),
  ...bodies.map((body):Example=>({kind:'rig',id:'template:'+body,title:body,detail:body==='Custom'?'Build a joint chain':skeleton(body).length+' joints',points:body==='Custom'?undefined:skeleton(body)})),
  {kind:'sound',id:'starters',title:'Sound presets',detail:'Edit a starter sound'}
];

@Component({selector:'pd-community',imports:[Icon,Drawing,DatePipe],templateUrl:'./community.html',styleUrl:'./community.css'})
export class Community implements OnDestroy{
  preview=signal<{id:string;points:Joint[]}|null>(null);
  private frame=0;
  animate(e:Example){
    this.stop();
    const motion=e.motion;
    if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const then=performance.now(),keys=motion.angles;
    const tick=(now:number)=>{
      const phase=Math.max(0,now-then)/(motion.seconds*1000)%1*(keys.length-1);
      const i=Math.floor(phase);
      const angle=keys[i]+(keys[i+1]-keys[i])*(phase-i);
      this.preview.set({id:e.id,points:motionPose(e.title,angle)});
      this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }
  stop(){cancelAnimationFrame(this.frame);this.preview.set(null);}
  private session=new AbortController();
  ngOnDestroy(){this.stop();this.session.abort();}
  resolveAsset=input.required<AssetResolver>();
  library=inject(StudioLibrary);
  desktop=inject(Desktop);
  initial=input('');
  name=input.required<string>();
  assets=input.required<Asset[]>();
  browse=output<BrowseItem>();
  pages=['Library','Prepare to share','Private drafts'] as const;
  page=signal<typeof this.pages[number]>('Library');
  kinds=['All','model','animation','rig','sound'] as const;
  label={All:'All',model:'Model',animation:'Animation',rig:'Rig',sound:'Sound'};
  kind=signal<typeof this.kinds[number]>('All');
  query=signal('');
  theme=signal<Theme>('forest');
  themes=keys(palettes);
  palettes=palettes;
  starterParts=computed(()=>starterAssets(this.theme()).filter(p=>
    (p.model+' '+p.role+' '+p.path).toLowerCase().includes(this.query().trim().toLowerCase())));
  async downloadStarter(slot:ReturnType<typeof starterAssets>[number]){
    try{
      const data=(await (await import('./foundation-art')).parts(slot.recipe))[slot.path];
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([new Uint8Array(data)]));
      a.download=slot.id+slot.path.slice(-4);
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch{this.message.set('Could not prepare that starter. Please retry.');}
  }
  matches=computed(()=>examples.filter(i=>(this.kind()==='All'||this.kind()===i.kind)&&
    (i.title+' '+i.detail).toLowerCase().includes(this.query().toLowerCase().trim())));
  chosen=signal('');
  extra=signal<string[]>([]);
  signature=signal('');
  message=signal('');
  saving=signal(false);
  confirm=signal('');
  parts=computed<Part[]>(()=>{
    const assets=this.assets().filter(a=>a.kind==='model'||a.kind==='sound').map((a):Part=>({
      id:'catalog:'+a.id,kind:a.kind==='model'?'model':'sound',title:a.name,version:String(a.version??a.mtime),
      detail:a.kind==='model'&&a.facts?a.facts.bones+' bones · '+a.facts.textures+' textures · '+a.facts.clips.length+' clips':'Project file'
    }));
    for(const i of this.library.items()){
      if(i.kind==='sound'&&i.modelId)continue;
      assets.push({id:i.id,title:i.title,version:String(i.updated),kind:i.kind,detail:'Studio · '+(i.kind==='animation'?'Animation take':i.kind==='rig'?'Joint plan':'Saved sound')});
    }
    return assets;
  });
  primary=computed(()=>this.chosen()?this.parts().find(p=>p.id===this.chosen()):this.parts()[0]);
  attached=computed(()=>{
    const p=this.primary();
    if(p?.kind!=='model')return [];
    const id=p.id.slice('catalog:'.length);
    const result=new Map<string,Part>();
    for(const i of this.library.items().filter(x=>x.modelId===id)){
      const ref=i.kind==='sound'?i.meta?.['soundId']??'catalog:'+i.meta?.['cueId']:i.id;
      const part=this.parts().find(x=>x.id===ref);
      if(part){
        const triggers=[...result.get(part.id)?.triggers??[]];
        if(i.kind==='sound'&&i.notes)triggers.push(i.notes);
        result.set(part.id,{...part,triggers:triggers.length?triggers:undefined});
      }
    }
    return [...result.values()];
  });
  selection=computed(()=>{
    const primary=this.primary();
    return primary?[primary,...this.attached().filter(p=>this.extra().includes(p.id))]:[];
  });
  approvalKey=computed(()=>JSON.stringify(this.selection().map(p=>[p.id,p.version,p.triggers])));
  ngOnInit(){
    if(this.initial()){
      this.chosen.set('catalog:'+this.initial());
      this.page.set('Prepare to share');
    }
    this.signature.set(this.desktop.member()?.displayName??'');
  }
  check(id:string){this.extra.update(list=>list.includes(id)?list.filter(x=>x!==id):[...list,id]);}
  async save(event:SubmitEvent){
    event.preventDefault();
    const primary=this.primary();
    if(!primary||!this.library.ready()||this.saving())return;
    const data=new FormData(event.target as HTMLFormElement);
    const field=(name:string)=>String(data.get(name)??'').trim();
    if(!field('signature')||!field('rights')||!field('title')){
      this.message.set('Add a title, a credit line and a source.');return;
    }
    const exporting=event.submitter?.getAttribute('value')==='zip';
    if(exporting&&!field('cleared')){this.message.set('Confirm the files are cleared before exporting.');return;}
    this.saving.set(true);this.message.set('');
    try{
      const parts=this.selection(),approval=this.approvalKey();
      const draft:CreditDraft={id:crypto.randomUUID(),updated:Date.now(),title:field('title'),
        signature:field('signature'),rights:field('rights'),notes:field('notes'),license:field('license'),
        allowReuse:field('reuse')==='on',
        components:parts.map(({title,kind,version})=>({title,kind,version}))};
      if(exporting){
        const blob=await bundle(this.resolveAsset(),draft,parts,this.assets(),this.library.items(),this.session.signal);
        if(this.session.signal.aborted)return;
        if(approval!==this.approvalKey())throw Error('Selection changed. Check the files again.');
        this.download(blob,'prop-dragon-'+draft.id+'.zip');
        this.message.set('ZIP prepared locally. Review the files and credits before sharing.');
      }else{
        await this.library.credit(draft);
        this.message.set('Draft saved on this device. Nothing was uploaded.');
        this.extra.set([]);this.page.set('Private drafts');
      }
    }catch(e){this.message.set(e instanceof Error?e.message:'Could not prepare the draft.');}
    finally{this.saving.set(false);}
  }
  exportCredit(d:CreditDraft){
    const content={format:'prop-dragon-credit/1',status:'Private proposal. No rights granted.',...d};
    this.download(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}),'credits-'+d.id+'.json');
  }
  private download(blob:Blob,name:string){
    const a=document.createElement('a');
    a.download=name;a.href=URL.createObjectURL(blob);
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async remove(id:string){
    if(this.confirm()!==id){this.confirm.set(id);return;}
    try{await this.library.forgetCredit(id);this.message.set('Draft removed.');}
    catch{this.message.set('Could not remove this draft.');}
    this.confirm.set('');
  }
}
