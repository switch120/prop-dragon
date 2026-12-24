import {computed, DestroyRef, inject, Injectable, signal} from '@angular/core';

export type Tool = 'Blender'|'Godot';
export type Page = 'General'|'Performance';
export type Report = {
  tool:Tool; measuredAt:string; unit:string; runs:number; metalSkipped?:boolean;
  results:{backend:string;median:number;samples:number[];adapter?:string;gpu?:string}[];
};
type Status = {
  version:string; python:boolean; blender:boolean; godot:boolean; native:boolean;
  reports:Partial<Record<Tool,Report>>;
};
type Reply<T> = Promise<{value?:T; error?:string}>;
interface DesktopBridge {
  status():Reply<Status>;
  add():Reply<boolean>;
  stop():Reply<void>;
  recover():Reply<boolean>;
  render():Reply<{seconds:number;triangles:number}>;
  compare(tool:Tool):Reply<Report>;
  save():Reply<boolean>;
  progress(callback:(message:string)=>void):()=>void;
  settings(callback:(page:Page)=>void):()=>void;
}
declare global { interface Window { dragon?:DesktopBridge } }

// Local display preferences are independent from the project registry, credentials and provider logins.
@Injectable({providedIn:'root'})
export class Preferences {
  private readonly key='prop-dragon:local:preferences';
  private load() {
    try {
      const data=JSON.parse(localStorage.getItem(this.key)??'{}');
      return {compact:data?.compact===true, restore:data?.restore!==false};
    } catch {return {compact:false,restore:true};}
  }
  private values=signal(this.load());
  compact=computed(()=>this.values().compact);
  restore=computed(()=>this.values().restore);
  failed=signal(false);
  set(key:'compact'|'restore',enabled:boolean) {
    this.values.update(previous=>({...previous,[key]:enabled}));
    try { localStorage.setItem(this.key,JSON.stringify(this.values()));this.failed.set(false); }
    catch { this.failed.set(true); }
  }
}

@Injectable({providedIn:'root'})
export class Desktop {
  readonly api=window.dragon;
  readonly tools:Tool[]=['Blender','Godot'];
  state=signal<Status|null>(null);
  busy=signal('');
  message=signal('');
  failed=signal(false);
  hasResults=computed(()=>this.tools.some(tool=>!!this.state()?.reports[tool]));
  private revision=0;
  private timer?:ReturnType<typeof setTimeout>;

  constructor(){
    const destroy=inject(DestroyRef);
    if(this.api){
      destroy.onDestroy(this.api.progress(text=>this.message.set(text)));
      destroy.onDestroy(()=>clearTimeout(this.timer));
      void this.refresh();
    }
  }
  ready(tool:Tool){
    const s=this.state();
    return s?.native && s.python && (tool==='Blender'?s.blender:s.godot);
  }
  async refresh(){
    if(!this.api)return;
    const seq=++this.revision;
    try {
      const {value,error}=await this.api.status();
      if(seq!==this.revision)return;
      if(value)this.state.set(value);
      else this.notice(error||'Could not check local tools.',true);
    }catch{if(seq===this.revision)this.notice('Could not check local tools.',true);}
  }
  private notice(text:string,error=false){
    clearTimeout(this.timer);
    this.failed.set(error);
    this.message.set(text);
    if(text&&!error)this.timer=setTimeout(()=>this.message.set(''),6000);
  }
  async run(action:'stop'|'recover'|'add'|'render'|'save'|Tool){
    const api=this.api;
    if(!api||this.busy())return;
    const labels={stop:'Stopping Studio…',recover:'Reconnecting…',add:'Adding project…',render:'Rendering previews…',
      save:'Saving benchmark results…',Blender:'Starting Blender…',Godot:'Starting Godot…'};
    this.busy.set(action);
    clearTimeout(this.timer);
    this.failed.set(false);
    this.message.set(labels[action]);
    try {
      if(action==='render'){
        const {value,error}=await api.render();
        if(error)this.notice(error,true);
        else this.notice(value?'Rendered '+value.triangles.toLocaleString()+' triangles in '+value.seconds+' s. Saved in Finder.':'');
      }else if(action==='Godot'||action==='Blender'){
        const {value,error}=await api.compare(action);
        if(error)this.notice(error,true);
        else if(value){
          this.state.update(s=>s&&({...s,reports:{...s.reports,[action]:value}}));
          this.notice(action+' benchmark complete.');
        }
      }else{
        const {value,error}=await api[action]();
        if(error)this.notice(error,true);
        else this.notice(!value?'':action==='add'?'Project registered. Select it in the project menu.':
          action==='save'?'Benchmark results saved.':'Studio reconnected.');
        return !!value;
      }
    }catch{this.notice('Desktop could not finish this action. Try again.',true);}
    finally{this.busy.set('');void this.refresh();}
    return false;
  }
}
