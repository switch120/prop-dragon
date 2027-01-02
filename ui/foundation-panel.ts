import {loadDrafts,storeDraft,removeDraft,type GameDraft} from './game-drafts';
import {assign,compatible,label,matchPiece,type Piece,type Source,type Binding,type Fits} from './game-pieces';
import {roles} from './foundation';
import type {ProjectFiles} from './project-files';
import {estimate} from './credit-estimate';
import {activateGame,GameControls} from './game-controls';
import {TrailProgress} from './trail-route';
import {Component,HostListener,ElementRef,computed,effect,signal,viewChild,input,output,afterRenderEffect,untracked} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {fitStarter,type Starter,type PrivateModel} from './reuse';
import {Icon} from './icon';
import {choiceTip,guidance,localPreview,objectiveLabel,speedLabel} from './foundation-guidance';
import {changes,saveComparison,savedComparison} from './game-change';
import {gameKits} from './game-kits';
import {firstAction,keyboardStart,playHelp,type PlayPhase,illustrated,turnBased,suggestedSeconds,instructions,brief,catalog,initial,keys,modes,palettes,valid,type Mode,type Recipe} from './foundation';
import type {ProjectBrief,Workbench} from './workbench';
import {downloadFile,remember,history,getAsset,kitTitle,type Kit} from './foundation-vault';
import {account,memberRequest} from './pilot';

// Style can change on the live canvas. Only a change to the world or rules
// requires new simulation state and event handlers.
function sameScene(a:Recipe,b:Recipe){
  return JSON.stringify(a.swaps)===JSON.stringify(b.swaps)&&a.mode===b.mode&&a.v===b.v&&a.scenario===b.scenario&&a.theme===b.theme&&
    a.seed===b.seed&&a.speed===b.speed&&a.seconds===b.seconds&&a.fits===b.fits&&a.count===b.count;
}
function sameRecipe(a:Recipe|undefined,b:Recipe){
  return !!a&&sameScene(a,b)&&!!a.pixel===!!b.pixel;
}

@Component({selector:'pd-foundation',imports:[GameControls,Icon,NgTemplateOutlet],templateUrl:'./foundation-panel.html',styleUrl:'./foundation-panel.css'})
export class FoundationPanel {
  bench=input.required<Workbench>();
  local=signal(false);
  names=input.required<string[]>();
  opened=output<string>();
  projects=input<{id:string;key:string;name:string;design:string;cloud:boolean;game?:ProjectBrief}[]>([]);
  games=computed(()=>this.projects().filter(p=>p.game));
  dismissedPreview=output<string|undefined>();
  private nextProject?:string;
  finishPreview(){
    const next=this.scope===this.owner()?this.nextProject:undefined;
    this.nextProject=undefined;
    this.close();
    this.dismissedPreview.emit(next);
  }
  onHome=input(false);
  saved=output<ProjectBrief>();
  created=output<{project:ProjectBrief;folder:string}>();
  activeFiles=input<ProjectFiles|null>(null);
  localPieces=input<Source[]>([]);
  picker=viewChild<ElementRef<HTMLDialogElement>>('picker');
  target=signal(0);
  sources=signal<Source[]>([]);
  query=signal('');
  hint=signal('');
  targetLabel=label;
  compatible=compatible;
  pieceMap=signal<Map<string,Piece>>(new Map());
  private mediaReady=computed(()=>{
    const r=this.recipe();
    return !r.swaps||roles.every(role=>!r.swaps?.[role]||this.pieceMap().has(r.swaps[role]!));
  });
  private fitCache=new Map<string,Promise<Fits>>();
  private scope='';
  private loaded=false;
  mapped=computed(()=>roles.map(role=>this.pieceMap().get(this.recipe().swaps?.[role]??'')));
  matches=computed(()=>this.sources().filter(s=>(s.name+' '+s.origin).toLowerCase().includes(this.query().trim().toLowerCase())));
  private guard(){
    if(this.scope!==this.owner()||!this.open())throw Error('Project changed. Reopen the game.');
  }
  private register(p:Piece){
    this.pieceMap.update(items=>new Map(items).set(p.hash,p));
    this.addSources([{name:p.name,origin:'In this preview',hash:p.hash,model:!p.preview,preview:p.preview,load:async()=>p.file}]);
  }
  private addSources(items:Source[]){
    this.sources.update(previous=>{
      const all=[...previous];
      for(const item of items){
        const found=all.find(s=>item.hash?s.hash===item.hash:s.name===item.name&&s.origin===item.origin&&s.model===item.model);
        if(!found)all.push(item);
        else if(found.remote&&!item.remote)all[all.indexOf(found)]=item;
        else if(!found.preview&&item.preview)found.preview=item.preview;
      }
      return all;
    });
  }
  private async fetchSources(){
    if(this.loaded)return;
    this.guard();
    const {projectSources}=await import('./piece-library');
    const list=await projectSources(this.scope);
    for(const row of this.bench().projects().filter(p=>p.key!=='workshop')){
      this.guard();
      list.push(...await projectSources(this.scope,row));
    }
    this.guard();this.addSources(list);this.addSources(this.localPieces());this.loaded=true;
  }
  private async onlineSources(){
    const {creations,concepts,projectSources}=await import('./piece-library');
    const loaded:Source[]=[];
    let failures=0;
    const add=async (load:()=>Promise<Source[]>)=>{
      this.guard();
      try{loaded.push(...await load());}catch{failures++;}
    };
    await add(()=>creations(!this.bench().desktop.browser));
    for(const row of this.bench().projects().filter(p=>!p.local&&p.key!=='workshop')){
      if(this.bench().syncAvailable())await add(()=>projectSources(this.scope,row,true));
      await add(()=>concepts(row));
    }
    this.guard();this.addSources(loaded);
    this.hint.set(failures?'Some library items could not load. Try again when connected.':loaded.length?'Your cloud pieces are ready.':'No saved images or models found in the cloud.');
  }
  refreshSources(){void this.picking(()=>this.onlineSources());}
  private async picking(work:()=>Promise<void>){
    if(this.busy())return;
    this.busy.set(true);this.hint.set('');
    try{await work();}catch(e){this.hint.set(e instanceof Error?e.message:'Try another file.');}
    finally{this.busy.set(false);}
  }
  pick(i:number){
    this.target.set(i);this.query.set('');this.hint.set('');
    this.picker()?.nativeElement.showModal();
    void this.picking(()=>this.fetchSources());
  }
  private binding(r:Recipe){
    const result:Binding={};
    for(const role of roles){
      const hash=r.swaps?.[role];
      if(!hash)continue;
      const p=this.pieceMap().get(hash);
      if(!p)throw Error('Choose missing artwork in Swap artwork before saving.');
      result[role]=p;
    }
    return result;
  }
  private fitsFor(r:Recipe):Promise<Fits>{
    if(!r.swaps)return Promise.resolve({});
    const key=r.mode+'/'+r.scenario+'/'+JSON.stringify(r.swaps);
    if(!this.fitCache.has(key)){
      const bound=this.binding(r);
      this.fitCache.set(key,import('./piece-fit').then(m=>m.prepareFits(r,bound)).catch(e=>{this.fitCache.delete(key);throw e;}));
    }
    return this.fitCache.get(key)!;
  }
  private async loadPieces(row:ProjectBrief,r:Recipe){
    if(!r.swaps)return;
    const {restorePieces}=await import('./piece-library');
    const result=await restorePieces(this.scope,row,r);
    this.guard();
    for(const piece of Object.values(result))this.register(piece);
    await this.fitsFor(r);
  }
  chooseSource(s:Source){
    void this.picking(async()=>this.applyFile(await s.load(),this.target()));
  }
  chooseFile(input:HTMLInputElement){
    const file=input.files?.[0];input.value='';
    if(file)void this.picking(()=>this.applyFile(file,this.target()));
  }
  useDrawing(file:File,row?:ProjectBrief){
    this.show(row?.name??'',row,undefined,undefined,!!row?.local||!this.bench().connected(),file);
  }
  previewModel(file:File,row:ProjectBrief,index:number){
    this.show(row.name,row,undefined,undefined,!!row.local||!this.bench().connected(),file,index);
  }
  private async applyFile(file:File,index:number,request='',partial=false){
    this.guard();
    const piece=await (await import('./piece-library')).readPiece(file);
    this.guard();
    if(!compatible(this.recipe(),index,!piece.preview))throw Error('Use a picture here. GLB models fit visible pieces in 3D games.');
    const role=roles[index],next=assign(this.recipe(),role,piece.hash);
    this.register(piece);
    await this.fitsFor(next);this.guard();
    const text=piece.name+' → '+label(next,index)+'. '+(piece.preview&&!illustrated(next.mode)&&next.mode!=='platform'?'Your picture faces the camera. ':'')+'Movement and rules stay the same. Preview restarted.';
    if(partial){
      this.note.set({copper:true,text:'No change yet. I can only swap '+label(next,index)+' for '+piece.name+'. Apply just that part?',proposal:{from:this.recipe(),request,next,text,confirmSpeed:false}});
      return;
    }
    this.picker()?.nativeElement.close();
    if(!sameRecipe(this.recipe(),next))this.replaceRecipe(next);
    if(request)this.appliedPrompt.set(request);
    this.note.set({copper:!!request,text});
    this.returnToGame();
  }
  restore(i:number){
    this.replaceRecipe(assign(this.recipe(),roles[i]));
    this.picker()?.nativeElement.close();this.returnToGame();
  }
  private async copperPiece(request:string,r:Recipe){
    await this.fetchSources();
    // Even cached cloud metadata can point to a file that requires a download.
    // Only a separate, explicit picker action may request remote content.
    const match=matchPiece(r,request,this.sources());
    if(!match)return false;
    const {choice,index,partial}=match;
    if(!choice&&!/\b(my|picture|drawing|image|library|asset|model|sprite|uploaded)\b/i.test(request))return false;
    if(!choice||choice.remote||index<0||!compatible(r,index,choice.model)){
      this.target.set(index<0?r.mode==='shooter'?2:0:index);
      this.query.set(choice?.name??'');
      this.hint.set(!choice?'No unique match on this device. Choose a file or a library item.':choice.remote?'This item needs a download. Choose it to load a copy.':index<0?'Choose the part to replace, then select your piece.':'Choose a picture for a 2D game or a visible part in a 3D game.');
      this.picker()?.nativeElement.showModal();
      return true;
    }
    await this.applyFile(await choice.load(),index,request,partial);
    return true;
  }
  private createLocal=viewChild<ElementRef<HTMLButtonElement>>('createLocal');
  private localAttempt=signal(false);
  createGame(){
    if(this.busy())return;
    this.localAttempt.set(true);
    void this.run(async()=>{
      const project=this.record(),create=this.bench().desktop.api?.foundation;
      if(!create||!project?.foundation||this.dirty())return;
      const {value,error}=await create({name:project.name,recipe:project.foundation});
      if(error)throw Error(error);
      if(value){
        this.created.emit({project,folder:value});
        this.dialog().nativeElement.close();
      }
    });
  }
  dialog=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  canvas=viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  open=signal(false);
  recipe=signal<Recipe>(initial);
  scene=computed(()=>this.recipe(),{equal:sameScene});
  record=signal<ProjectBrief|undefined>(undefined);
  name=signal('');
  readonly zipReceipt=signal<{file:string;title:string;palette:string;source:string;original:string}|null>(null);
  private readonly zipButton=viewChild<ElementRef<HTMLButtonElement>>('zipButton');
  private readonly zipResult=viewChild<ElementRef<HTMLElement>>('zipResult');
  private zipDetails(title:string,r:Recipe){
    const saved=this.record()?.foundation;
    const edited=!!saved&&!sameRecipe(saved,r);
    return {title,palette:palettes[r.theme][0],
      source:this.pilot()?'Private preview':!saved||edited?'Unsaved preview':'Saved design',
      original:edited?palettes[saved.theme][0]:''};
  }
  exportInstead(dialog:HTMLDialogElement){
    if(this.busy()||!this.record()?.foundation)return;
    dialog.close();
    this.zipButton()?.nativeElement.focus({preventScroll:true});
    this.download();
  }
  phase=signal<PlayPhase>('opening');
  playHelp=playHelp;
  firstAction=firstAction;
  keyboardStart=keyboardStart;
  suggestedSeconds=suggestedSeconds;
  speedLabel=speedLabel;
  objectives=computed(()=>{
    const r=this.recipe();
    return r.mode==='adventure'&&!r.scenario?'Number to collect':objectiveLabel(r);
  });
  illustrated=illustrated;turnBased=turnBased;
  variants=computed(()=>gameKits.filter(g=>illustrated(g.recipe.mode)&&g.recipe.mode===this.recipe().mode));
  chooseGame(key:string){
    const game=this.variants().find(g=>g.recipe.scenario===key);
    if(game)this.switchGame({...game.recipe});
  }
  starterCount=gameKits.length;
  private saveAction=viewChild<ElementRef<HTMLButtonElement>>('saveAction');
  private saveStatus=viewChild<ElementRef<HTMLElement>>('saveStatus');
  private saveError=viewChild<ElementRef<HTMLElement>>('saveError');
  saving=signal(false);
  private editControl?:HTMLElement;
  private undoFocus=signal<HTMLElement|null>(null);
  jumpToSave(){
    const save=this.saveAction()?.nativeElement;
    if(save)this.focusResult(save);
  }
  // Native focus can scroll even when the sticky footer is already visible.
  // On small screens the footer is in flow and may actually need revealing.
  private focusResult(target:HTMLElement){
    target.focus({preventScroll:true});
    this.keepVisible(target);
  }
  private keepVisible(target:HTMLElement){
    const box=target.getBoundingClientRect(),dialog=this.dialog().nativeElement.getBoundingClientRect();
    if(box.top<dialog.top||box.bottom>dialog.bottom)target.scrollIntoView({block:'nearest'});
  }
  jumpToSettings(sheet:HTMLDialogElement){
    const fields=sheet.querySelector('fieldset');
    fields?.focus({preventScroll:true});
    fields?.scrollIntoView({block:'start'});
  }
  modes=modes;types=keys(modes);themes=keys(palettes);palettes=palettes;
  pilot=signal<PrivateModel|undefined>(undefined);
  slots=computed(()=>catalog(this.recipe()));
  // Keep both controls in the same order and retain focus when a choice changes.
  choices=computed(()=>{
    const r=this.recipe(),base=catalog({...r,fits:0});
    if(illustrated(r.mode))return base.map(slot=>[slot]);
    const other=catalog({...r,fits:7});
    return base.map((slot,i)=>[slot,other[i]]);
  });
  pictures=signal<Record<string,string>>({});
  private pictureSet=computed(()=>this.open()&&!this.library()?this.recipe():undefined,{
    equal:(a,b)=>a===b||!!a&&!!b&&a.mode===b.mode&&a.v===b.v&&a.scenario===b.scenario&&a.theme===b.theme
  });
  advice=computed(()=>{
    const r=this.recipe(),stock=guidance(r,!!this.pilot());
    if(!r.swaps)return stock;
    const i=this.mapped().findIndex(Boolean),piece=this.mapped()[i];
    if(!piece)return stock;
    const name=piece.name,role=label(r,i);
    return {...stock,question:i===0?'Can you follow '+name+' as the scene moves?':
      'Can you spot '+name+' against the background?',
      extra:'Try another palette or compare styles. '+name+' takes the place of '+catalog(r)[i].model+' and keeps its original job.',
      example:'Use my '+name+' as the '+role};
  });
  tips=signal(false);
  private lastChoice=signal<Recipe|null>(null);
  reflection=computed(()=>{
    const from=this.lastChoice();
    return from&&this.tips()&&!this.pilot()?choiceTip(from,this.recipe()):'';
  });
  private dismissed=signal(new Set<string>());
  private tipKey=computed(()=>this.recipe().scenario??this.recipe().mode);
  showQuestion=computed(()=>!this.dismissed().has(this.tipKey()));
  dismissQuestion(){
    this.tips.set(false);
    this.dismissed.update(keys=>new Set(keys).add(this.tipKey()));
  }
  // Focus gates the simulation. Remember which canvas was actually played
  // so a new or restarted scene never inherits the old pause state.
  private played=signal<HTMLCanvasElement|null>(null);
  playing=signal(false);
  paused=computed(()=>!!this.played()&&this.played()===this.canvas()?.nativeElement&&!this.playing());
  score=computed(()=>{
    const text=this.status();
    if(!this.paused())return text.replace(/^Click to play · /,'Select Play preview · ');
    return 'Paused'+(text.startsWith('Paused')?'':' · '+text.replace(/^(Click|Tap) to play · /,''));
  });
  activateGame=activateGame;
  focusGame(el:HTMLCanvasElement){
    this.played.set(el);this.playing.set(true);
  }
  blurGame(el:HTMLCanvasElement){
    el.removeAttribute('tabindex');
    this.playing.set(false);
  }
  @HostListener('window:blur')
  pauseGame(){this.canvas()?.nativeElement.blur();}
  togglePlay(){
    const game=this.canvas()?.nativeElement;
    if(!game)return;
    if(document.activeElement===game)game.blur();
    else activateGame(game);
  }
  // Every Foundation engine advances only while its canvas has focus. Scrolling
  // a dialog (or clicking a button in Safari) doesn't always transfer focus.
  pauseForEdit(event:Event){
    if(event.target instanceof Element&&event.target.closest('canvas,pd-game-controls,.play-toggle'))return;
    const canvas=this.canvas()?.nativeElement;
    if(canvas===document.activeElement)canvas?.blur();
  }
  compareStyle(pixel:boolean){
    if(this.busy())return;
    this.update({pixel});
    this.canvas()?.nativeElement.scrollIntoView({block:'nearest'});
  }
  private reply=viewChild<ElementRef<HTMLElement>>('reply');
  private tipBox=viewChild<ElementRef<HTMLElement>>('tipBox');
  agentCost=computed(()=>{
    const desktop=this.bench().desktop;
    const usage=account()?.usage??(desktop.usageError()?null:desktop.usage());
    return estimate(usage,{agent:2,render:0});
  });
  lastEdit=signal('');
  copied=signal(false);
  copyName=signal('');
  private copySource=signal<Recipe|undefined>(undefined);
  copyBlocked=computed(()=>!this.local()&&(this.bench().full()||this.bench().projectListState()!=='ready'));
  private available(name:string){
    const key=name.toLowerCase();
    return !!name&&name.length<=64&&this.record()?.name.toLowerCase()!==key&&
      !this.names().some(n=>n.trim().toLowerCase()===key);
  }
  copyValid=computed(()=>this.available(this.copyName().trim()));
  startCopy(dialog:HTMLDialogElement,input:HTMLInputElement){
    const row=this.record();
    if(!row?.foundation||this.busy()||this.copyBlocked())return;
    let name='',index=1;
    do{
      const suffix=index===1?' copy':' copy '+index;
      name=row.name.slice(0,64-suffix.length).trimEnd()+suffix;
      index++;
    }while(!this.available(name));
    this.copyName.set(name);
    input.value=name;
    dialog.showModal();
    input.select();
  }
  confirmCopy(dialog:HTMLDialogElement){
    if(!this.copyValid()||this.busy()||this.copyBlocked()||!this.record()?.foundation)return;
    dialog.close();
    this.save(true);
  }
  dirty=computed(()=>!sameRecipe(this.record()?.foundation,this.recipe()));
  private startingRecipe=initial;
  private startingName='';
  // The playing canvas stays mounted across first save and rename. Reserve
  // the project key when a draft opens, before the first local checkpoint.
  private readonly playKey=signal('');
  // Reuse an unconfirmed copy's key until the write is resolved.
  private pendingCopyKey='';
  private readonly trail=computed(()=>{
    const key=this.playKey();
    // A first save must promote the same running preview without remounting it.
    return key?new TrailProgress(this.owner(),key,untracked(this.record)?.foundation):undefined;
  });
  communityGame=signal(false);
  cloudSlotsFull=computed(()=>!!this.open()&&!this.pilot()&&!this.record()&&!this.local()&&this.bench().full());
  prompt=signal('');
  private appliedPrompt=signal('');
  unappliedPrompt=computed(()=>{
    const text=this.prompt().trim();
    return !!text&&text!==this.appliedPrompt();
  });
  readonly unsaved=computed(()=>{
    if(!this.open()||this.pilot())return false;
    if(this.recovered()||this.unappliedPrompt()||this.copySource())return true;
    // A fresh random layout or an untouched Community preview isn't a user edit.
    return this.dirty()&&(!sameRecipe(this.startingRecipe,this.recipe())||
      !this.record()&&this.name().trim()!==this.startingName);
  });
  startType(mode:Mode){
    this.show('',undefined,{...initial,mode,seed:1+Math.floor(Math.random()*99999)});
  }
  forkGame(game:{title:string;recipe:Recipe}){
    this.show(game.title+' remix',undefined,{...game.recipe},undefined,!!this.bench().desktop.api||!this.bench().connected());
    this.startingName=this.name();this.communityGame.set(true);
  }
  private draftId='';
  private stored=false;
  readonly hiddenShelf=signal(false);
  private readonly shelf=viewChild<ElementRef<HTMLDialogElement>>('shelf');
  openDrafts(){
    this.refreshDrafts();
    this.shelf()?.nativeElement.showModal();
  }
  readonly recovered=signal(false);
  // Keep the original revision through repeated interruptions, including
  // when another editor changed the game or the project is unavailable.
  private recoverySource=signal<GameDraft['source']>(undefined);
  private sourceGame(entry:GameDraft){
    const key=entry.source?.key;
    if(!key)return;
    return this.bench().projects().find(row=>row.key===key&&!!row.local===entry.local&&row.foundation&&valid(row.foundation));
  }
  editedDraft(row:ProjectBrief){
    const draft=this.drafts().find(d=>d.source?.key===row.key&&d.local===!!row.local);
    if(!draft||!row.foundation)return;
    const diff=changes(row.foundation,draft.recipe)||'Same visible design';
    return {id:draft.id,diff:draft.source!.rev===row.rev?diff:'Saved game changed · '+diff};
  }
  draftDifference(entry:GameDraft){
    const row=this.sourceGame(entry);
    return row?.foundation?changes(row.foundation,entry.recipe):'';
  }
  readonly stale=computed(()=>{
    const source=this.recoverySource();
    if(!source)return false;
    const row=this.record();
    return !row||!this.bench().projects().some(p=>p.key===source.key&&!!p.local===this.local()&&
      p.rev===source.rev&&p.rev===row.rev&&row.key===p.key&&p.foundation);
  });
  readonly pending=computed(()=>{
    const from=this.record()?.foundation;
    return from&&this.dirty()?changes(from,this.recipe())||'Design settings changed':'';
  });
  readonly savedPieces=computed(()=>{
    const from=this.record()?.foundation;
    return from?catalog(from).map(slot=>from.swaps?.[slot.role]?undefined:slot.id):[];
  });
  requestSave(dialog:HTMLDialogElement){
    if(this.recovered()&&this.record()){
      if(!this.stale()&&this.dirty())dialog.showModal();
    }else this.save();
  }
  confirmUpdate(dialog:HTMLDialogElement){
    dialog.close();
    if(this.recovered()&&this.record()&&this.dirty()&&!this.stale())this.save(false,true);
  }
  private readonly byMode=new Map<Mode,Recipe>();
  private readonly revision=signal(0);
  private readonly notice=signal<{owner:string;text:string}|null>(null);
  private readonly draftOwner=computed(()=>{
    const owner=this.owner();
    return owner==='local'&&(this.bench().connected()||this.bench().desktop.api)?'':owner;
  });
  readonly drafts=computed(()=>{
    this.revision();
    return loadDrafts(this.draftOwner());
  });
  readonly feedback=computed(()=>{
    const message=this.notice();
    return message?.owner===this.owner()?message.text:'';
  });
  readonly storageFailed=signal(false);
  readonly canPark=computed(()=>!!this.draftOwner()&&!this.pilot()&&!this.recipe().swaps&&!this.unappliedPrompt());
  @HostListener('window:storage')
  refreshDrafts(){this.revision.update(n=>n+1);}
  dismissFeedback(){this.notice.set(null);this.hiddenShelf.set(true);}
  private clearDraft(){
    if(!this.draftId||!this.stored)return true;
    if(!removeDraft(this.scope,this.draftId))return false;
    this.stored=false;
    this.refreshDrafts();
    return true;
  }
  private checkpoint(){
    if(!this.open()||this.pilot()||!this.draftOwner()||this.scope!==this.owner())return;
    const name=this.name().trim(),recipe=this.recipe();
    const edited=this.recovered()||!sameRecipe(this.startingRecipe,recipe)||!this.record()&&name!==this.startingName;
    if(!edited||recipe.swaps){
      this.storageFailed.set(!this.clearDraft());
      return;
    }
    this.storageFailed.set(!this.writeDraft());
  }
  private writeDraft(){
    if(!this.draftId||this.scope!==this.owner()||!this.draftOwner())return false;
    const row=this.record();
    const source=this.recoverySource()??(row?.foundation?{key:row.key,rev:row.rev}:undefined);
    const ok=storeDraft(this.scope,{source,id:this.draftId,name:this.name().trim(),recipe:this.recipe(),local:this.local(),updated:Date.now()});
    if(ok){this.stored=true;this.refreshDrafts();}
    return ok;
  }
  resumeDraft(id:string){
    const entry=loadDrafts(this.draftOwner()).find(d=>d.id===id);
    this.refreshDrafts();
    if(!entry||this.open())return;
    // Legacy drafts and missing sources remain independent. Never match by title.
    const row=this.sourceGame(entry);
    this.show(row?.name??entry.name,row,entry.recipe,undefined,entry.local);
    this.recoverySource.set(entry.source);
    this.draftId=entry.id;this.stored=true;
    this.recovered.set(true);
  }
  park(confirm?:HTMLDialogElement){
    if(this.busy()||!this.canPark())return;
    if(!this.writeDraft()){
      this.storageFailed.set(true);
      return;
    }
    this.notice.set({owner:this.scope,text:(this.name().trim()||'Preview')+' set aside on this device for 7 days. No project slot used.'});
    confirm?.close();
    this.dialog().nativeElement.close();
  }
  discardDraft(confirm:HTMLDialogElement){
    if(this.busy()||this.scope!==this.owner())return;
    if(!this.clearDraft()){
      this.storageFailed.set(true);
      return;
    }
    this.draftId='';
    const title=this.name().trim()||'Preview';
    this.notice.set({owner:this.scope,text:this.record()?'Changes discarded. Your saved version of '+title+' is intact.':
      title+' discarded. '+(this.communityGame()?'The original starter is still available.':'No project was created.')});
    confirm.close();
    this.dialog().nativeElement.close();
  }
  requestClose(confirm:HTMLDialogElement,next?:string){
    if(this.busy())return;
    this.nextProject=next;
    if(this.unsaved())confirm.showModal();
    else this.dialog().nativeElement.close();
  }
  previous=signal<Recipe|null>(null);
  muted=signal(false);
  status=signal('');error=signal('');note=signal<{text:string;copper?:boolean;example?:string;proposal?:{from:Recipe;request:string;next:Recipe;text:string;confirmSpeed:boolean}}|null>(null);busy=signal(false);
  kitTitle=kitTitle;
  kitGroups=computed(()=>{
    const record=this.record(),kits=this.kits();
    const own=kits.filter(k=>record&&k.project===record.key);
    const other=kits.filter(k=>!record||k.project!==record.key);
    return [
      {heading:'This game',items:own},
      {heading:record?'Other designs':'Saved designs',items:other}
    ].filter(group=>group.items.length);
  });
  kitStatus(k:Kit){
    const row=this.record();
    if(!row||k.project!==row.key)return 'Preview settings';
    return sameRecipe(row.foundation,k.recipe)?'Matches saved design':'Preview earlier design';
  }
  kitTime(time:number){return new Date(time).toLocaleString();}
  owner(){return account()?.memberId||this.bench().desktop.member()?.id||'local';}
  kits=signal<Kit[]>([]);cursor='';library=signal(false);
  material=signal<{path:string;sha256:string;bytes:number;url?:string}[]>([]);
  private releaseFiles(){
    this.zipReceipt.set(null);
    this.material().forEach(a=>{if(a.url)URL.revokeObjectURL(a.url);});
    this.material.set([]);
  }
  close(){this.byMode.clear();this.note.set(null);this.played.set(null);this.playing.set(false);this.open.set(false);this.fitCache.clear();this.sources.set([]);this.pieceMap.set(new Map());this.playKey.set('');this.pilot.set(undefined);this.releaseFiles();this.library.set(false);}
  async inventory(kit:Kit){
    const files=await (await import('./foundation-godot')).generate(kit.recipe,kit.name,undefined,await this.fitsFor(kit.recipe));
    await remember(this.owner(),kit,files);
    const entries=JSON.parse(new TextDecoder().decode(files['foundation.json'])).assets;
    this.releaseFiles();
    this.material.set(entries.map((a:{path:string})=>{
      const type=a.path.endsWith('.wav')?'audio/wav':a.path.endsWith('.svg')?'image/svg+xml':a.path.endsWith('.png')?'image/png':a.path.endsWith('.jpg')?'image/jpeg':'';
      return {...a,url:type?URL.createObjectURL(new Blob([new Uint8Array(files[a.path])],{type})):undefined};
    }));
  }
  backToPreview(){
    this.library.set(false);
    this.kitRetry.set(null);
    this.error.set('');
  }
  kitRetry=signal<'first'|'more'|null>(null);
  @HostListener('window:online')
  retryKits(){
    const retry=this.kitRetry();
    if(retry&&this.open()&&this.library()&&!this.busy()&&!this.local())this.libraryView(retry==='more');
  }
  libraryView(more=false){
    void this.run(async()=>{
      this.library.set(true);
      this.kitRetry.set(null);
      if(!more){this.cursor='';this.kits.set([]);}
      const data=this.local()?{kits:await history(this.owner())}:
        await memberRequest(more?{op:'kits',cursor:this.cursor}:{op:'kits'}).catch((e:unknown)=>{
          if(e instanceof Error&&/\bsign in\b/i.test(e.message)){
            throw Error('Save your local work and sign in again.');
          }
          this.kitRetry.set(more?'more':'first');
          throw Error(navigator.onLine?'Could not load saved game kits. Try again.':
            'You’re offline. We’ll check for saved game kits when you reconnect.');
        });
      this.cursor=data.cursor||'';
      this.kits.set([...(more?this.kits():[]),...data.kits.filter((k:Kit)=>valid(k.recipe))]);
    });
  }
  reuse(k:Kit){
    void this.run(async()=>{
      if(k.recipe.swaps){
        const source=this.bench().projects().find(r=>r.key===k.project);
        if(!source)throw Error('Open the project containing these game pieces first.');
        await this.loadPieces(source,k.recipe);
      }
      this.replaceRecipe(k.recipe,false);this.backToPreview();await this.inventory(k);this.note.set({text:'Loaded '+k.name+' as a preview. Save to keep these settings here.'});});
  }
  extract(path:string,hash:string){
    void this.run(async()=>downloadFile(await getAsset(this.owner(),hash),path.split('/').pop()!));
  }
  constructor(){
    afterRenderEffect(()=>{
      if(!this.localAttempt()||this.busy())return;
      this.localAttempt.set(false);
      if(!this.dialog().nativeElement.open)return;
      const error=this.saveError()?.nativeElement,button=this.createLocal()?.nativeElement;
      if(error){
        error.focus({preventScroll:true});
        this.reveal(error);
      }else if(button)this.focusResult(button);
    });
    afterRenderEffect(()=>{
      const result=this.zipResult()?.nativeElement;
      if(!result||!this.zipReceipt())return;
      const active=document.activeElement;
      const button=this.zipButton()?.nativeElement;
      if(button&&(active===button||active===document.body)){
        this.keepVisible(result);
        this.keepVisible(button);
      }
    });
    // The submit button is disabled during a save. Give keyboard users
    // a stable starting point even on slow requests. If they move on,
    // preserve their new destination when the result changes footer height.
    afterRenderEffect(()=>{
      if(!this.saving())return;
      const pending=this.busy();
      if(!pending)this.saving.set(false);
      const dialog=this.dialog().nativeElement,status=this.saveStatus()?.nativeElement;
      if(!status||!dialog.open)return;
      const active=document.activeElement;
      if(active!==document.body&&active!==this.saveAction()?.nativeElement&&active!==status&&!active?.matches('.save-copy')){
        if(active instanceof HTMLElement&&active.closest('.footbar')&&dialog.contains(active)){
          this.keepVisible(active);
        }
        return;
      }
      const error=this.saveError()?.nativeElement;
      if(error){
        error.focus({preventScroll:true});
        this.reveal(error);
      }else this.focusResult(status);
    });
    afterRenderEffect(()=>{
      const target=this.undoFocus();
      if(!target)return;
      this.undoFocus.set(null);
      target.focus({preventScroll:true});
      this.reveal(target);
    });
    effect(cleanup=>{
      const r=this.pictureSet();
      this.pictures.set({});
      if(!r)return;
      let cancelled=false;
      cleanup(()=>{cancelled=true;});
      void import('./starter-preview').then(async({comparisonImages})=>{
        if(cancelled)return;
        const images=await comparisonImages(r);
        if(!cancelled)this.pictures.set(images);
      }).catch(()=>{/* Text choices still work if the GPU cannot draw previews. */});
    });
    let lastOwner:string|undefined;
    effect(()=>{
      const owner=this.owner();
      if(lastOwner!==undefined&&lastOwner!==owner){
        this.shelf()?.nativeElement.close();
        this.notice.set(null);this.hiddenShelf.set(false);
      }
      lastOwner=owner;
      if(this.open()&&owner!==this.scope){
        for(const modal of this.dialog().nativeElement.parentElement?.querySelectorAll<HTMLDialogElement>('dialog[open]')??[])modal.close();
        this.close();
        return;
      }
      this.checkpoint();
    });
    effect(cleanup=>{
      if(!this.unsaved()||!this.bench().desktop.browser)return;
      const warn=(event:BeforeUnloadEvent)=>{
        event.preventDefault();
        event.returnValue=true;
      };
      window.addEventListener('beforeunload',warn);
      cleanup(()=>window.removeEventListener('beforeunload',warn));
    });
    afterRenderEffect(()=>{
      if(this.tips())this.reveal(this.tipBox()?.nativeElement);
    });
    // A response adds height below the command. Reveal both the result and
    // its Undo action without taking keyboard focus away from the request.
    afterRenderEffect(()=>{
      if(!this.note()?.copper)return;
      this.reveal(this.reply()?.nativeElement);
    });
    afterRenderEffect(cleanup=>{
      const canvas=this.canvas()?.nativeElement,r=this.scene(),pilot=this.pilot();
      const ready=this.mediaReady();
      if(!canvas||!ready)return;
      this.phase.set('opening');
      const progress=r.scenario==='trail'&&!pilot?this.trail():undefined;
      let disposed=false,stop:(()=>void)|undefined;
      cleanup(()=>{disposed=true;stop?.();});
      untracked(()=>void import('./foundation-play').then(async({play,loadWorld})=>{
        if(disposed)return;
        const fit=pilot?await (await import('./foundation-art')).pilotModel(pilot):undefined;
        if(disposed){fit?.release();return;}
        try{
          const fits=await this.fitsFor(r);
          const adapter=r.swaps?await import('./piece-fit'):undefined;
          const models=adapter&&!illustrated(r.mode)&&r.mode!=='platform'?await adapter.sceneModels(fits):[];
          const custom=adapter?.spriteFiles(r,fits);
          const world=await loadWorld(r,!!fit);
          if(disposed){world?.release();fit?.release();return;}
          const end=play(canvas,r,(s,phase='opening')=>{this.status.set(s);this.phase.set(phase);},()=>this.muted(),fit?.group,world,progress,()=>!!this.recipe().pixel,models,custom);
          stop=()=>{end();fit?.release();};
        }catch(e){fit?.release();throw e;}
      }).catch(()=>{if(!disposed)this.error.set('Preview unavailable. Try downloading the Godot project.');}));
    });
  }
  tryStarter(slot:Starter,row?:ProjectBrief){
    const current=row?.foundation&&fitStarter(slot.id,slot.recipe.theme,row.foundation);
    const next=current||fitStarter(slot.id,slot.recipe.theme);
    if(!next)return;
    this.show(current?row!.name:'',current?row:undefined,next);
    this.note.set({text:slot.model+(current?' · Preview in this project. Save changes to keep the palette and fit.':' · New foundation preview. Your current project stays unchanged.')});
  }
  tryPilot(model:PrivateModel,base?:Recipe){
    const compatible=base&&!illustrated(base.mode)&&base.mode!=='platform'&&base.mode!=='shooter';
    const {swaps,...preview}=compatible?base:initial;
    this.show('Private pilot',undefined,preview,model);
  }
  show(name:string,row?:ProjectBrief,preview?:Recipe,pilot?:PrivateModel,local=!this.bench().connected()||!!row?.local,drawing?:File,slot?:number){
    this.draftId=crypto.randomUUID();this.recoverySource.set(undefined);this.recovered.set(false);this.storageFailed.set(false);
    this.byMode.clear();this.notice.set(null);this.hiddenShelf.set(false);this.stored=false;
    this.nextProject=undefined;this.scope=this.owner();this.loaded=false;this.sources.set([]);this.pieceMap.set(new Map());this.fitCache.clear();
    this.lastChoice.set(null);this.tips.set(false);this.dismissed.set(new Set());this.played.set(null);this.playing.set(false);
    this.editControl=undefined;
    this.startingName='';this.communityGame.set(false);this.local.set(local);
    this.pilot.set(pilot);this.releaseFiles();this.library.set(false);
    this.error.set('');this.note.set(null);this.prompt.set('');this.appliedPrompt.set('');this.previous.set(null);
    this.pendingCopyKey='';
    this.playKey.set(row?.key??'pd-'+crypto.randomUUID());
    this.copySource.set(undefined);
    this.copied.set(false);
    this.lastEdit.set(row?.foundation?savedComparison(this.scope,row):'');
    this.record.set(row);this.name.set(name);this.status.set('');
    const r=preview??row?.foundation??{...initial,seed:1+Math.floor(Math.random()*99999)};
    if(!valid(r)){this.error.set('This recipe needs a newer version of Studio.');}
    else{this.startingRecipe=r;this.recipe.set(r);this.open.set(true);}
    this.dialog().nativeElement.showModal();
    if(row&&!preview&&valid(r)){
      this.opened.emit(row.key);
    }
    if((row&&(!preview||r.swaps)||drawing)&&valid(r))void this.run(async()=>{
      if(row&&r.swaps)await this.loadPieces(row,r);
      if(drawing)await this.applyFile(drawing,slot??(r.mode==='shooter'?2:0));
      else if(row&&!preview)await this.inventory({project:row.key,id:row.rev,recipe:r,name:row.name,updated:Date.now()});
    });
  }
  update(change:Partial<Recipe>){
    const next={...this.recipe(),...change};
    if(!sameRecipe(this.recipe(),next))this.replaceRecipe(next);
  }
  undo(fallback:HTMLElement){
    const previous=this.previous();
    if(!previous||this.busy())return;
    // A Copper response returns to its text field. Manual changes return to
    // the original editor control, or Shuffle if that control was replaced.
    const control=this.editControl;
    this.undoFocus.set(!this.note()?.copper&&control?.isConnected?control:fallback);
    this.replaceRecipe(previous,false);
    this.previous.set(null);
  }
  // A saved kit or undo snapshot can omit pixel. Applying it as a patch
  // would keep the style from whichever recipe happened to be open.
  replaceRecipe(next:Recipe,choice=true){
    if(!valid(next)||this.pilot()&&(illustrated(next.mode)||next.mode==='shooter'||next.mode==='platform'))return;
    const from=this.recipe();
    const sheet=this.dialog().nativeElement,active=sheet.ownerDocument?.activeElement;
    this.editControl=active&&active instanceof HTMLElement&&sheet.contains(active)&&
      active.matches('button[aria-pressed],input[type=range],select,.section button')?active:undefined;
    // Replacing a focused canvas can remove it without dispatching blur.
    if(!sameScene(from,next)){
      this.played.set(null);this.playing.set(false);this.phase.set('opening');this.status.set('');
    }
    const reversed=sameRecipe(this.previous()??undefined,next)||sameRecipe(this.startingRecipe,next);
    if(!choice||reversed||from.scenario!==next.scenario||from.mode!==next.mode)this.tips.set(false);
    this.lastChoice.set(choice&&!reversed?from:null);
    this.releaseFiles();this.previous.set(this.recipe());this.recipe.set(next);this.error.set('');this.note.set(null);
  }
  private switchGame(next:Recipe){
    const current=this.recipe();
    const removed:string[]=[];
    for(const [i,role] of roles.entries()){
      const hash=current.swaps?.[role];if(!hash)continue;
      const p=this.pieceMap().get(hash);
      if(p&&compatible(next,i,!p.preview))next=assign(next,role,hash);
      else removed.push(p?.name??role);
    }
    this.replaceRecipe(next);
    if(removed.length)this.note.set({text:removed.join(', ')+' cannot fit this game. Your original is unchanged. Undo to return.'});
  }
  changeMode(mode:Mode){
    const {scenario,swaps,...other}=this.recipe();
    if(mode===other.mode)return;
    // Keep each type's latest look and layout for the lifetime of this editor.
    this.byMode.set(other.mode,this.recipe());
    const prior=this.byMode.get(mode);
    if(prior&&!swaps&&!prior.swaps){
      this.replaceRecipe(prior);
      return;
    }
    const game=illustrated(mode)&&gameKits.find(g=>g.recipe.mode===mode);
    this.switchGame(game?{...game.recipe}:{...other,v:other.v===3?2:other.v,mode,fits:0});
  }
  selectAsset(i:number,fitted:boolean){
    if(this.busy()||illustrated(this.recipe().mode)||(i===0&&this.pilot()))return;
    const mask=1<<i;
    const r=this.recipe();
    const next=assign({...r,fits:fitted?r.fits|mask:r.fits&~mask},roles[i]);
    if(!sameRecipe(r,next))this.replaceRecipe(next);
  }
  private async run(job:()=>Promise<void>){
    if(this.busy())return;
    this.busy.set(true);this.error.set('');this.note.set(null);this.zipReceipt.set(null);
    try{await job();}catch(e){this.error.set(e instanceof Error?e.message:'Please retry.');}
    finally{this.busy.set(false);}
  }
  editPrompt(value:string){
    if(this.note()?.proposal||this.note()?.example)this.note.set(null);
    this.prompt.set(value);
  }
  useExample(example:string,field:HTMLTextAreaElement){
    this.editPrompt(example);
    field.focus();
  }
  confirmPartial(){
    const p=this.note()?.proposal;
    if(!p||this.busy()||p.request!==this.prompt().trim()||p.from!==this.recipe())return;
    this.replaceRecipe(p.next);
    this.appliedPrompt.set(p.request);
    this.note.set({copper:true,text:p.text});
  }
  private reveal(box?:HTMLElement){
    if(!box)return;
    const dialog=this.dialog().nativeElement,bounds=dialog.getBoundingClientRect();
    const top=bounds.top+8,footer=dialog.querySelector('.footbar')?.getBoundingClientRect();
    const limit=Math.min(bounds.bottom,footer?.top??bounds.bottom)-8;
    const rect=box.getBoundingClientRect(),stage=dialog.querySelector('.stage')?.getBoundingClientRect();
    // Include the whole game when it fits. On phones prioritize the decision
    // and Undo, then the player can return to the preview in one step.
    const start=stage&&rect.bottom-stage.top<=limit-top?Math.min(stage.top,rect.top):rect.top;
    dialog.scrollTop+=Math.min(start-top,Math.max(0,rect.bottom-limit));
  }
  returnToGame(){
    const game=this.canvas()?.nativeElement;
    game?.scrollIntoView({block:'nearest'});
  }
  ask(cloud:boolean){
    void this.run(async()=>{
      const recipe=this.recipe(),request=this.prompt().trim();
      const preview=localPreview(recipe,request);
      if(!preview.changed&&(!preview.proposal||/\b(?:my|picture|drawing|asset|library)\b/i.test(request))&&/^(?:(?:please|could you|can you) )?(?:use|add|put|place|swap|play as|replace|make|set|import|change|fit)\b/i.test(request)&&
         await this.copperPiece(request,recipe))return;
      if(!preview.changed&&!preview.proposal&&/\b(glow|glowing|halo)\b/i.test(request)){
        this.note.set({copper:true,text:'No change. I can’t add a glow effect here. Paint a halo into a copy of your picture, then use Swap artwork to try it. Your original stays intact.'});
        return;
      }
      if(!cloud){
        if(!valid(preview.next))throw Error('Choose a timer between 15 and 120 seconds.');
        if(preview.proposal){
          this.note.set({copper:true,text:preview.text,proposal:{...preview.proposal,from:recipe,request}});
          return;
        }
        if(preview.changed){
          this.replaceRecipe(preview.next);
          this.appliedPrompt.set(request);
        }
        this.note.set({copper:true,text:preview.text,example:preview.example});
        return;
      }
      const {swaps,...settings}=recipe;
      const next:Recipe=(await memberRequest({op:'tune',id:crypto.randomUUID(),request,recipe:settings})).recipe;
      if(swaps)next.swaps=swaps;
      if(!valid(next)||next.mode!==recipe.mode)throw Error('Copper returned unsupported settings.');
      if(brief(next)===brief(recipe)&&next.fits===recipe.fits)throw Error(turnBased(recipe)?
        'No change. Try a palette, shuffle, or 3–8 objectives.':'No change. Try a palette, faster or slower movement, shuffle, or 3–8 objectives.');
      this.replaceRecipe(next);
      this.appliedPrompt.set(request);
      this.note.set({copper:true,text:'Copper preview · '+brief(next)+' · '+catalog(next).map(a=>a.model).join(', ')});
    });
  }
  private artworkSaveError(row:ProjectBrief|undefined,files:string[],failure:unknown){
    const reason=failure instanceof Error?failure.message:'';
    const where=this.local()?'local project':'private project';
    const names=[...new Set(files)];
    const stored=names.join(', ')+(names.length===1?' is':' are')+' already in your '+where+'. ';
    // A stale revision cannot succeed on retry. Preserve the draft and avoid
    // claiming to know which design the other editor saved.
    if(/^(Local project changed|Project changed|Reopen the project)/.test(reason)){
      return Error(stored+'Project changed. Use Download Godot ZIP to keep this preview, then reopen the project to check the latest design.');
    }
    const prior=Object.values(row?.foundation?.swaps??{}).map(hash=>this.pieceMap().get(hash)?.file.name);
    const last=prior.length&&prior.every(Boolean)?'Last confirmed design used '+[...new Set(prior)].join(', ')+'. ':'';
    return Error(stored+'We couldn’t confirm the game design was saved. '+last+'Keep this preview open and retry Save changes. '+reason);
  }
  save(copy=false,confirmed=false){
    if(!copy&&this.recovered()&&this.record()&&(!confirmed||this.stale()))return;
    if(this.pilot()||this.cloudSlotsFull()||this.busy())return;
    const source=this.record();
    if(copy&&(!source?.foundation||this.copyBlocked()))return;
    this.saving.set(true);
    void this.run(async()=>{
      this.guard();
      const row=copy?undefined:source,foundation=this.recipe();
      const name=(copy?this.copyName():this.name()).trim();
      if(!name||(!row&&!this.available(name)))throw Error('Choose a unique project name.');
      const origin=copy?source?.foundation:this.copySource();
      const genre=modes[foundation.mode][0],directions=instructions(foundation);
      const data={name,foundation,genre,platform:row?.platform??'',directions,description:brief(foundation)};
      if(row?.foundation){
        const oldGenre=modes[row.foundation.mode][0],oldDirections=instructions(row.foundation);
        if(row.genre!==oldGenre)data.genre=row.genre;
        if(row.directions!==oldDirections)data.directions=row.directions;
        if(row.description!==brief(row.foundation))data.description=row.description;
      }
      const progress=copy?undefined:this.trail();
      let revision=row?.rev??'';
      const key=copy?(this.pendingCopyKey||='pd-'+crypto.randomUUID()):row?.key??this.playKey();
      // Switch away from the original only after a new project exists.
      // A cloud artwork transfer can reserve the last slot before it finishes.
      const adopt=(project:ProjectBrief)=>{
        this.record.set(project);
        if(copy){
          this.pendingCopyKey='';
          this.playKey.set(key);
          this.name.set(name);
          this.lastEdit.set('');
          this.copySource.set(origin);
        }
      };
      let storedFiles:string[]=[];
      if(foundation.swaps){
        this.guard();
        if(!this.local()&&!this.bench().syncAvailable())throw Error('This workspace cannot save private artwork yet. Download a Godot ZIP to keep a copy.');
        const bound=this.binding(foundation);
        await this.fitsFor(foundation);
        if(!row&&!this.local()){
          // A cloud namespace must exist before it can accept private files.
          // Reserve it once. A failed transfer can retry on that same project.
          const {foundation:_,...details}=data;
          const created=await this.bench().saveBrief(key,'',details,false,true);
          this.guard();
          adopt(created);revision=created.rev;
        }
        try{
          await (await import('./piece-library')).storePieces(this.scope,key,this.local(),bound,this.activeFiles());
        }catch(e){throw Error('Artwork transfer incomplete. Keep this preview open and retry Save. '+(e instanceof Error?e.message:''));}
        this.guard();
        storedFiles=Object.values(bound).map(piece=>piece.file.name);
      }
      let saved:ProjectBrief;
      try{
        saved=await this.bench().saveBrief(key,revision,data,this.local());
      }catch(e){
        if(!storedFiles.length)throw e;
        this.guard();
        throw this.artworkSaveError(row,storedFiles,e);
      }
      this.guard();
      progress?.commit(foundation);
      adopt(saved);
      this.copied.set(!!origin);
      this.lastEdit.set(saveComparison(this.scope,saved,origin?'Copy':row?.foundation?'Last edit':'First save',
        origin??row?.foundation??this.startingRecipe,foundation));
      this.copySource.set(undefined);
      this.startingRecipe=foundation;
      this.recoverySource.set(undefined);
      this.recovered.set(false);
      this.storageFailed.set(!this.clearDraft());
      this.saved.emit(saved);
      await this.inventory({project:saved.key,id:saved.rev,name,recipe:foundation,updated:Date.now()});
    });
  }
  // ZIP buttons retain focus via aria-disabled. run() also blocks duplicate activations.
  download(index?:number){
    void this.run(async()=>{
      const r=this.recipe(),title=this.name().trim()||'Foundation';
      const details=this.zipDetails(title,r);
      const slot=index===undefined?undefined:this.slots()[index];
      const pilot=this.pilot();
      const fits=await this.fitsFor(r);
      const mapped=slot?fits[slot.role]:undefined;
      const bytes=mapped?mapped.bytes:slot?pilot&&slot.role==='pilot'?await (await import('./foundation-art')).pilotFile(pilot):
          await (await import('./foundation-art')).starterFile(r,slot.path):
        await (await import('./foundation-godot')).archive(r,title,pilot,fits);
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
      link.download=mapped?mapped.path.split('/').pop()!:slot?(pilot&&slot.role==='pilot'?'private-pilot.glb':slot.id+slot.path.slice(-4)):title.replace(/[^a-z0-9_-]/gi,'_')+'-Godot.zip';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      if(!slot)this.zipReceipt.set({...details,file:link.download});
    });
  }
}
