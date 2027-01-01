import {signal} from '@angular/core';

// A failed note is private to this device. It never enters the project entry,
// upload queue, report, or Copper context until the member explicitly saves it.
export type NoteDraft={text:string;base:string;at:number;persisted:boolean};

export class NoteDrafts {
  private prefix:string;
  readonly records=signal(new Map<string,NoteDraft>());
  constructor(owner:string,project:string){
    this.prefix='pd-failed-note-v1:'+JSON.stringify([owner,project])+':';
  }
  load(){
    const found=new Map<string,NoteDraft>();
    try{
      for(let i=0;i<localStorage.length;i++){
        const key=localStorage.key(i);
        if(!key?.startsWith(this.prefix))continue;
        try{
          const value=JSON.parse(localStorage.getItem(key)||'null');
          if(typeof value?.text==='string'&&value.text.length<=600&&typeof value.base==='string'&&Number.isSafeInteger(value.at))
            found.set(key.slice(this.prefix.length),{text:value.text,base:value.base,at:value.at,persisted:true});
        }catch{/* An unreadable draft must not prevent the saved project from opening. */}
      }
    }catch{/* Storage may be disabled. */}
    this.records.set(found);
  }
  remember(id:string,base:string,text:string){
    const draft={text,base,at:Date.now(),persisted:false};
    try{
      localStorage.setItem(this.prefix+id,JSON.stringify({text,base,at:draft.at}));
      draft.persisted=true;
    }catch{/* The editor offers a manual copy when persistence fails. */}
    this.records.update(all=>new Map(all).set(id,draft));
  }
  forget(id:string,draft:NoteDraft){
    if(this.records().get(id)!==draft)return;
    try{
      const raw=localStorage.getItem(this.prefix+id);
      if(raw){
        const saved=JSON.parse(raw);
        // Another window may have saved a different draft while this one was open.
        if(saved.at===draft.at&&saved.base===draft.base&&saved.text===draft.text)localStorage.removeItem(this.prefix+id);
      }
    }catch{if(draft.persisted)return;}
    this.records.update(all=>{const next=new Map(all);next.delete(id);return next;});
  }
  clear(){
    this.load();
    for(const [id,draft]of this.records())this.forget(id,draft);
  }
}
