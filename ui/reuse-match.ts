import {Component,computed,input,signal} from '@angular/core';
import {stock} from './stock.generated';
import {starterAssets,type Theme,type Recipe} from './foundation';
import {downloadFile} from './foundation-vault';
import type {Starter} from './reuse';

type Prop=typeof stock[number];
export function getProp(item:Prop){
  const bytes=Uint8Array.from(atob(item.base64),c=>c.charCodeAt(0));
  downloadFile(new Blob([bytes],{type:'model/gltf-binary'}),item.id+'.glb');
}

// Exact words only. Do not send the brief to a search provider.
@Component({selector:'pd-reuse-match',template:`
  @if(match();as item){
    <div>Included starter · download the GLB here
      <button type="button" (click)="download(item)">Download {{'model' in item?item.model:item.title}} · 0 credits</button>
      <span role="status">@if(downloaded()===item.id){Download started · {{item.id}}.glb. Check your downloads.}</span>
    </div>
    @if(error()){<p role="alert">{{error()}}</p>}
  }
`,styles:`
  div{background:#192e2b;border:1px solid #314944;padding:10px 12px;border-radius:9px;color:var(--mint);font-size:12px;margin:10px 0}
  button{display:block;text-align:left;color:var(--ink);font-size:14px;padding:6px 0 0;font-weight:600}
  button:hover{text-decoration:underline}
  span:not(:empty){display:block;margin-top:6px;overflow-wrap:anywhere}
`})
export class ReuseMatch{
  brief=input.required<string>();
  theme=input<Theme>('forest');
  version=input<Recipe['v']>();
  error=signal('');
  downloaded=signal('');
  match=computed(()=>{
    const words=new Set(this.brief().toLowerCase().match(/[a-z]+/g));
    return stock.find(item=>words.has(item.key))??
      starterAssets(this.theme(),this.version()).find(slot=>slot.path.endsWith('.glb')&&words.has(slot.model.toLowerCase()));
  });
  async download(item:Starter|Prop){
    this.error.set('');
    this.downloaded.set('');
    try{
      if('base64' in item)getProp(item);
      else{
        const bytes=await (await import('./foundation-art')).starterFile(item.recipe,item.path);
        downloadFile(new Blob([bytes],{type:'model/gltf-binary'}),item.id+'.glb');
      }
      this.downloaded.set(item.id);
    }catch{this.error.set('Unable to prepare this starter. Please try again.');}
  }
}
