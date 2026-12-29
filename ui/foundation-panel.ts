import {estimate} from './credit-estimate';
import {GameControls} from './game-controls';
import {TrailProgress} from './trail-route';
import {Component,HostListener,ElementRef,computed,effect,signal,viewChild,input,output,afterRenderEffect,untracked} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {fitStarter,type Starter,type PrivateModel} from './reuse';
import {Icon} from './icon';
import {choiceTip,guidance,localPreview,objectiveLabel,speedLabel} from './foundation-guidance';
import {gameKits} from './game-kits';
import {illustrated,turnBased,suggestedSeconds,instructions,brief,catalog,initial,keys,modes,palettes,valid,type Mode,type Recipe} from './foundation';
import type {ProjectBrief,Workbench} from './workbench';
import {downloadFile,remember,history,getAsset,kitTitle,type Kit} from './foundation-vault';
import {account,memberRequest} from './pilot';

// Style can change on the live canvas. Only a change to the world or rules
// requires new simulation state and event handlers.
function sameScene(a:Recipe,b:Recipe){
  return a.mode===b.mode&&a.v===b.v&&a.scenario===b.scenario&&a.theme===b.theme&&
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
  saved=output<ProjectBrief>();
  created=output<{project:ProjectBrief;folder:string}>();
  createGame(){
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
  downloadName=signal('');
  instructions=instructions;suggestedSeconds=suggestedSeconds;
  speedLabel=speedLabel;
  objectives=computed(()=>objectiveLabel(this.recipe()));
  illustrated=illustrated;turnBased=turnBased;
  variants=computed(()=>gameKits.filter(g=>illustrated(g.recipe.mode)&&g.recipe.mode===this.recipe().mode));
  chooseGame(key:string){
    const game=this.variants().find(g=>g.recipe.scenario===key);
    if(game)this.replaceRecipe({...game.recipe});
  }
  starterCount=gameKits.length;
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
  advice=computed(()=>guidance(this.recipe(),!!this.pilot()));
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
    if(!this.paused())return text;
    return 'Paused'+(text.startsWith('Paused')?'':' · '+text.replace(/^(Click|Tap) to play · /,''));
  });
  focusGame(el:HTMLCanvasElement){
    this.played.set(el);this.playing.set(true);
  }
  blurGame(){this.playing.set(false);}
  @HostListener('window:blur')
  pauseGame(){this.canvas()?.nativeElement.blur();}
  togglePlay(){
    const game=this.canvas()?.nativeElement;
    if(!game)return;
    if(document.activeElement===game)game.blur();
    else game.focus({preventScroll:true});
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
  dirty=computed(()=>!sameRecipe(this.record()?.foundation,this.recipe()));
  private startingRecipe=initial;
  private startingName='';
  // The playing canvas stays mounted across first save and rename. Reserve
  // the project key when a draft opens, before the first local checkpoint.
  private readonly playKey=signal('');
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
  private unsaved=computed(()=>{
    if(!this.open()||this.pilot())return false;
    if(this.unappliedPrompt())return true;
    // A fresh random layout or an untouched Community preview isn't a user edit.
    return this.dirty()&&(!sameRecipe(this.startingRecipe,this.recipe())||
      !this.record()&&this.name().trim()!==this.startingName);
  });
  forkGame(game:{title:string;recipe:Recipe}){
    this.show(game.title+' remix',undefined,{...game.recipe},undefined,!!this.bench().desktop.api||!this.bench().connected());
    this.startingName=this.name();this.communityGame.set(true);
  }
  requestClose(confirm:HTMLDialogElement){
    if(this.busy())return;
    if(this.unsaved())confirm.showModal();
    else this.dialog().nativeElement.close();
  }
  previous=signal<Recipe|null>(null);
  muted=signal(false);
  status=signal('');error=signal('');note=signal<{text:string;copper?:boolean;example?:string;proposal?:{from:Recipe;request:string;next:Recipe;text:string;confirmSpeed:boolean}}|null>(null);busy=signal(false);
  kitTitle=kitTitle;
  owner(){return account()?.memberId||this.bench().desktop.member()?.id||'local';}
  kits=signal<Kit[]>([]);cursor='';library=signal(false);
  material=signal<{path:string;sha256:string;bytes:number;url?:string}[]>([]);
  private releaseFiles(){
    this.downloadName.set('');
    this.material().forEach(a=>{if(a.url)URL.revokeObjectURL(a.url);});
    this.material.set([]);
  }
  close(){this.note.set(null);this.played.set(null);this.playing.set(false);this.open.set(false);this.playKey.set('');this.pilot.set(undefined);this.releaseFiles();this.library.set(false);}
  async inventory(kit:Kit){
    const files=await (await import('./foundation-godot')).generate(kit.recipe,kit.name);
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
    this.replaceRecipe(k.recipe,false);this.backToPreview();
    void this.run(async()=>{await this.inventory(k);this.note.set({text:'Loaded '+k.name+' as a preview. Save to keep these settings here.'});});
  }
  extract(path:string,hash:string){
    void this.run(async()=>downloadFile(await getAsset(this.owner(),hash),path.split('/').pop()!));
  }
  constructor(){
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
      if(!canvas)return;
      // Pointer focus normally happens before click. Capture the intent first
      // and consume the resume click before a board can spend a turn.
      let resumeOnly=false;
      const remember=()=>{resumeOnly=this.paused();};
      const resume=(event:MouseEvent)=>{
        if(!resumeOnly)return;
        resumeOnly=false;
        event.stopImmediatePropagation();
        canvas.focus({preventScroll:true});
      };
      canvas.addEventListener('pointerdown',remember);
      canvas.addEventListener('click',resume,true);
      cleanup(()=>{
        canvas.removeEventListener('pointerdown',remember);
        canvas.removeEventListener('click',resume,true);
      });
      const progress=r.scenario==='trail'&&!pilot?this.trail():undefined;
      let disposed=false,stop:(()=>void)|undefined;
      cleanup(()=>{disposed=true;stop?.();});
      untracked(()=>void import('./foundation-play').then(async({play,loadWorld})=>{
        if(disposed)return;
        const fit=pilot?await (await import('./foundation-art')).pilotModel(pilot):undefined;
        if(disposed){fit?.release();return;}
        try{
          const world=await loadWorld(r,!!fit);
          if(disposed){world?.release();fit?.release();return;}
          const end=play(canvas,r,s=>this.status.set(s),()=>this.muted(),fit?.group,world,progress,()=>!!this.recipe().pixel);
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
    this.show('Private pilot',undefined,compatible?{...base}:{...initial},model);
  }
  show(name:string,row?:ProjectBrief,preview?:Recipe,pilot?:PrivateModel,local=!this.bench().connected()||!!row?.local){
    this.lastChoice.set(null);this.tips.set(false);this.dismissed.set(new Set());this.played.set(null);this.playing.set(false);
    this.startingName='';this.communityGame.set(false);this.local.set(local);
    this.pilot.set(pilot);this.releaseFiles();this.library.set(false);
    this.error.set('');this.note.set(null);this.prompt.set('');this.appliedPrompt.set('');this.previous.set(null);
    this.playKey.set(row?.key??'pd-'+crypto.randomUUID());
    this.record.set(row);this.name.set(name);this.status.set('');
    const r=preview??row?.foundation??{...initial,seed:1+Math.floor(Math.random()*99999)};
    if(!valid(r)){this.error.set('This recipe needs a newer version of Studio.');}
    else{this.startingRecipe=r;this.recipe.set(r);this.open.set(true);}
    this.dialog().nativeElement.showModal();
    if(row&&!preview&&valid(r)){
      this.opened.emit(row.key);
      void this.run(()=>this.inventory({project:row.key,id:row.rev,recipe:r,name:row.name,updated:Date.now()}));
    }
  }
  update(change:Partial<Recipe>){
    const next={...this.recipe(),...change};
    if(!sameRecipe(this.recipe(),next))this.replaceRecipe(next);
  }
  // A saved kit or undo snapshot can omit pixel. Applying it as a patch
  // would keep the style from whichever recipe happened to be open.
  replaceRecipe(next:Recipe,choice=true){
    if(!valid(next)||this.pilot()&&(illustrated(next.mode)||next.mode==='shooter'||next.mode==='platform'))return;
    const from=this.recipe();
    const reversed=sameRecipe(this.previous()??undefined,next)||sameRecipe(this.startingRecipe,next);
    if(!choice||reversed||from.scenario!==next.scenario||from.mode!==next.mode)this.tips.set(false);
    this.lastChoice.set(choice&&!reversed?from:null);
    this.releaseFiles();this.previous.set(this.recipe());this.recipe.set(next);this.error.set('');this.note.set(null);
  }
  changeMode(mode:Mode){
    const {scenario,...other}=this.recipe();
    if(mode===other.mode)return;
    const game=illustrated(mode)&&gameKits.find(g=>g.recipe.mode===mode);
    this.replaceRecipe(game?{...game.recipe}:{...other,v:other.v===3?2:other.v,mode,fits:0});
  }
  selectAsset(i:number,fitted:boolean){
    if(this.busy()||illustrated(this.recipe().mode)||(i===0&&this.pilot()))return;
    const mask=1<<i;
    this.update({fits:fitted?this.recipe().fits|mask:this.recipe().fits&~mask});
  }
  private async run(job:()=>Promise<void>){
    if(this.busy())return;
    this.busy.set(true);this.error.set('');this.note.set(null);this.downloadName.set('');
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
      if(!cloud){
        const preview=localPreview(recipe,request);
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
      const next:Recipe=(await memberRequest({op:'tune',id:crypto.randomUUID(),request,recipe})).recipe;
      if(!valid(next)||next.mode!==recipe.mode)throw Error('Copper returned unsupported settings.');
      if(brief(next)===brief(recipe)&&next.fits===recipe.fits)throw Error(turnBased(recipe)?
        'No change. Try a palette, shuffle, or 3–8 objectives.':'No change. Try a palette, faster or slower movement, shuffle, or 3–8 objectives.');
      this.replaceRecipe(next);
      this.appliedPrompt.set(request);
      this.note.set({copper:true,text:'Copper preview · '+brief(next)+' · '+catalog(next).map(a=>a.model).join(', ')});
    });
  }
  save(){
    if(this.pilot()||this.cloudSlotsFull())return;
    void this.run(async()=>{
      const row=this.record(),name=this.name().trim(),foundation=this.recipe();
      if(!name||(!row&&this.names().some(n=>n.toLowerCase()===name.toLowerCase())))throw Error('Choose a unique project name.');
      const genre=modes[foundation.mode][0],directions=instructions(foundation);
      const data={name,foundation,genre,platform:row?.platform??'',directions,description:brief(foundation)};
      if(row?.foundation){
        const oldGenre=modes[row.foundation.mode][0],oldDirections=instructions(row.foundation);
        if(row.genre!==oldGenre)data.genre=row.genre;
        if(row.directions!==oldDirections)data.directions=row.directions;
        if(row.description!==brief(row.foundation))data.description=row.description;
      }
      const progress=this.trail();
      const saved=await this.bench().saveBrief(row?.key??this.playKey(),row?.rev??'',data,this.local());
      progress?.commit(foundation);
      this.startingRecipe=foundation;
      this.record.set(saved);this.saved.emit(saved);
      await this.inventory({project:saved.key,id:saved.rev,name,recipe:foundation,updated:Date.now()});
      this.note.set({text:'Game saved. Play here or download an editable copy for Godot.'});
    });
  }
  // ZIP buttons retain focus via aria-disabled. run() also blocks duplicate activations.
  download(index?:number){
    void this.run(async()=>{
      const r=this.recipe(),title=this.name().trim()||'Foundation';
      const slot=index===undefined?undefined:this.slots()[index];
      const pilot=this.pilot();
      const bytes=slot?pilot&&slot.role==='pilot'?await (await import('./foundation-art')).pilotFile(pilot):
          await (await import('./foundation-art')).starterFile(r,slot.path):
        await (await import('./foundation-godot')).archive(r,title,pilot);
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
      link.download=slot?(pilot&&slot.role==='pilot'?'private-pilot.glb':slot.id+slot.path.slice(-4)):title.replace(/[^a-z0-9_-]/gi,'_')+'-Godot.zip';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      if(!slot)this.downloadName.set(link.download);
    });
  }
}
