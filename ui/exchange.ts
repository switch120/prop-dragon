import {Sterling} from './flight/sterling';
import {GameFile} from './game-download';
import {FieldLibrary,matchesField} from './field-library';
import {Desktop} from './desktop';
import {Component,inject,computed,input,output,signal,OnDestroy,afterNextRender,ElementRef,viewChild} from '@angular/core';
import {Wildlife,wildlifeMatches,type Downloads} from './wildlife';
import {wildlifePictures} from './wildlife-pictures';
import {Icon} from './icon';
import {memberRequest} from './pilot';
import {illustrated,modes,type Mode,type Recipe} from './foundation';
import {matchingGameAssets,modelFoundation,packMode} from './exchange-catalog';
import {starterCredit,standalone,type ModelCopy,type StarterCredit,gameUse,memberLimit,design,finishes,from64,genres,source,titles,type Build,type Credit,type Design,type Receipt} from './collection';
import {fingerprint} from './reuse';
import {pictures} from './collection-pictures';

type Profile={id:string;name:string;bio:string;avatar:string;followers:number;following:boolean};
type Post={id:string;title:string;creator:string;mode:'reuse'|'showcase';version:string;pending:boolean;custom:boolean;
  credits:Credit[];liked:boolean;saved:boolean;reported:boolean;likes:number;uses:number;design?:Design;preview?:string;image:string};
type Feed={downloads?:Downloads;profiles:Profile[];items:Post[];me:string;moderator:boolean;paid:boolean;more:boolean};
type Page='Discover'|'Game assets'|'Wildlife'|'Following'|'Saved'|'Creators'|'Profile'|'Edit'|'Share'|'Model';
type GameAsset=ReturnType<typeof matchingGameAssets>[number];
const consent='community-beta-1';
const request=(action:string,params:object={})=>memberRequest({op:'community',action,...params});

function image(p:Post){
 if(p.design)return pictures[p.design.pack];
 if(!p.preview)return '';
 const b=from64(p.preview),canvas=document.createElement('canvas');canvas.width=144;canvas.height=120;
 const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(144,120);
 for(let i=0;i<b.length/3;i++)pixels.data.set([b[3*i],b[3*i+1],b[3*i+2],255],i*4);
 ctx.putImageData(pixels,0,0);return canvas.toDataURL();
}
@Component({selector:'pd-exchange',imports:[Sterling,GameFile,Icon,Wildlife,FieldLibrary],templateUrl:'./exchange.html',styleUrl:'./exchange.css'})
export class Exchange implements OnDestroy{
 locked=inject(Desktop).accountLocked;
 sharing=input(false);online=input(false);project=input('');recipe=input<Recipe>();openCopy=output<ModelCopy>();
 standalone=standalone;
 credit=computed(()=>starterCredit(this.model(),this.receipt()));
 keepCredit=output<{credit:StarterCredit;open:boolean}>();
 top=output<void>();
 initialSearch=input('');
 private search=viewChild<ElementRef<HTMLInputElement>>('search');
 openGame=output<GameAsset['game']>();
 wildlifeImage=wildlifePictures['grove-azure-kingfisher'];
 wildlifeSearch='';
 matchesWildlife=computed(()=>this.query().trim()?wildlifeMatches(this.query()).length:0);
 fieldMatches=computed(()=>this.query().trim()?matchesField(this.query()):0);
 pages=['Discover','Game assets','Wildlife','Following','Saved','Creators'] as const;
 page=signal<Page>('Discover');last:Page='Discover';busy=signal(false);message=signal('');
 feed=signal<Feed>({profiles:[],items:[],me:'',moderator:false,paid:false,more:false});
 people=computed(()=>new Map(this.feed().profiles.map(p=>[p.id,p])));
 own=computed(()=>this.people().get(this.feed().me));author=signal('');
 creator=computed(()=>this.people().get(this.author()));
 selected=signal('');item=computed(()=>this.feed().items.find(p=>p.id===this.selected()));
 gameUse=gameUse;memberLimit=memberLimit;
 titles=titles;genres:Mode[]=[...genres,'depth'];finishes=finishes;modes=modes;pictures=pictures;source=source;packMode=packMode;
 symbols:Record<string,string>={leaf:'❧',star:'✦',moon:'☽',flame:'♨',dragon:'♞'};
 avatars=Object.keys(this.symbols);
 query=signal('');filter=signal<Mode|''>('');reusable=signal(false);
 gameAssets=computed(()=>matchingGameAssets(this.query(),this.filter()));
 illustrated=illustrated;
 showSterling=computed(()=>(!this.filter()||this.filter()==='depth')&&this.matches('Sterling silver dragon rigged animated GLB First Flight 2.5D'));
 matches=(s:string)=>s.toLowerCase().includes(this.query().trim().toLowerCase());
 cards=computed(()=>this.feed().items.filter(p=>{
   const a=this.people().get(p.creator),page=this.page();
   return (page!=='Following'||a?.following)&&(page!=='Saved'||p.saved)&&(page!=='Profile'||p.creator===this.author())&&
    (!this.reusable()||p.mode==='reuse')&&(!this.filter()||p.design&&packMode(p.design.pack)===this.filter())&&
    this.matches(p.title+' '+a?.name+' '+(p.design?titles[p.design.pack]:''));
 }));
 kits=computed(()=>titles.map((_,i)=>i).filter(i=>(!this.filter()||this.filter()===packMode(i))&&
   this.matches(titles[i]+' '+modes[packMode(i)][0]+' '+source(i))));
 alias=signal('');bio=signal('');avatar=signal('leaf');agree=signal(false);confirm=signal('');
 model=signal<Build>(design(0));config=computed(()=>{const m=this.model();return 'pack'in m?m:null;});
 title=signal('');license=signal('showcase');parent=signal('');receipt=signal<Receipt|undefined>(undefined);
 art=signal('');choice=signal<Mode|undefined>(undefined);reviewed=signal(false);
 foundation=computed(()=>modelFoundation(this.selected()?this.item()?.design?.pack??0:this.config()?.pack??0,this.recipe(),this.choice()));
 private stopped=false;private token=0;private angle=0;private nextShare=false;
 constructor(){afterNextRender(()=>{if(this.initialSearch())this.search()?.nativeElement.focus();});}
 ngOnInit(){this.query.set(this.initialSearch());if(this.online())void this.refresh();}
 ngOnDestroy(){this.stopped=true;this.token++;}
 async run(job:()=>Promise<void>){
   if(this.busy()||this.stopped)return;
   this.busy.set(true);this.message.set('');this.confirm.set('');
   try{await job();}catch(e){this.message.set(e instanceof Error?e.message:'Please try again.');}
   finally{this.busy.set(false);}
 }
 async load(){
   const data:Feed=await request('browse',{page:0});
   for(let i=1;data.more&&i<22;i++){
     const next:Feed=await request('browse',{page:i});data.items.push(...next.items);data.more=next.more;
   }
   if(this.stopped)return;
   data.items=Array.from(new Map(data.items.map(p=>[p.id,p])).values());
   for(const p of data.items)p.image=image(p);
   this.feed.set(data);
   const token=++this.token;
   void this.paint(data.items,token).catch(()=>{});
 }
 async paint(posts:Post[],token:number){
   const models=posts.filter(p=>p.design&&(p.design.finish||p.design.offset));
   if(!models.length)return;
   const {studio}=await import('./collection-render');
   if(token!==this.token)return;
   const bench=studio();
   try{for(const post of models){
     if(token!==this.token)return;
     const canvas=await bench.render(post.design!,360,270);
     if(token!==this.token)return;
     const image=canvas.toDataURL('image/webp',.93);
     this.feed.update(f=>({...f,items:f.items.map(p=>p.id===post.id?{...p,image}:p)}));
     await new Promise(resolve=>setTimeout(resolve,16));
   }}finally{bench.close();}
 }
 refresh(){return this.run(()=>this.load());}
 clear(){this.query.set('');this.filter.set('');this.reusable.set(false);}
 go(page:Page){
   this.page.set(page);this.message.set('');this.confirm.set('');this.agree.set(false);this.top.emit();
 }
 tab(page:Page){this.wildlifeSearch='';this.clear();this.go(page);}
 wildlifeSearchResults(){this.wildlifeSearch=this.query();this.go('Wildlife');}
 profile(id:string){this.author.set(id);this.tab('Profile');}
 edit(share=false){
   const p=this.own();this.nextShare=share;
   this.alias.set(p?.name||'');this.bio.set(p?.bio||'');this.avatar.set(p?.avatar||'leaf');this.go('Edit');
 }
 saveProfile(){
   if(this.locked())return;
   return this.run(async()=>{
     await request('profile',{name:this.alias().trim(),bio:this.bio().trim(),avatar:this.avatar(),consent});
     await this.load();
     if(this.nextShare)this.go('Share');else this.profile(this.feed().me);
   });
 }
 change(action:string,id?:string,on?:boolean){
   if(action==='hide'&&this.locked())return;
   return this.run(async()=>{
     await request(action,{...(id?{id}:{}),...(on===undefined?{}:{on})});
     await this.load();
     if(action==='withdraw'||action==='hide'||action==='approve')this.tab('Discover');
     this.message.set(({hide:'Profile removed.',withdraw:'Listing withdrawn. Previously received copies remain available to their creators.',
      approve:'Model published.',report:'Sent for moderator review.'} as Record<string,string>)[action]||'');
   });
 }
 stock(id:number){
   this.last=this.page();this.model.set(design(id));this.selected.set('');this.receipt.set(undefined);
   this.choice.set(undefined);this.title.set(titles[id]);this.art.set(pictures[id]);
   this.angle=0;this.go('Model');
 }
 detail(p:Post){
   this.last=this.page();this.selected.set(p.id);this.title.set(p.title);this.receipt.set(undefined);
   this.reviewed.set(false);this.art.set(p.image);this.choice.set(undefined);
   this.angle=0;this.go('Model');
 }
 share(current=false){
   if(!current){this.model.set(design(0));this.title.set(titles[0]);this.art.set(pictures[0]);}
   this.parent.set(current&&this.receipt()?this.receipt()!.id:'');
   this.license.set('showcase');this.angle=0;
   if(!this.own())this.edit(true);else this.go('Share');
 }
 async draw(m:Build,angle=0){
   const renderer=await import('./collection-render');
   const url=await renderer.picture(m,renderer.viewAngle(m)+angle);
   this.model.set(m);this.art.set(url);this.angle=angle;
 }
 rotate(d:number){return this.run(()=>this.draw(this.model(),this.angle+d));}
 adjust(prop:keyof Design,num:number){
   return this.run(async()=>{
     const m=prop==='pack'?design(num):{...(this.config()||design(0)),[prop]:num};
     if(prop==='pack'){this.title.set(titles[num]);this.parent.set('');}
     if(!m.offset)m.extra=0;
     await this.draw(m);this.agree.set(false);
   });
 }
 upload(input:HTMLInputElement){
   const file=input.files?.[0];input.value='';if(!file)return;
   return this.run(async()=>{
     const mesh=await (await import('./member-model')).convert(file);
     await this.draw(mesh);this.title.set('');this.parent.set('');this.agree.set(false);
   });
 }
 publish(){
   return this.run(async()=>{
     if(!this.agree()||!this.art())return;
     const model=this.model(),preview='vertices'in model?await (await import('./collection-render')).pixels(this.art()):'';
     const data=await request('publish',{consent,title:this.title().trim(),parent:this.parent(),mode:this.license(),model,preview});
     await this.load();this.profile(this.feed().me);
     this.message.set(data.pending?'Submitted for review. Only you and the moderator can see this copy.':'Shared with signed-in members.');
   });
 }
 review(p:Post){
   return this.run(async()=>{const data=await request('review',{id:p.id});await this.draw(data.model);this.reviewed.set(true);});
 }
 reuse(p:Post){
   return this.run(async()=>{
     const {model,receipt}=await request('reuse',{id:p.id,version:p.version,consent});
     if(receipt.version!==p.version||receipt.id!==p.id||await fingerprint(new TextEncoder().encode('pd-model-1\n'+JSON.stringify(model)))!==p.version)
       throw Error('The model version changed. Refresh Community.');
     await this.draw(model);this.receipt.set(receipt);
     await this.load();this.message.set('Copy ready. Choose a project preview or download a credited copy below.');
   });
 }
 export(kind:'model'|'project'|'studio'){
   return this.run(async()=>{
     const r=this.foundation().selected,credit=this.credit();
     const api=await import('./collection-render');
     const slug=this.title().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,60)||'Model';
     if(kind==='studio'){
       const bytes=await api.binary(this.model(),this.receipt());
       if(!this.stopped)this.openCopy.emit({file:new File([new Uint8Array(bytes)],slug+'.glb',{type:'model/gltf-binary'}),credit});
       return;
     }
     const bytes=await api.pack(this.model(),this.receipt(),kind==='project'?r:undefined);
     if(this.stopped)return;
     const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/zip'}));
     a.download=slug+(kind==='project'?'-'+r.mode:'')+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
     if(credit)this.keepCredit.emit({credit,open:false});
     this.message.set('Prepared '+a.download+' with credits and a version record.');
   });
 }
}
