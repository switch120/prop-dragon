import {Answer} from './answer';
import {desktopCredits} from './desktop-credits';
import {StudioLibrary} from './studio-library';
import {Component,inject, OnInit, OnDestroy, computed, input, signal} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import {Icon} from './icon';

type Edit={kind:string;name:string;shape:string;material:string;bone:string;parent:string;size:number[];scale:number[];offset:number[];center:number[];head:number[];tail:number[];target:number;color:string;factor:number;roughness:number;metallic:number};
type Profile={triangles:number;uniqueFaces?:number;vertices:number;bytes:number;geometry:number;previewMs:number|null;rasterMs:number|null};
type Attempt={index:number;profile?:Profile;diff?:Record<string,{outline:number;mae:number}>;trianglesAdded?:number;
  regression?:{status:string;reason:string;visual:{views:{name:string;outline:number;changed:number}[]};uv:{reason:string};
    detail?:{reason:string;changed?:number};materials?:{reason:string;omitted:number;changes:{material:string;field:string;from:unknown;to:unknown}[]};
    lighting?:{reason:string;worst?:{material:string;changed:number}}};
  proof?:{bones:string[];added:string[];reshaped:string[];jointSamples:number;maxJointDrift:number;nativeReopened:boolean;
    bindings:{mesh:string;bone:string}[];regions:{name:string;material:string;vertices:number}[]};idea:{title:string;edits:Edit[]};accepted:boolean;nativeDigest?:string;decision?:'approved'|'rejected';
  review:{critique:string;decision:string};reason:string};
type Timing={primitives:number;ms:number;p95:number;draws:number};
type Row={level:string;widths:number;current:Timing;automatic:Timing;copper:Timing};
type Installation={digest:string;status:string;expires:number;plan:{strategy:string;evidence:string;take:number;
  files:{path:string;size:number;before:string|null;after:string;diff?:string}[]}};
type Run={id:string;installation?:Installation;proposal?:{bias:number;hints:{path:string;bias:number;shared:boolean}[]};
  lod?:{status:string;message?:string;analysis?:string;provider?:string;recommendation?:string;bias:number;result?:{godot:string;adapter:string;renderer:string;width:number;height:number;frames:number;rows:Row[]}};baseline?:Profile;optimization?:boolean;prompt:string;version:string;step:string;message:string;created:string;phase:string;uses:string[];attempts:Attempt[];hasOriginal:boolean};
type State={runs:Run[];busy:boolean;version:string;
  usage:{managed?:boolean;wallet?:{remaining:number;render:number;benchmark:number;perUSD:number};reviewers:number;limit:number;remaining:number;estimate?:{plan:number;review:number;samples:number;planReserve:number;reviewReserve:number};spent:number;engines:{plan:string;review:string};configured:boolean;expires?:string}};
type Model={creation?:unknown;id:string;name:string;path:string;version?:string;mtime:number;uses:string[]};

@Component({selector:'gam-copper',imports:[Answer,Icon,DatePipe,DecimalPipe],templateUrl:'./copper.html',styleUrl:'./copper.css'})
export class CopperStudio implements OnInit,OnDestroy {
  private library=inject(StudioLibrary);
  attached=signal('');
  async attach(run:string,index:number,native:boolean){
    if(this.sending())return;
    this.sending.set(true);this.error.set('');this.attached.set('');
    try{
      const id=this.asset().id,verify=this.library.check(id);
      const files=await Promise.all((native?['blend','glb']:['glb']).map(async ext=>{
        const res=await fetch(this.base()+'/'+run+'/take-'+index+'/model.'+ext,{cache:'no-store'});
        if(!res.ok)throw Error('Could not read the approved file.');
        return new File([await res.blob()],'Copper edit.'+ext);
      }));
      verify();
      await this.library.attach(id,files);
      this.attached.set(run+'/'+index);
    }catch(e){this.error.set(e instanceof Error?e.message:'Could not attach this edit.');}
    finally{this.sending.set(false);}
  }
  confirmInstall=signal('');
  expired(i:Installation){return i.expires<=Date.now();}
  install(r:Run,digest:string,decision:'approved'|'declined'){
    if(decision==='approved'&&this.confirmInstall()!==digest)return;
    this.confirmInstall.set('');
    void this.post('/'+r.id+'/install',{digest,decision});
  }
  initial=input('');
  release=input('');
  initialRun=input('');
  preview=signal<{src:string;title:string}|null>(null);
  magnification=signal(1);
  dimensions=signal('');
  enlarge(dialog:HTMLDialogElement,src:string,title:string){
    this.preview.set({src,title});this.dimensions.set('');this.magnification.set(1);
    dialog.showModal();
  }
  asset=input.required<Model>();
  project=input.required<string>();
  state=signal<State|null>(null);
  error=signal('');
  sending=signal(false);
  composing=signal(false);
  desired=signal(1);
  bias=signal<number|null>(null);
  timed=computed(()=>this.run()?.lod?.status==='running');
  recommendation(rows:Row[]){
    const auto=rows.filter(r=>r.automatic.ms<r.copper.ms).map(r=>r.level);
    if(auto.length===rows.length)return 'Try Godot’s automatic LOD first. It used less frame time than the custom meshes in every view.';
    if(auto.length)return 'Compare Godot’s automatic LOD before switching the whole set. It was faster than Copper at '+auto.join(', ')+'.';
    if(rows.every(r=>r.copper.ms<r.current.ms&&r.copper.ms<r.automatic.ms))return 'Try the three custom levels together. They had the lowest median at every tested distance.';
    return 'Review each use separately. The custom levels did not consistently reduce frame time.';
  }
  faster(row:Row){
    const n=this.savings(row.copper.ms,row.current.ms);
    return Math.abs(n)+'% '+(n>=0?'less':'more');
  }
  startBenchmark(run:Run){
    if(!run.proposal||this.pending())return;
    void this.post('/'+run.id+'/benchmark',{bias:this.bias()??run.proposal.bias});
  }
  optimize=signal(false);
  heat=signal(false);
  focus=signal(0);
  split=signal(50);
  active=computed(()=>this.drafts().find(d=>d.index===this.focus()));
  text=signal('');
  angle=signal('front');
  chosen=signal('');
  run=computed(()=>this.state()?.runs.find(r=>r.id===this.chosen())??this.state()?.runs[0]);
  current=computed(()=>String(this.asset().version??this.asset().mtime));
  base=computed(()=>'/api/copper/'+this.project()+'/'+this.asset().id);
  pending=computed(()=>this.sending()||this.state()?.busy);
  cost=computed(()=>desktopCredits(this.state()?.usage.reviewers||1));
  quote=computed(()=>{
    const u=this.state()?.usage,estimate=u?.estimate;
    if(!u||!estimate)return null;
    const count=u.reviewers||1;
    if(this.optimize())return {price:3*count*estimate.review,max:3*count*estimate.reviewReserve,history:estimate.samples,
      blocked:!u.managed&&u.remaining+1e-8<3*count*estimate.reviewReserve};
    return {price:estimate.plan+this.desired()*count*estimate.review,
      max:estimate.planReserve+3*count*estimate.reviewReserve,history:estimate.samples,
      blocked:!u.managed&&u.remaining+1e-8<estimate.planReserve};
  });
  drafts=computed(()=>this.run()?.phase==='done'?this.run()?.attempts.filter(t=>t.accepted||t.diff)??[]:[]);
  expiryWarning=computed(()=>{
    const expires=this.state()?.usage.expires;
    return expires&&Date.parse(expires)<Date.now()+5*86400000;
  });
  private controller=new AbortController();
  private tick?:ReturnType<typeof setTimeout>;
  private generation=0;
  ngOnInit(){this.composing.set(!!this.initial());this.chosen.set(this.initialRun());this.optimize.set(this.initial().startsWith('Optimize · '));this.text.set(this.initial());void this.refresh();}
  ngOnDestroy(){this.controller.abort();clearTimeout(this.tick);}
  private async refresh(){
    clearTimeout(this.tick);
    const id=++this.generation;
    try{
      const r=await fetch(this.base()+(this.initialRun()?'?include='+encodeURIComponent(this.initialRun()):''),{signal:this.controller.signal,cache:'no-store'});
      if(!r.ok)throw Error();
      const data:State=await r.json();
      if(id!==this.generation||this.controller.signal.aborted)return;
      this.state.set(data);
      if(this.error()==='Connection lost. Retrying…')this.error.set('');
    }catch{if(!this.controller.signal.aborted)this.error.set('Connection lost. Retrying…');}
    finally{
      if(id===this.generation&&!this.controller.signal.aborted)
        this.tick=setTimeout(()=>void this.refresh(),this.state()?.busy||this.run()?.installation?.status==='approved'?1800:12000);
    }
  }
  async post(path:string,body:unknown){
    if(this.sending())return;
    this.error.set('');this.sending.set(true);
    try{
      const response=await fetch(this.base()+path,{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},
        body:JSON.stringify(body),signal:this.controller.signal});
      const result=await response.json();
      if(!response.ok)throw Error(typeof result.message==='string'?result.message:'Could not save this request.');
      if(!path){this.composing.set(false);this.focus.set(0);this.heat.set(false);this.text.set('');this.chosen.set(result.id);this.angle.set('front');}
    }catch(e){this.error.set(e instanceof Error?e.message:'Unable to reach the studio.');}
    finally{this.sending.set(false);if(!this.controller.signal.aborted)await this.refresh();}
  }
  submit(){
    if((!this.text().trim()&&!this.optimize())||this.pending()||this.quote()?.blocked||!this.state()?.usage.configured)return;
    void this.post('',{release:this.release()||undefined,prompt:this.text().trim()||'Compare three lower-poly candidates against the original.',slots:this.optimize()?1:this.desired(),optimization:this.optimize(),version:this.current()});
  }
  savings(n:number,base:number){return base>0?Math.round(1000*(1-n/base))/10:0;}
  image(run:Run,index?:number,heat=false){return this.base()+'/'+run.id+'/'+(index?'take-'+index:'original')+'/'+this.angle()+(heat?'-diff':'')+'.png';}
  decisions(run:Run,take:Attempt,decision:string){void this.post('/'+run.id+'/decision',{index:take.index,decision});}
  describe(edit:Edit){
    const vector=(a:number[])=>a.map(n=>Number(n.toFixed(4))).join(', ');
    if(edit.kind==='add')return edit.name+' · '+edit.shape+' ('+vector(edit.size)+') at '+vector(edit.center)+(edit.material?' · '+edit.material:'')+(edit.bone?' → '+edit.bone:'');
    if(edit.kind==='bone')return 'Joint '+edit.name+' on '+edit.parent+' · '+vector(edit.head)+' → '+vector(edit.tail);
    if(edit.kind==='reshape')return 'Reshape '+edit.name+(edit.material?' / '+edit.material:'')+' · XYZ scale '+vector(edit.scale)+' · offset '+vector(edit.offset);
    if(edit.kind==='scale')return 'Scale '+edit.factor+'×';
    if(edit.kind==='tempo')return 'Playback '+edit.factor+'×';
    return [edit.color,edit.metallic>=0?'Metal '+edit.metallic:'',edit.roughness>=0?'Roughness '+edit.roughness:''].filter(Boolean).join(' · ');
  }
}
