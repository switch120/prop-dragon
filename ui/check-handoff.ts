import {Component,computed,input,signal} from '@angular/core';
import {agentPrompt,type CheckBrief} from '../api/asset-checks';

@Component({selector:'pd-check-handoff',template:`
  <button class="handoff" aria-haspopup="dialog" [disabled]="pending()" (click)="open(sheet)">Handle with my agent</button>
  <dialog #sheet aria-label="Handle with my agent" (close)="includeNote.set(false);notice.set('')">
    <div class="top"><h2>Handle with my agent</h2><button (click)="sheet.close()">Back to review</button></div>
    <p>Open this game’s folder in Codex, Claude or your usual agent. Paste the prompt into a new or existing chat to get a plan before making changes.</p>
    <div class="brief-asset"><b>{{brief().title}}</b> · {{brief().path}}</div>
    <small>Includes the project name, relative paths and measurements. @if(brief().comparison){Includes this comparison and any saved review and preference. }No model files or chat history. Nothing is sent automatically.</small>
    @if(note()){
      <label><input type="checkbox" [checked]="includeNote()" (change)="includeNote.set(!includeNote());notice.set('')">Include my private note and any recorded timings</label>
    }
    <textarea #draft readonly aria-label="Agent prompt" [value]="prompt()" spellcheck="false"></textarea>
    <div class="actions"><button class="primary" (click)="copy(draft)">Copy prompt</button>
      <button (click)="save()">Save text file</button>
      <small role="status">{{notice()}}</small>
    </div>
  </dialog>`,styles:`
  button{color:var(--ink);background:var(--raised);border:1px solid #464c55;border-radius:7px;padding:7px 10px;font-size:13px;font-weight:600}
  button:hover{border-color:var(--copper)}
  button:disabled{opacity:.55;cursor:wait}
  .handoff{color:var(--copper);border-color:#78523c;background:#372c26}
  dialog{width:min(750px,94vw);max-height:92dvh;overflow:auto;padding:clamp(14px,3vw,24px);font-size:14px;line-height:1.45}
  .top,.actions,label{display:flex;align-items:center;flex-wrap:wrap;gap:10px}
  .top{justify-content:space-between}
  h2{font-size:19px;margin:0}
  p{margin:12px 0}
  .brief-asset{color:var(--copper);overflow-wrap:anywhere;margin-bottom:5px}
  small{display:block;font-size:13px;color:var(--muted)}
  label{margin-top:10px;cursor:pointer;flex-wrap:nowrap}
  input{accent-color:var(--copper);flex-shrink:0;margin:0;width:16px;height:16px}
  textarea{display:block;width:100%;height:clamp(170px,42dvh,480px);margin:12px 0;padding:12px;background:var(--base);color:var(--ink);border:1px solid var(--line);border-radius:8px;font:13px/1.5 var(--mono);resize:vertical}
  .primary{background:var(--copper);color:#2b1a0e}
  .actions small{flex:1;min-width:145px}
  `})
export class CheckHandoff{
  brief=input.required<CheckBrief>();
  note=input('');
  pending=input(false);
  includeNote=signal(false);
  notice=signal('');
  prompt=computed(()=>agentPrompt({...this.brief(),note:this.includeNote()?this.note():undefined}));
  open(sheet:HTMLDialogElement){
    this.includeNote.set(false);this.notice.set('');sheet.showModal();
  }
  async copy(text:HTMLTextAreaElement){
    const current=this.prompt();
    try{
      await navigator.clipboard.writeText(current);
      if(current===this.prompt())this.notice.set('Copied. Paste into your game’s chat.');
    }catch{
      if(current!==this.prompt())return;
      text.focus();text.select();this.notice.set('Select Copy from the text menu or press ⌘C / Ctrl+C.');
    }
  }
  save(){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([this.prompt()+'\n'],{type:'text/plain;charset=utf-8'}));
    a.download='prop-dragon-check.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    this.notice.set('Download started. Attach the file in your agent chat.');
  }
}
