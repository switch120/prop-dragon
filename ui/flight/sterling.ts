import {Component,input} from '@angular/core';
import {base64} from '../collection';
import {GameFile} from '../game-download';
import portrait from './starter/portrait.webp';

@Component({
  selector:'pd-sterling',imports:[GameFile],
  template:`
    @if(!compact()){<img [src]="image" alt="" width="72" height="72">}
    <div><strong>Sterling</strong> · Reusable dragon
      <small>Rigged · 3 animations · 0 credits</small>
      <a [pdGameFile]="'sterling-model'" #model="gameFile" aria-label="Download Sterling GLB">{{model.loading()?'Preparing…':'Download GLB ↓'}}</a>
    </div>`,
  styles:`
    :host{display:flex;align-items:center;gap:10px;color:#edf8ff;font-size:13px;line-height:1.35}
    img{object-fit:contain}small{display:block;font-size:12px;color:#bed3e1}
    a{display:inline-block;padding:6px 0;color:var(--mint);font-weight:bold;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
    a:focus-visible{outline:2px solid var(--mint)}
    @media(max-width:600px){img{width:44px;height:56px}:host{gap:4px}a{padding:12px 0}}`
})
export class Sterling{
  compact=input(false);
  image='data:image/webp;base64,'+base64(portrait);
}
