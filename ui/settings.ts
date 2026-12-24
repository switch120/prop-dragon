import {Component, computed, DestroyRef, ElementRef, HostListener, inject, signal, ViewChild} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import {Icon} from './icon';
import {Desktop, Preferences, type Page, type Profile, type Report} from './desktop';
import {MemberDirectory} from './members';

function nameError(value:string,limit:number){
  if(/[\p{Cc}\p{Cs}]/u.test(value))return 'Remove invalid or control characters.';
  return Array.from(value.trim()).length>limit?'Use up to '+limit+' characters.':'';
}

@Component({
  selector:'pd-settings', imports:[Icon,DatePipe,DecimalPipe,MemberDirectory],
  templateUrl:'./settings.html',styleUrl:'./settings.css'
})
export class Settings {
  @ViewChild('modal') modal!:ElementRef<HTMLDialogElement>;
  desktop=inject(Desktop);
  prefs=inject(Preferences);
  page=signal<Page>('General');
  showing=signal(false);
  // Merge fresh account data only into untouched fields. Never persist a draft to disk.
  private draft=signal<{id:string;values:Partial<Profile>}|null>(null);
  private saved=computed<Profile>(()=>{
    const member=this.desktop.member();
    return {displayName:member?.displayName??'',studioName:member?.studioName??'',notifyReviews:member?.notifyReviews??true};
  });
  private changed=computed(()=>{
    const draft=this.draft();
    return draft&&draft.id===this.desktop.member()?.id?draft.values:{};
  });
  profile=computed(()=>({...this.saved(),...this.changed()}));
  unsaved=computed(()=>{
    const value=this.profile(),saved=this.saved();
    return value.displayName!==saved.displayName||value.studioName!==saved.studioName||value.notifyReviews!==saved.notifyReviews;
  });
  displayError=computed(()=>nameError(this.profile().displayName,60));
  studioError=computed(()=>nameError(this.profile().studioName,80));
  saving=signal(false);
  justSaved=signal(false);
  canSave=computed(()=>this.unsaved()&&!this.displayError()&&!this.studioError()&&!this.saving()&&!this.desktop.accountBusy());
  maximum(report:Report){return Math.max(...report.results.flatMap(row=>row.samples));}
  constructor(){
    const off=this.desktop.api?.settings(tab=>this.open(tab));
    if(off)inject(DestroyRef).onDestroy(off);
  }
  @HostListener('window:keydown',['$event'])
  shortcut(event:KeyboardEvent) {
    if(!event.metaKey && !event.ctrlKey)return;
    if(event.key===',' || (event.shiftKey && event.key.toLowerCase()==='d')){
      event.preventDefault();
      this.open(event.key===','?'General':'Performance');
    }
  }
  backdrop(event:MouseEvent) {
    if(event.target===this.modal.nativeElement)this.modal.nativeElement.close();
  }
  open(tab:Page='General'){
    if(tab==='Members'&&!this.desktop.admin())return;
    if(tab==='Account'&&!this.desktop.hasAccount)return;
    const dialog=this.modal.nativeElement;
    if(!dialog.open && document.querySelector('dialog[open]'))return;
    if(dialog.open && this.page()===tab)return;
    this.page.set(tab);
    this.showing.set(true);
    if(!dialog.open)dialog.showModal();
    void this.desktop.refresh();
    if(tab==='Account')this.refreshAccount();
  }
  refreshAccount(){
    this.justSaved.set(false);
    void this.desktop.refreshMember();
    void this.desktop.syncDevice();
  }
  edit<K extends keyof Profile>(field:K,value:Profile[K]){
    const member=this.desktop.member();
    if(!member||this.saving())return;
    const values:Partial<Profile>={...this.changed(),[field]:value};
    if(value===this.saved()[field])delete values[field];
    this.draft.set({id:member.id,values});
    this.justSaved.set(false);
  }
  revert(){
    this.draft.set(null);
    this.justSaved.set(false);
  }
  async saveProfile(){
    if(!this.canSave())return;
    const {displayName,studioName,notifyReviews}=this.profile();
    this.saving.set(true);
    try{
      if(await this.desktop.saveProfile({displayName:displayName.trim(),studioName:studioName.trim(),notifyReviews})){
        this.draft.set(null);
        this.justSaved.set(true);
      }
    }finally{this.saving.set(false);}
  }
}
