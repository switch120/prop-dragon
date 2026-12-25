import {WorkspaceFrame} from './frame';
import {ChangeDetectorRef,Component,ElementRef,effect,computed,inject,input,output,signal,viewChild} from '@angular/core';
import {DatePipe} from '@angular/common';
import {drawSheet} from './reference-sheet';
import {downloadFile} from './foundation-vault';
import {ConceptGallery} from './concept-gallery';
import {Icon} from './icon';
import {Desktop} from './desktop';
import {account,memberRequest} from './pilot';
import type {GameInfo} from '../api/game-details';
import {cloudFile} from './revisions';
import {GameOrganizer} from './game-organizer';

type Creation={key:string;title:string;kind:string};
type Creator={displayName:string;studioName:string;role:string;experience:string;avatar:string;bio:string};
type Brief={foundation?:import('./foundation').Recipe;name:string;genre:string;platform:string;description:string;directions:string};
export type ProjectBrief=Brief&{key:string;rev:string};
type Panel='My Creations'|'Creator profile'|'Project settings';
const avatars:Record<string,string>={initials:'',dragon:'🐉',leaf:'🌿',flame:'🔥',moon:'🌙',star:'⭐'};
const blank:Creator={displayName:'',studioName:'',avatar:'initials',bio:'',role:'',experience:''};
@Component({selector:'pd-workbench',imports:[Icon,DatePipe,ConceptGallery],templateUrl:'./workbench.html',styleUrl:'./workbench.css'})
export class Workbench {
  frame=inject(WorkspaceFrame);
  desktop=inject(Desktop);
  private changes=inject(ChangeDetectorRef);
  connected=computed(()=>!!account()||!!this.desktop.api?.workspace);
  game=input<GameInfo>();
  syncMode=input('');
  title=input.required<string>();
  projectKey=input.required<string>();
  organizer=input.required<GameOrganizer>();
  create=output<void>();add=output<void>();checks=output<void>();
  opened=output<File|{path:string}>();
  sculpted=output<{file:File;key:string}>();
  deleted=output<string>();
  cleanup=output<string[]>();
  confirmation=signal('');deleting=signal(false);
  limit=signal<number|null>(null);
  count=computed(()=>this.projects().filter(p=>p.key!=='workshop').length);
  full=computed(()=>this.limit()!==null&&this.count()>=this.limit()!);
  capacity=computed(()=>this.count()+(this.count()===1?' cloud project':' cloud projects')+(this.limit()===null?' · Unlimited':' · '+this.limit()+' included'));
  target=computed(()=>this.projects().find(p=>p.key===this.projectKey()&&p.key!=='workshop'));
  changed=output<ProjectBrief[]>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  mode=signal<Panel>('My Creations');
  ready=signal(false);busy=signal(false);error=signal('');notice=signal('');
  creator=signal<Creator>(blank);avatarOptions=Object.keys(avatars);
  identity=computed(()=>this.desktop.member()?.displayName||this.creator().displayName||this.desktop.accountName()||'Creator');
  avatar=computed(()=>this.symbol(this.creator().avatar,this.identity()));
  symbol(option:string,name:string){return avatars[option]||name.trim().charAt(0).toUpperCase()||'P';}
  edit={...blank};
  items=signal<Creation[]>([]);cursor='';query=signal('');
  projects=signal<ProjectBrief[]>([]);
  filtered=computed(()=>this.items().filter(i=>i.title.toLowerCase().includes(this.query().toLowerCase().trim())));
  results=computed(()=>this.organizer().entries().filter(a=>[a.name,a.kind,...this.organizer().labels(a)].join(' ').toLowerCase().includes(this.query().toLowerCase().trim())));
  form:Brief={name:'',genre:'',description:'',directions:'',platform:''};
  private key='';private rev='';private sequence=0;
  date(item:Creation){return Number(item.key.split('#')[0]);}
  constructor(){
    effect(()=>{
      if(this.organizer().draft()&&this.sheet().nativeElement.open&&this.mode()==='Project settings'&&this.key===this.projectKey())this.fill();
    });
  }
  async ngOnInit(){
    try{await this.load();}catch{/* Explicit opens offer a retry. */}
  }
  private update(rows:ProjectBrief[]){
    this.projects.set(rows);this.changed.emit(rows);
  }
  async reloadProjects(){
    if(!this.busy())await this.load();
  }
  private async load(){
    const seq=++this.sequence;
    if(!this.connected()){
      this.update(JSON.parse(localStorage.getItem('pd.local.projects')||'[]'));
      return;
    }
    const info=await memberRequest({op:'workspace'});
    if(seq!==this.sequence)return;
    this.limit.set(info.limit??null);
    if(info.deleted?.length)this.cleanup.emit(info.deleted);
    if(Array.isArray(info.projects))this.update(info.projects);
    if(info.creator)this.creator.set(info.creator);
  }
  private async task(job:()=>Promise<void>){
    if(this.busy())return;
    this.error.set('');this.notice.set('');this.busy.set(true);
    try{await job();}
    catch(e){this.error.set(e instanceof Error?e.message:'Could not connect. Please retry.');}
    finally{this.busy.set(false);}
  }
  show(mode:Panel){
    if(this.busy())return;
    this.deleting.set(false);this.confirmation.set('');
    this.ready.set(false);this.mode.set(mode);this.query.set('');this.key=this.projectKey();
    if(mode==='Creator profile'){
      if(this.sheet().nativeElement.open)this.frame.leave();
      this.sheet().nativeElement.showModal();
    }else this.frame.open(mode==='My Creations'?'Creations':'Project',this.sheet().nativeElement);
    if(mode==='My Creations'){this.items.set([]);this.cursor='';this.list();return;}
    void this.task(async()=>{
      await this.load();
      this.ready.set(true);this.edit={...this.creator()};
      const row=this.projects().find(r=>r.key===this.key);
      this.rev=row?.rev||'';
      const game=this.game(),draft=this.organizer().draft();
      this.form={name:row?.name||game?.name||this.title(),genre:row?.genre??draft?.genre??'',platform:row?.platform??'',
        description:row?.description??(game?.description||draft?.description||''),directions:row?.directions??draft?.directions??''};
    });
  }
  list(more=false){
    void this.task(async()=>{
      const r=await memberRequest(more?{op:'library',cursor:this.cursor}:{op:'library'});
      this.items.set(more?[...this.items(),...r.items]:r.items);
      this.cursor=r.cursor||'';
    });
  }
  review=viewChild.required<ElementRef<HTMLDialogElement>>('review');
  drawing=viewChild.required<ElementRef<HTMLCanvasElement>>('drawing');
  concept=signal<Creation|null>(null);
  self=this;
  gallery=viewChild.required(ConceptGallery);
  startReference(spec={kind:'custom',prompt:''},item?:Creation){
    if(this.busy())return;
    if(!item){this.gallery().show(spec.prompt);return;}
    this.error.set('');this.concept.set(null);this.review().nativeElement.showModal();
    void this.task(async()=>{
      const res=await memberRequest({op:'reference',key:item.key});
      drawSheet(this.drawing().nativeElement,res.reference);this.concept.set(item);
    });
  }
  exportReference(){
    this.drawing().nativeElement.toBlob(file=>{if(file)downloadFile(file,'Copper-reference.png');});
  }
  open(item:Creation){
    void this.task(async()=>{
      const r=await memberRequest({op:'creation',key:item.key});
      if(this.desktop.browser){
        this.opened.emit(cloudFile(r));
      }else this.opened.emit({path:r.path});
      this.review().nativeElement.close();this.sheet().nativeElement.close();
    });
  }
  saveCreator(){
    void this.task(async()=>{
      const r=await memberRequest({op:'saveCreator',data:this.edit});
      this.creator.set(r.creator);
      if(this.desktop.hasAccount)await this.desktop.refreshMember();
      this.notice.set('Profile saved on Web and Desktop.');
    });
  }
  fill(){
    const draft=this.organizer().draft();
    if(draft)for(const k of ['genre','description','directions'] as const)if(!this.form[k])this.form[k]=draft[k];
    this.changes.markForCheck();
  }
  blank(name:string,key='pd-'+crypto.randomUUID()){
    return this.saveBrief(key,'',{name,genre:'',description:'',platform:'',directions:''});
  }
  removeProject(){
    void this.task(async()=>{
      const project=this.target();
      if(!project||this.key!==project.key||this.confirmation()!==project.name)throw Error('Type the saved project name to confirm.');
      const {key,rev}=project;
      const next:ProjectBrief[]=this.connected()?(await memberRequest({op:'deleteProject',key,rev})).projects:this.projects().filter(row=>row.key!==key);
      if(!this.connected())localStorage.setItem('pd.local.projects',JSON.stringify(next));
      this.sequence++;this.deleted.emit(key);this.update(next);this.sheet().nativeElement.close();
    });
  }
  async saveBrief(key:string,rev:string,data:Brief){
    const seq=++this.sequence;
    const rows:ProjectBrief[]=this.connected()?(await memberRequest({op:'saveProject',key,rev,data})).projects:
      [{...data,key,rev:crypto.randomUUID()},...this.projects().filter(p=>p.key!==key)];
    const row=rows.find(r=>r.key===key);
    if(!row||seq!==this.sequence)throw Error('Reopen the project to refresh its settings.');
    if(!this.connected())localStorage.setItem('pd.local.projects',JSON.stringify(rows));
    this.update(rows);
    return row;
  }
  saveProject(){
    void this.task(async()=>{
      if(this.projectKey()!==this.key)throw Error('Project changed. Reopen settings.');
      const data={...this.form,name:this.form.name.trim()};
      if(!data.name)throw Error('Enter a project name.');
      const cloud=this.connected();
      const foundation=this.projects().find(p=>p.key===this.key)?.foundation;
      if(foundation)data.foundation=foundation;
      this.rev=(await this.saveBrief(this.key,this.rev,data)).rev;
      this.notice.set(cloud?'Project details saved on Web and Desktop.':'Project details saved locally.');
    });
  }
}
