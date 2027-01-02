import {planLabel} from './plan-label';
import {WorkspaceFrame} from './frame';
import {Component, computed, input, output, DestroyRef, ElementRef, HostListener, inject, signal, ViewChild, viewChild, afterRenderEffect} from '@angular/core';
import type {BillingMode} from '../shared/membership';
import {DatePipe,DecimalPipe,CurrencyPipe} from '@angular/common';
import {Icon} from './icon';
import {Desktop, Preferences, type ChatProvider, type GenerationPreference, type Page, type Profile, type Report} from './desktop';
import {MeshyPlugin} from './meshy-plugin';
import {account,refreshAccount as refreshWebAccount} from './pilot';
import {Membership} from './membership';
import {CreditTools} from './credit-tools';
import {MemberDirectory} from './members';

function nameError(value:string,limit:number){
  if(/[\p{Cc}\p{Cs}]/u.test(value))return 'Remove invalid or control characters.';
  return Array.from(value.trim()).length>limit?'Use up to '+limit+' characters.':'';
}

@Component({
  selector:'pd-settings', imports:[Membership,CreditTools,Icon,DatePipe,DecimalPipe,CurrencyPipe,MemberDirectory,MeshyPlugin],
  templateUrl:'./settings.html',styleUrl:'./settings.css'
})
export class Settings {
  readonly planLabel=planLabel;
  @ViewChild('modal') modal!:ElementRef<HTMLDialogElement>;
  private membership=viewChild(Membership);
  private plansRequested=signal(false);
  frame=inject(WorkspaceFrame);
  desktop=inject(Desktop);
  webAccount=account;
  billingMode=input<BillingMode>();
  replay=output<void>();
  aiMetrics=output<void>();
  webBusy=signal(false);
  webError=signal('');
  usageBusy=computed(()=>this.desktop.hasUsage?this.desktop.usageBusy():this.webBusy()||!!this.membership()?.busy());
  usageError=computed(()=>this.desktop.hasUsage?this.desktop.usageError():this.webError());
  async refreshUsage(force=false){
    if(this.desktop.hasUsage)return this.desktop.syncUsage(force);
    if(!account()||this.webBusy())return;
    this.webError.set('');
    this.webBusy.set(true);
    try{
      const panel=this.membership();
      if(force&&panel)await panel.request('status',undefined,true);
      else await refreshWebAccount();
    }
    catch{this.webError.set('Could not refresh usage.');}
    finally{this.webBusy.set(false);}
  }
  prefs=inject(Preferences);
  gameStart=input(false);
  // Game workspaces have always started on Home unless the user chooses otherwise.
  startsHome=computed(()=>this.prefs.home()||(!this.prefs.explicitStartup()&&this.gameStart()));
  pools=[{key:'agent',name:'Agent',icon:'copper-chat'},{key:'render',name:'Render',icon:'box'}] as const;
  refill=signal<{pool:'agent'|'render';cents:number;revision:string}|null>(null);
  page=signal<Page>('General');
  showing=signal(false);
  providerBusy=signal(false);
  providerNotice=signal('');
  async setProvider(select:HTMLSelectElement){
    const api=this.desktop.api;
    if(this.desktop.accountLocked()||!api?.provider||this.providerBusy())return;
    this.providerBusy.set(true);
    this.providerNotice.set('');
    try{
      const result=await api.provider(select.value as ChatProvider);
      if(!result.value)throw Error();
      await this.desktop.refresh();
      this.providerNotice.set('Saved. Quit and reopen the app to switch Copper providers.');
    }catch{
      select.value=this.desktop.state()?.provider??'default';
      this.providerNotice.set('Could not save your chat provider.');
    }finally{this.providerBusy.set(false);}
  }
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
  generation=signal<GenerationPreference|null>(null);
  generationBusy=signal(false);
  generationError=signal('');
  canSave=computed(()=>!this.desktop.accountLocked()&&this.unsaved()&&!this.displayError()&&!this.studioError()&&!this.saving()&&!this.desktop.accountBusy());
  maximum(report:Report){return Math.max(...report.results.flatMap(row=>row.samples));}
  constructor(){
    // On a cold Desktop launch the membership panel arrives with the first usage response.
    afterRenderEffect(()=>{
      if(!this.plansRequested())return;
      const dialog=this.modal.nativeElement;
      if(!this.showing()||!dialog.open||this.page()!=='Usage'){
        this.plansRequested.set(false);
        return;
      }
      const panel=this.membership();
      if(!panel)return;
      this.plansRequested.set(false);
      dialog.scrollTop=0;
      dialog.querySelector('.content')?.scrollTo(0,0);
      panel.expand();
    });
    const off=this.desktop.api?.settings(tab=>this.open(tab));
    if(off)inject(DestroyRef).onDestroy(off);
  }
  @HostListener('window:keydown',['$event'])
  shortcut(event:KeyboardEvent) {
    // Usage opens as a nonmodal workspace page. Escape should leave it just
    // as it would the settings dialog, unless a child has taken the key.
    if(event.key==='Escape'&&!event.defaultPrevented&&!event.repeat&&this.frame.page()==='Usage'&&
      this.page()==='Usage'&&this.modal.nativeElement.open&&!document.querySelector('dialog:modal,:popover-open')){
      event.preventDefault();
      this.frame.leave();
      return;
    }
    if(!event.metaKey && !event.ctrlKey)return;
    if(event.key===',' || (event.shiftKey && event.key.toLowerCase()==='d')){
      event.preventDefault();
      this.open(event.key===','?'General':'Performance');
    }
  }
  backdrop(event:MouseEvent) {
    if(event.target===this.modal.nativeElement)this.modal.nativeElement.close();
  }
  openPlans(){
    this.open('Usage');
    this.plansRequested.set(true);
  }
  open(tab:Page='General'){
    if(tab==='Performance'&&this.desktop.browser)return;
    if(tab==='Members'&&!this.desktop.admin())return;
    if(tab==='Account'&&!this.desktop.hasAccount)return;
    if(tab==='Usage'&&!this.desktop.hasUsage&&!account())return;
    const dialog=this.modal.nativeElement;
    if(!dialog.open && document.querySelector('dialog:modal'))return;
    if(dialog.open && this.page()===tab)return;
    this.refill.set(null);
    this.desktop.refillNotice.set('');
    this.page.set(tab);
    this.showing.set(true);
    if(tab==='Usage'&&!dialog.open)this.frame.open('Usage',dialog);
    else if(!dialog.open)dialog.showModal();
    void this.desktop.refresh();
    if(tab==='Account')this.refreshAccount();
    if(tab==='Usage')void this.refreshUsage();
  }
  refreshAccount(){
    this.justSaved.set(false);
    void this.desktop.refreshMember();
    void this.desktop.syncDevice();
    void this.syncGeneration();
  }
  async syncGeneration(previous?:GenerationPreference){
    const api=this.desktop.api;
    if((previous&&this.desktop.accountLocked())||!api?.generation||this.generationBusy())return;
    this.generationBusy.set(true);
    const fallback='Could not verify your generation privacy setting. Reload it and try again.';
    try{
      const {value,error}=await (previous?
        api.saveGeneration({privateOnly:!previous.privateOnly,revision:previous.revision}):api.generation());
      this.generation.set(value??null);
      this.generationError.set(value===undefined?error||fallback:
        value?.conflict?'This setting changed elsewhere. We loaded the latest choice. Check it before trying again.':'');
    }catch{
      this.generation.set(null);
      this.generationError.set(fallback);
    }finally{this.generationBusy.set(false);}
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
