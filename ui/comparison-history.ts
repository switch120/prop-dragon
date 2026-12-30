import {Component,effect,input,signal} from '@angular/core';
import type {Asset} from './findings';
import {digest} from './feedback-compare';
import {projectDecisions} from './comparison-decisions';

export const comparisonRevision=signal(0);

@Component({selector:'pd-comparison-history',template:`
  @if(rows().length){
    <div class="history">
      <strong>Saved comparisons · This device</strong>
      @for(row of rows(); track row.key){
        <details>
          <summary>{{row.choice}} · {{row.copy||'Copy '+row.digest.slice(0,8)}}</summary>
          @if(row.note){<p>{{row.note}}</p>}
          <small>Choose the same copy to reopen both views. File ID {{row.digest.slice(0,12)}}</small>
        </details>
      }
    </div>
  }`,styles:`
    :host{display:block;min-width:0;max-width:100%}
    .history{font-size:13px;overflow-wrap:anywhere;margin-block:6px;padding:10px 12px;border-left:2px solid var(--copper);background:var(--raised);border-radius:4px}
    summary{color:var(--copper);cursor:pointer;padding:5px 0}
    p{white-space:pre-wrap;margin:4px 0 8px;max-height:12em;overflow:auto}
    small{color:var(--muted)}
  `})
export class ComparisonHistory{
  scope=input.required<string>();
  asset=input.required<Asset>();
  resolve=input.required<(id:string,version:string)=>string>();
  rows=signal<ReturnType<typeof projectDecisions>>([]);
  constructor(){
    effect(cleanup=>{
      comparisonRevision();
      const asset=this.asset(),scope=this.scope(),resolve=this.resolve();
      const controller=new AbortController();
      cleanup(()=>controller.abort());
      this.rows.set([]);
      void this.match(asset,scope,resolve,controller.signal);
    });
  }
  private async match(asset:Asset,scope:string,resolve:(id:string,v:string)=>string,signal:AbortSignal){
    try{
      const candidates=projectDecisions(localStorage,scope,asset.bytes);
      if(!candidates.length)return;
      let hash=asset.fileHash;
      if(!hash){
        const url=resolve(asset.id,String(asset.version??asset.mtime));
        if(!url)return;
        const r=await fetch(url,{signal,cache:'no-store'});
        if(!r.ok)return;
        const data=await r.arrayBuffer();
        if(data.byteLength!==asset.bytes)return;
        hash=await digest(data);
      }
      if(!signal.aborted)this.rows.set(candidates.filter(row=>row.source===hash));
    }catch{/* Unverified files must never display another model's history. */}
  }
}
