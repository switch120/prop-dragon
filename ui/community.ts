import {Showcase} from './flight/showcase';
import {GameControls} from './game-controls';
import {TrailProgress} from './trail-route';
import {ChangeDetectorRef,Component,afterNextRender,afterRenderEffect,ElementRef,viewChild,computed,inject,Injectable,Injector,input,linkedSignal,OnDestroy,output,signal} from '@angular/core';
import {Exchange} from './exchange';
import {kitAssets,playHelp,type PlayPhase,type Recipe} from './foundation';
import {gameTypes,matchesGame} from './game-search';
import {games,genres} from './community-games';
import {DatePipe} from '@angular/common';
import {Icon} from './icon';
import {Drawing} from './motion-drawing';
import {bodies,motions,motionPose,skeleton,type Joint} from './motion-library';
import {StudioLibrary,type CreditDraft,type StudioKind} from './studio-library';
import {bundle,type AssetResolver,type ComponentRef as Part} from './contribution';
import {initial,starterAssets,palettes,keys,type Theme} from './foundation';
import {account,memberRequest} from './pilot';
import {openRender,renderEntries,cues,type Starter,type PrivateModel} from './reuse';
import type {StageSound} from './stage-effects';
import {extension,expansion} from './foundation';
import {stock} from './stock.generated';
import {GameDownloads,GameFile} from './game-download';
import {Desktop} from './desktop';
import type {Asset} from './findings';

export type BrowseItem={kind:StudioKind;id:string;modelId?:string};
type Example=BrowseItem & {title:string;detail:string;points?:Joint[];motion?:typeof motions[number]};
const examples:Example[]=[
  {kind:'model',id:'rig',title:'Beacon',detail:'Workshop · Rigged GLB'},
  ...motions.map((m):Example=>({kind:'animation',id:'template:'+m.title,title:m.title,detail:m.bone+' · '+m.seconds+' s',
    motion:m,points:motionPose(m.title,m.angles[1])})),
  ...bodies.map((body):Example=>({kind:'rig',id:'template:'+body,title:body,detail:body==='Custom'?'Build a joint chain':skeleton(body).length+' joints',points:body==='Custom'?undefined:skeleton(body)})),
  {kind:'sound',id:'starters',title:'Sound presets',detail:'Edit a starter sound'}
];

// Community unmounts on workspace changes. Keep just the bundled starter and
// genre in this renderer, resetting both when the signed-in member changes.
@Injectable({providedIn:'root'})
class GameShelf {
  private desktop=inject(Desktop);
  readonly owner=computed(()=>account()?.memberId||this.desktop.member()?.id);
  filter=linkedSignal<Recipe['mode']|null>(()=>{this.owner();return null;});
  game=linkedSignal(()=>{this.owner();return games[0];});
}

@Component({selector:'pd-community',providers:[GameDownloads],imports:[Showcase,GameFile,GameControls,Icon,Drawing,DatePipe,Exchange],templateUrl:'./community.html',styleUrl:'./community.css'})
export class Community implements OnDestroy{
  preview=signal<{id:string;points:Joint[]}|null>(null);
  private frame=0;
  animate(e:Example){
    this.stop();
    const motion=e.motion;
    if(!motion||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const then=performance.now(),keys=motion.angles;
    const tick=(now:number)=>{
      const phase=Math.max(0,now-then)/(motion.seconds*1000)%1*(keys.length-1);
      const i=Math.floor(phase);
      const angle=keys[i]+(keys[i+1]-keys[i])*(phase-i);
      this.preview.set({id:e.id,points:motionPose(e.title,angle)});
      this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }
  stop(){cancelAnimationFrame(this.frame);this.preview.set(null);}
  downloads=inject(GameDownloads);
  props=computed(()=>stock.filter(p=>(p.title+' '+p.key+' glb').toLowerCase().includes(this.query().trim().toLowerCase())));
  privacy=output<void>();
  creations=output<void>();
  fit=output<Starter>();
  pilot=output<PrivateModel>();
  galleryKey=input('');
  canvas=viewChild<ElementRef<HTMLCanvasElement>>('renderCanvas');
  renders=signal<ReturnType<typeof renderEntries>>([]);
  selected=signal('');
  render=signal<Awaited<ReturnType<typeof openRender>>|null>(null);
  preparing=signal<PrivateModel|null>(null);
  pending=signal(false);
  private request=0;
  private thumbnails=new Map<string,Record<string,string>>();
  pictures=signal<Record<string,string>>({});
  sounds=computed(()=>keys(cues).filter(key=>(key+' sound wav').includes(this.query().trim().toLowerCase())));
  cues=cues;
  private scroller=viewChild.required<ElementRef<HTMLElement>>('scroller');
  private shelfView=viewChild<ElementRef<HTMLElement>>('shelfView');
  private detailsView=viewChild<ElementRef<HTMLElement>>('detailsView');
  private heading=viewChild<ElementRef<HTMLElement>>('gamesHeading');
  constructor(){
    afterNextRender(()=>this.heading()?.nativeElement.focus({preventScroll:true}));
    afterRenderEffect(()=>{
      // Restore just the shelf on remount, filtering or return from play. Never
      // scroll the whole workspace when the selected card comes back into view.
      const shelf=this.shelfView()?.nativeElement;
      if(!shelf||this.playing())return;
      this.gameChoice();this.filter();
      const card=shelf.querySelector('button[aria-pressed=true]');
      if(!card)return;
      const box=shelf.getBoundingClientRect(),item=card.getBoundingClientRect();
      if(shelf.scrollWidth>shelf.clientWidth){
        shelf.scrollLeft+=item.left-box.left+(item.width-shelf.clientWidth)/2;
      }else if(item.top<box.top||item.bottom>box.bottom){
        shelf.scrollTop+=item.top-box.top+(item.height-shelf.clientHeight)/2;
      }
    });
    afterRenderEffect(cleanup=>{
      const canvas=this.stage()?.nativeElement;
      if(!canvas)return;
      const game=this.gameChoice();
      let closed=false,stop:(()=>void)|undefined;
      cleanup(()=>{closed=true;stop?.();});
      this.score.set('Loading…');
      this.phase.set('opening');
      canvas.focus({preventScroll:true});
      this.controls()?.nativeElement.scrollIntoView({block:'start'});
      void import('./foundation-play').then(async({play,loadWorld})=>{
        if(closed)return;
        const world=await loadWorld(game.recipe);
        if(closed){world?.release();return;}
        const progress=game.recipe.scenario==='trail'?new TrailProgress(this.shelf.owner()??'local',undefined,game.recipe):undefined;
        stop=play(canvas,game.recipe,(label,phase='opening')=>{this.score.set(label);this.phase.set(phase);},()=>this.muted(),undefined,world,progress);
      }).catch(()=>{
        if(!closed){this.playing.set(false);this.message.set('Preview unavailable. You can still download the Godot ZIP.');}
      });
    });
    afterRenderEffect(cleanup=>{
      const page=this.page();
      if(page!=='Library'&&page!=='Games')return;
      const r=page==='Games'?this.gameChoice().recipe:this.recipe();
      const theme=page==='Games'?this.gameChoice().recipe.theme:this.theme(),version=r?.v??initial.v,kit=page==='Games'?r:undefined;
      const key=kit?'game-'+this.gameChoice().title:version+'-'+theme;
      let stopped=false;
      cleanup(()=>{stopped=true;});
      void import('./starter-preview').then(async({thumbnails})=>{
        if(stopped)return;
        if(!this.thumbnails.has(key))this.thumbnails.set(key,await thumbnails(theme,version,kit));
        if(stopped)return;
        this.pictures.set(this.thumbnails.get(key)!);
      }).catch(()=>{if(!stopped)this.message.set('Some previews could not load. Downloads are still available.');});
    });
    afterRenderEffect(cleanup=>{
      const canvas=this.canvas()?.nativeElement,row=this.render();
      if(!canvas||row?.kind!=='model')return;
      let stop:(()=>void)|undefined,ended=false;
      cleanup(()=>{ended=true;stop?.();});
      void import('./sculpture').then(({display})=>{
        if(!ended)stop=display(canvas,row.spec);
      }).catch(()=>{if(!ended)this.message.set('Orbit preview unavailable. You can still download the model.');});
    });
  }
  changePage(page:typeof this.pages[number],catalogSearch=''){
    this.catalogSearch.set(catalogSearch);
    this.scroller().nativeElement.scrollTop=0;
    this.playing.set(false);this.page.set(page);this.message.set('');this.confirm.set('');
    if(page==='My renders')void this.load();
    else{this.request++;this.pending.set(false);this.render.set(null);this.renders.set([]);}
  }
  async load(id?:string){
    const key=this.galleryKey(),seq=++this.request;
    const active=()=>!this.session.signal.aborted&&this.galleryKey()===key&&seq===this.request;
    this.message.set('');this.pending.set(true);this.render.set(null);
    try{
      if(!id){
        this.renders.set([]);this.selected.set('');
        const data=await memberRequest({op:'gallery',key});
        if(!active())return;
        this.renders.set(renderEntries(data.items));
        id=this.renders().find(s=>s.type==='mesh')?.id??this.renders()[0]?.id;
      }
      const row=this.renders().find(s=>s.id===id);
      if(!row||!active())return;
      this.selected.set(row.id);
      const data=await memberRequest({op:'artwork',key,id:row.id});
      if(!active())return;
      const render=await openRender(row,data);
      if(active())this.render.set(render);
    }catch{if(active())this.message.set('Unable to open or verify this render. Refresh and try again.');}
    finally{if(active())this.pending.set(false);}
  }
  async downloadRender(){
    const item=this.render();
    if(!item)return;
    try{
      const blob=item.kind==='image'?new Blob([Uint8Array.from(atob(item.image.split(',')[1]),c=>c.charCodeAt(0))],{type:'image/jpeg'}):
        await (await import('./sculpture')).exportMesh(item.spec);
      if(this.render()===item&&!this.session.signal.aborted)this.download(blob,'Copper-'+item.sourceHash.slice(0,12)+(item.kind==='image'?'.jpg':'.glb'));
    }catch{this.message.set('Could not prepare this version. Please retry.');}
  }
  prepare(item:PrivateModel){
    this.preparing.set(item);this.chosen.set('render:'+item.sourceHash);this.extra.set([]);
    this.changePage('Prepare to share');
  }
  ngOnChanges(changes:import('@angular/core').SimpleChanges){
    const change=changes['galleryKey'];
    if(!change?.previousValue||change.previousValue===change.currentValue)return;
    this.request++;this.pending.set(false);this.render.set(null);this.renders.set([]);
    this.starter.set(undefined);this.preparing.set(null);this.chosen.set('');this.extra.set([]);this.message.set('');this.page.set('Library');
  }
  private session=new AbortController();
  ngOnDestroy(){this.stop();this.session.abort();}
  resolveAsset=input.required<AssetResolver>();
  library=inject(StudioLibrary);
  desktop=inject(Desktop);
  initial=input('');
  name=input.required<string>();
  assets=input.required<Asset[]>();
  browse=output<BrowseItem>();
  online=input(false);
  communityMode=input('starters');
  hosted=computed(()=>this.online()&&['catalog','full'].includes(this.communityMode()));
  recipe=input<Recipe>();
  openCopy=output<import('./collection').ModelCopy>();
  starter=signal<import('./collection').StarterCredit|undefined>(undefined);
  keepCredit({credit,open}:{credit:import('./collection').StarterCredit;open:boolean}){
    this.starter.set(credit);
    this.chosen.set('starter');this.extra.set([]);
    if(open)this.changePage('Prepare to share');
  }
  selectedCredit=computed(()=>{
    const id=this.primary()?.id;
    if(id==='starter')return this.starter();
    return this.assets().find(a=>'catalog:'+a.id===id)?.starterCredit;
  });
  toTop(){this.scroller().nativeElement.scrollTop=0;}
  genres=genres;
  modes=keys(genres);
  private shelf=inject(GameShelf);
  catalogSearch=linkedSignal(()=>{this.shelf.owner();return '';});
  private changes=inject(ChangeDetectorRef);
  private injector=inject(Injector);
  filter=this.shelf.filter;
  gameChoice=this.shelf.game;
  totalGames=games.length;
  titleQuery=signal('');
  startType=output<Recipe['mode']>();
  matchingTypes=computed(()=>gameTypes.filter(g=>matchesGame(this.titleQuery(),'',g.type,g.goal)));
  games=computed(()=>{
    const q=this.titleQuery().trim().toLowerCase();
    return games.filter(game=>q?matchesGame(q,game.title,game.genre,game.goal):!this.filter()||game.recipe.mode===this.filter());
  });
  searchTitles(value:string){
    this.titleQuery.set(value);
    this.filter.set(null);
    this.refreshShelf();
  }
  focusResults(){
    this.shelfView()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
  }
  openGames(){
    if(this.saving())return;
    this.changePage('Games');
    this.filterGames(null);
    const heading=this.heading()?.nativeElement;
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'nearest'});
  }
  filterGames(mode:Recipe['mode']|null){
    this.titleQuery.set('');
    this.filter.set(mode);
    this.refreshShelf();
  }
  private refreshShelf(){
    const next=this.games().find(item=>item===this.gameChoice())??this.games()[0];
    if(next)this.selectGame(next,false);
    else this.playing.set(false);
    // The details pane might still be showing the previous game's assets.
    const details=this.detailsView()?.nativeElement;
    if(details)details.scrollTop=0;
    // A queued Tab / Enter must navigate the new shelf, even before the next frame.
    this.changes.detectChanges();
  }
  stopGame(event?:Event){
    if(!this.playing())return;
    event?.preventDefault();
    event?.stopPropagation();
    this.playing.set(false);
    afterNextRender(()=>{if(!this.playing())this.focusPlay();},{injector:this.injector});
  }
  phase=signal<PlayPhase>('opening');
  playHelp=playHelp;
  playing=signal(false);
  muted=signal(false);
  score=signal('');
  private controls=viewChild<ElementRef<HTMLElement>>('controls');
  private start=viewChild<ElementRef<HTMLButtonElement>>('start');
  private stage=viewChild<ElementRef<HTMLCanvasElement>>('stage');
  private focusPlay(){
    this.controls()?.nativeElement.scrollIntoView({block:'nearest'});
    const play=this.start()?.nativeElement;
    play?.scrollIntoView({block:'nearest'});
    play?.focus({preventScroll:true});
  }
  openGame(game:typeof games[number],query:string){
    this.titleQuery.set('');
    this.filter.set(null);
    this.changePage('Games',query);
    this.selectGame(game);
  }
  selectGame(game:typeof games[number],reveal=true){
    if(!this.games().includes(game))return;
    this.playing.set(false);this.gameChoice.set(game);
    if(reveal)afterNextRender(()=>{
      if(this.gameChoice()===game&&!this.playing())this.focusPlay();
    },{injector:this.injector});
  }
  forkGame=output<{title:string;recipe:Recipe}>();
  gameParts=computed(()=>{
    const recipe=this.gameChoice().recipe;
    return kitAssets(recipe);
  });
  gameSounds=computed(()=>{
    const base=keys(cues).map(file=>({file,label:cues[file]}));
    const extra=this.gameParts().find(part=>part.path.startsWith('assets/bonus.')||part.path==='assets/relay.glb');
    if(!extra)return base;
    const act=expansion(extra.recipe);
    if(act)return [...base,{file:{id:extra.id+'-sound',bonus:act},label:extension[act][1]}];
    const bonus:StageSound=extra.recipe.scenario==='trail'?'relay':extra.recipe.scenario==='batter'?'jam':'shelter';
    const labels={relay:'Relay latch',jam:'Jam bubbles',shelter:'Shelter gust'};
    return [...base,{file:{id:extra.id+'-sound',bonus},label:labels[bonus]}];
  });
  pages=['Games','Model catalog','Library','My renders','Prepare to share','Private drafts'] as const;
  page=signal<typeof this.pages[number]>('Games');
  kinds=['All','model','animation','rig','sound'] as const;
  label={All:'All',model:'Model',animation:'Animation',rig:'Rig',sound:'Sound'};
  kind=signal<typeof this.kinds[number]>('All');
  query=signal('');
  theme=signal<Theme>('forest');
  themes=keys(palettes);
  palettes=palettes;
  starterParts=computed(()=>starterAssets(this.theme(),this.recipe()?.v).filter(p=>
    (p.model+' '+p.role+' '+p.path).toLowerCase().includes(this.query().trim().toLowerCase())));
  matches=computed(()=>examples.filter(i=>(this.kind()==='All'||this.kind()===i.kind)&&
    (i.title+' '+i.detail).toLowerCase().includes(this.query().toLowerCase().trim())));
  chosen=signal('');
  extra=signal<string[]>([]);
  signature=signal('');
  message=signal('');
  saving=signal(false);
  confirm=signal('');
  parts=computed<Part[]>(()=>{
    const assets=this.assets().filter(a=>a.kind==='model'||a.kind==='sound').map((a):Part=>({
      id:'catalog:'+a.id,kind:a.kind==='model'?'model':'sound',title:a.name,version:String(a.version??a.mtime),
      detail:a.kind==='model'&&a.facts?a.facts.bones+' bones · '+a.facts.textures+' textures · '+a.facts.clips.length+' clips':'Project file'
    }));
    for(const i of this.library.items()){
      if(i.kind==='sound'&&i.modelId)continue;
      assets.push({id:i.id,title:i.title,version:String(i.updated),kind:i.kind,detail:'Studio · '+(i.kind==='animation'?'Animation take':i.kind==='rig'?'Joint plan':'Saved sound')});
    }
    const starter=this.starter();
    if(starter)assets.push({id:'starter',kind:'model',title:starter.title,version:JSON.stringify(starter.design),
      detail:'Foundation collection · Credit record only. No model is imported.'});
    const render=this.preparing();
    if(render)assets.push({id:'render:'+render.sourceHash,kind:'model',title:render.spec.title,version:render.sourceHash,
      detail:'Private Copper mesh · standard finish · verify the concept and all source rights before sharing.'});
    return assets;
  });
  primary=computed(()=>this.chosen()?this.parts().find(p=>p.id===this.chosen()):this.parts()[0]);
  attached=computed(()=>{
    const p=this.primary();
    if(p?.kind!=='model'||!p.id.startsWith('catalog:'))return [];
    const id=p.id.slice('catalog:'.length);
    const result=new Map<string,Part>();
    for(const i of this.library.items().filter(x=>x.modelId===id)){
      const ref=i.kind==='sound'?i.meta?.['soundId']??'catalog:'+i.meta?.['cueId']:i.id;
      const part=this.parts().find(x=>x.id===ref);
      if(part){
        const triggers=[...result.get(part.id)?.triggers??[]];
        if(i.kind==='sound'&&i.notes)triggers.push(i.notes);
        result.set(part.id,{...part,triggers:triggers.length?triggers:undefined});
      }
    }
    return [...result.values()];
  });
  selection=computed(()=>{
    const primary=this.primary();
    return primary?[primary,...this.attached().filter(p=>this.extra().includes(p.id))]:[];
  });
  approvalKey=computed(()=>JSON.stringify(this.selection().map(p=>[p.id,p.version,p.triggers])));
  ngOnInit(){
    if(this.initial()){
      this.chosen.set('catalog:'+this.initial());
      this.page.set('Prepare to share');
    }
    this.signature.set(this.desktop.member()?.displayName??'');
  }
  check(id:string){this.extra.update(list=>list.includes(id)?list.filter(x=>x!==id):[...list,id]);}
  async save(event:SubmitEvent){
    event.preventDefault();
    const primary=this.primary();
    if(!primary||!this.library.ready()||this.saving())return;
    const data=new FormData(event.target as HTMLFormElement);
    const field=(name:string)=>String(data.get(name)??'').trim();
    if(!field('signature')||!field('rights')||!field('title')){
      this.message.set('Add a title, a credit line and a source.');return;
    }
    const credit=this.selectedCredit();
    const exporting=event.submitter?.getAttribute('value')==='zip';
    if(exporting&&primary.id==='starter')return;
    if(exporting&&!field('cleared')){this.message.set('Confirm the files are cleared before exporting.');return;}
    this.saving.set(true);this.message.set('');
    try{
      const parts=this.selection(),approval=this.approvalKey();
      const draft:CreditDraft={id:crypto.randomUUID(),updated:Date.now(),title:field('title'),
        signature:field('signature'),rights:credit?.byline??field('rights'),notes:field('notes'),
        ...(credit?{starterCredit:credit}:{}),license:credit?'Undecided · keep private':field('license'),
        allowReuse:!credit&&field('reuse')==='on',
        components:parts.map(({title,kind,version})=>({title,kind,version}))};
      if(exporting){
        const render=this.preparing();
        const file=render&&primary.id==='render:'+render.sourceHash?
          {id:primary.id,sourceHash:render.sourceHash,blob:await (await import('./sculpture')).exportMesh(render.spec)}:undefined;
        const blob=await bundle(this.resolveAsset(),draft,parts,this.assets(),this.library.items(),this.session.signal,file);
        if(this.session.signal.aborted)return;
        if(approval!==this.approvalKey())throw Error('Selection changed. Check the files again.');
        this.download(blob,'prop-dragon-'+draft.id+'.zip');
        this.message.set('ZIP prepared locally. Review the files and credits before sharing.');
      }else{
        await this.library.credit(draft);
        this.message.set('Draft saved on this device. Nothing was uploaded.');
        this.extra.set([]);this.scroller().nativeElement.scrollTop=0;this.page.set('Private drafts');
      }
    }catch(e){this.message.set(e instanceof Error?e.message:'Could not prepare the draft.');}
    finally{this.saving.set(false);}
  }
  exportCredit(d:CreditDraft){
    const content={format:'prop-dragon-credit/1',status:'Private proposal. No rights granted.',...d};
    this.download(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}),'credits-'+d.id+'.json');
  }
  private download(blob:Blob,name:string){
    const a=document.createElement('a');
    a.download=name;a.href=URL.createObjectURL(blob);
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  async remove(id:string){
    if(this.confirm()!==id){this.confirm.set(id);return;}
    try{await this.library.forgetCredit(id);this.message.set('Draft removed.');}
    catch{this.message.set('Could not remove this draft.');}
    this.confirm.set('');
  }
}
