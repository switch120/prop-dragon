import {Desktop} from './desktop';
import {Component,inject,input,output,signal} from '@angular/core';
import {memberRequest} from './pilot';
import {validateFile} from './asset-transfer';

type Job={request:string;task?:string;status:string;progress:number};
type Quote={credits:number;balance:number;email:string;tier:string;downloads:number|string;reason:string;connection:string;job?:Job};

@Component({
 selector:'pd-meshy',templateUrl:'./meshy-plugin.html',styleUrl:'./meshy-plugin.css'
})
export class MeshyPlugin {
  locked=inject(Desktop).accountLocked;
  project=input('');
  concept=input('');
  inspect=output<{file:File;key:string}>();
  expanded=signal(false);connected=signal(false);busy=signal(false);
  message=signal('');error=signal('');signIn=signal('');
  quote=signal<Quote|null>(null);job=signal<Job|undefined>(undefined);
  confirming=signal(false);
  private timer?:number;
  private state='';
  private alive=true;
  private deadline=0;
  ngOnDestroy(){this.alive=false;clearTimeout(this.timer);}
  private async request(action:string,fields:Record<string,unknown>={}){
    if(this.locked()&&['begin','finish','disconnect'].includes(action))throw Error('Finish or stop the import or game before changing accounts.');
    if(!this.alive)throw Error('Gallery closed.');
    const source=['state','begin','finish','disconnect'].includes(action)?{}:{key:this.project(),id:this.concept()};
    const value=await memberRequest({op:'meshy',action,...source,...fields});
    if(!this.alive)throw Error('Gallery closed.');
    return value;
  }
  private async run(fn:()=>Promise<void>){
    if(this.busy())return;
    clearTimeout(this.timer);this.busy.set(true);this.error.set('');this.message.set('');
    try{await fn();}
    catch(e){this.error.set(e instanceof Error?e.message:'Refresh to check Meshy.');}
    finally{this.busy.set(false);}
  }
  private later(fn:()=>void,delay:number){
    if(this.alive&&this.expanded())this.timer=window.setTimeout(fn,delay);
  }
  toggle(){
    this.expanded.update(v=>!v);
    clearTimeout(this.timer);this.confirming.set(false);
    if(this.expanded())this.refresh();
  }
  refresh(){
    void this.run(async()=>{
      this.confirming.set(false);this.quote.set(null);this.job.set(undefined);
      this.connected.set((await this.request('state')).connected);
      if(this.connected())await this.load();
      else if(this.state)this.later(()=>this.finish(),500);
    });
  }
  begin(){
    void this.run(async()=>{
      const {state,url}=await this.request('begin');
      if(!url?.startsWith('https://www.meshy.ai/oauth/authorize?'))throw Error('Meshy sign-in unavailable.');
      this.signIn.set(url);this.state=state;this.deadline=Date.now()+595000;
      this.later(()=>this.finish(),4000);
    });
  }
  cancel(){clearTimeout(this.timer);this.signIn.set('');this.state='';}
  finish(){
    void this.run(async()=>{
      if(Date.now()>this.deadline){this.cancel();throw Error('Sign-in expired. Start again.');}
      const response=await this.request('finish',{state:this.state});
      if(response.waiting){this.later(()=>this.finish(),4000);return;}
      this.cancel();this.connected.set(true);await this.load();
    });
  }
  disconnect(){
    void this.run(async()=>{
      const result=await this.request('disconnect');
      this.connected.set(false);this.confirming.set(false);this.quote.set(null);this.job.set(undefined);
      this.message.set(result.revoked?'Disconnected.':'Disconnected here. Check app access in Meshy to confirm revocation.');
    });
  }
  private async load(){
    if(!this.concept())return;
    const quote:Quote=await this.request('quote');
    this.quote.set(quote);this.update(quote.job);
  }
  private update(job?:Job){
    this.job.set(job);
    if(job?.task&&!['SUCCEEDED','FAILED','CANCELED'].includes(job.status)){
      this.later(()=>void this.run(async()=>this.update((await this.request('status')).job)),5000);
    }
  }
  build(){
    const quote=this.quote();
    if(!quote||quote.reason||!this.confirming())return;
    this.confirming.set(false);
    void this.run(async()=>{
      const old=this.job();
      this.message.set('Submitting the approved image…');
      try{
        const request=old&&!old.task?old.request:crypto.randomUUID();
        const result=await this.request('build',{request,credits:quote.credits,connection:quote.connection});
        this.message.set('');this.update(result.job);
      }catch(e){this.quote.set(null);this.message.set('Refresh before trying again.');throw e;}
    });
  }
  open(){
    void this.run(async()=>{
      const task=this.job()?.task;
      if(!task)return;
      this.message.set('Opening the GLB…');
      await this.request('download');
      let total=0,size=0;
      const buffers:ArrayBuffer[]=[];
      for(let part=0;part<32;part++){
        const data=await this.request('chunk',{part});
        if(!Number.isSafeInteger(data.size)||data.size<=0||data.size>64*1024*1024||(part&&size!==data.size))throw Error('Meshy file size changed.');
        size=data.size;
        const chunk=Uint8Array.from(atob(data.bytes),c=>c.charCodeAt(0));
        if(!chunk.length||total+chunk.length>size)throw Error('Incomplete Meshy download.');
        buffers.push(chunk.buffer);total+=chunk.length;
        this.message.set('Opening GLB · '+Math.round(100*total/size)+'%');
        if(total===size)break;
        await new Promise(done=>setTimeout(done,500));
      }
      if(total!==size)throw Error('Incomplete Meshy download.');
      const file=new File(buffers,'Meshy-'+task+'.glb',{type:'model/gltf-binary'});
      await validateFile(file);
      if(this.alive)this.inspect.emit({file,key:this.project()});
    });
  }
}
