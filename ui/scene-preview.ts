import {ElementRef,viewChild,Component,computed,effect,input,output,signal} from '@angular/core';
import {Icon} from './icon';
import type {Asset} from './findings';

type Inspection={source:string;truncated:boolean;outline:{name:string;type:string;depth:number}[];more:boolean;renderable:boolean};
type View='render'|'outline'|'source';

@Component({selector:'pd-scene-preview',imports:[Icon],templateUrl:'./scene-preview.html',styleUrl:'./scene-preview.css'})
export class ScenePreview {
  project=input.required<string>();
  asset=input.required<Asset>();
  assets=input.required<Asset[]>();
  revision=input.required<string>();
  matchPath=input('');
  private match=viewChild<ElementRef<HTMLElement>>('match');
  excerpt=computed(()=>{
    const text=this.data()?.source??'',path=this.matchPath(),index=path?text.indexOf(path):-1;
    return index<0?null:{before:text.slice(0,index),after:text.slice(index+path.length)};
  });
  visit=output<Asset>();
  script=computed(()=>this.asset().kind==='procedural');
  private url=computed(()=>'/api/projects/'+this.project()+'/assets/'+this.asset().id+'/');
  private query=computed(()=>'?v='+encodeURIComponent(this.asset().version??'')+'&r='+encodeURIComponent(this.revision()));
  scenes=computed(()=>{
    const parents=new Set(this.asset().uses);
    return this.assets().filter(a=>a.kind==='scene'&&parents.has(a.path));
  });
  retry=signal(0);
  view=signal<View>('source');
  data=signal<Inspection|null>(null);
  image=signal('');
  message=signal('');
  failed=signal(false);
  lines=computed(()=>Array.from({length:this.data()?.source.split('\n').length??0},(_,i)=>i+1).join('\n'));

  constructor(){
    effect(()=>this.match()?.nativeElement.scrollIntoView({block:'center',inline:'center'}));
    effect(cleanup=>{
      const url=this.url(),query=this.query(),script=this.script();
      this.retry();
      this.data.set(null);this.image.set('');this.failed.set(false);this.message.set('');
      const controller=new AbortController();
      const {signal}=controller;
      const request=async(mode:string)=>{
        const response=await fetch(url+mode+query,{headers:{'x-studio-preview':'local'},cache:'no-store',
          signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
        if(response.status!==200)throw Error('Preview unavailable');
        return response;
      };
      let src='';
      const load=async()=>{
        let data:Inspection|undefined;
        try{
          data=await (await request('inspect')).json() as Inspection;
          if(signal.aborted)return;
          this.data.set(data);
          const fallback=!script&&data.outline.length?'outline':'source';
          this.view.set(this.matchPath()?'source':data.renderable?'render':fallback);
          if(!data.renderable){
            this.message.set(script?'No literal mesh declarations. This script builds geometry at runtime.':
              'No supported static 3D geometry. Inspect the saved nodes or source.');
            return;
          }
          const blob=await (await request('frame')).blob();
          if(signal.aborted)return;
          if(blob.type!=='image/png')throw Error('Invalid frame');
          src=URL.createObjectURL(blob);
          this.image.set(src);
        }catch{
          if(signal.aborted)return;
          this.failed.set(true);
          this.message.set(data?'No static frame. Check Godot and the supported mesh types.':
            'Source unavailable. Check the project mount and try again after indexing.');
          if(this.view()==='render')this.view.set(!script&&data?.outline.length?'outline':'source');
        }
      };
      const timer=setTimeout(()=>void load(),180);
      cleanup(()=>{clearTimeout(timer);controller.abort();if(src)URL.revokeObjectURL(src);});
    });
  }
}
