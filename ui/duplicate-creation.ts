import {Component,DestroyRef,inject,Injectable,input,signal} from '@angular/core';
import {memberRequest} from './pilot';
import type {Revision} from './revisions';
import {Desktop} from './desktop';
import {StudioLibrary} from './studio-library';

type Duplicate={key:string;revision:Revision;name:string;bytes:string};

@Injectable({providedIn:'root'})
export class DuplicateOpener {
  open!:(copy:Duplicate)=>Promise<void>;
}

@Component({
  selector:'pd-duplicate-creation',
  template:`
    <button type="button" class="copy" aria-haspopup="dialog" [disabled]="blocked()||pending()"
      (click)="begin(dialog,field)">Duplicate to My Creations</button>
    <small>{{blocked()?'Connect and finish syncing before making a copy.':'Edits auto-sync to this model. Duplicate first to try a different finish.'}}</small>
    <dialog #dialog aria-labelledby="duplicate-heading" (cancel)="pending()&&$event.preventDefault()">
      <form (submit)="$event.preventDefault();save(dialog,field)">
        <h2 id="duplicate-heading">Duplicate to My Creations</h2>
        <p>Keep <strong>{{original}}</strong> unchanged. A private copy of v{{base}} opens with its own history. No credits used.</p>
        <label for="copy-name">New model name</label>
        <input #field id="copy-name" required maxlength="40" aria-describedby="copy-hint" [readOnly]="pending()"
          (input)="field.setCustomValidity('');issue.set('')" autocomplete="off">
        <small id="copy-hint">Use letters A–Z, numbers, spaces or hyphens.</small>
        <p>Copies the shape, finish and any original reference. Attached files, chat and earlier versions stay with the original.</p>
        @if(issue()){<p role="alert">{{issue()}}</p>}
        @if(pending()){<p role="status">Creating private copy…</p>}
        <div>
          <button type="button" [disabled]="pending()" (click)="dialog.close()">Cancel</button>
          <button class="create" type="submit" [disabled]="pending()">Create and open copy</button>
        </div>
      </form>
    </dialog>
  `,
  styles:`
    :host{display:block;margin-bottom:12px}
    button{font-size:13px;font-weight:600;padding:9px 12px;border-radius:8px}
    button:disabled{opacity:.56}
    .copy{width:100%;border:1px solid #79523e;color:var(--copper);background:#332a25}
    .copy:hover:enabled{background:#493222}
    small{display:block;color:#b3bbc5;font-size:12px;margin-top:6px;line-height:1.45;min-height:2.9em}
    h2{margin:0;font-size:19px}
    p{margin:14px 0;line-height:1.5;font-size:14px;overflow-wrap:anywhere}
    label{font-size:13px;font-weight:600}
    input{display:block;margin-top:6px;padding:10px;width:100%;border:1px solid #626974;background:var(--base);color:var(--ink);border-radius:8px}
    [role=alert]{color:#ffb088}
    div{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
    .create{background:var(--copper);color:#211913}
    .create:hover:enabled{background:#ffc193}
  `
})
export class DuplicateCreation {
  modelId=input.required<string>();
  source=input.required<string>();
  version=input.required<number>();
  name=input.required<string>();
  blocked=input.required<boolean>();
  private lifetime=inject(DestroyRef);
  private library=inject(StudioLibrary);
  private desktop=inject(Desktop);
  private opener=inject(DuplicateOpener);
  private key='';
  original='';
  base=0;
  pending=signal(false);
  issue=signal('');

  begin(dialog:HTMLDialogElement,field:HTMLInputElement){
    if(this.blocked()||this.pending())return;
    this.key=this.source();this.base=this.version();
    this.original=this.name().replace(/\.glb$/i,'');
    field.value=this.original.slice(0,35).trimEnd()+' copy';
    field.setCustomValidity('');this.issue.set('');
    dialog.showModal();field.select();
  }

  async save(dialog:HTMLDialogElement,field:HTMLInputElement){
    if(this.pending())return;
    const title=field.value.trim();
    if(!/^[a-z0-9 -]{1,40}$/i.test(title)||!/[a-z0-9]/i.test(title)||title.toLowerCase()===this.original.toLowerCase()){
      field.setCustomValidity('Choose a different name using letters A–Z or numbers, with optional spaces or hyphens.');
      field.reportValidity();return;
    }
    const {key,base}=this;
    if(this.blocked()||key!==this.source()||base!==this.version()){
      this.issue.set('The model changed. Cancel and check the synced version before making a copy.');return;
    }
    this.pending.set(true);this.issue.set('');
    try{
      const verify=this.library.check(this.modelId());
      const result:Duplicate=await memberRequest({op:'duplicate',key,base,title,...(!this.desktop.browser?{portable:true}:{})});
      if(this.lifetime.destroyed)return;
      verify();
      if(this.source()!==key||this.blocked()||this.version()!==base){
        this.issue.set('Copy saved in My Creations. Reopen it there when your current changes are synced.');return;
      }
      await this.opener.open(result);
      if(dialog.open)dialog.close();
    }catch(e){
      this.issue.set((e instanceof Error?e.message+' ':'')+'Check My Creations before trying again.');
    }finally{this.pending.set(false);}
  }
}
