import {type Choice,type Disposition,type Priority} from '../api/finding-queue';

type Choices=Record<string,Choice>;
type State={ready:boolean;revision:string;choices:Choices};
export type CheckEdit={key:string;stamp:string}&({op:'decision';disposition:Disposition}|{op:'priority';priority:Priority|null});

// Keep project switches and foreground refreshes ordered with local decisions.
// The version also protects against a chat changing a finding between renders.
export class DesktopChecks{
  private revision='';
  private serial=Promise.resolve();
  private pending=0;
  constructor(private project:string,private legacy:Choices,private show:(data:Choices)=>void,private warn:(message:string)=>void){}
  private async request(body?:object):Promise<State>{
    const response=await fetch('/api/copper/library/'+this.project+'/checks',{
      cache:'no-store',signal:AbortSignal.timeout(10000),
      ...(body?{method:'POST',headers:{'Content-Type':'application/json','X-Copper-Action':'studio'},body:JSON.stringify(body)}:{})
    });
    if(!response.ok)throw Error('Check state unavailable');
    const data=await response.json();
    if(typeof data.ready!=='boolean'||typeof data.revision!=='string'||!data.choices)throw Error();
    return data;
  }
  private async load(){
    let state=await this.request();
    if(!state.ready){
      // Old decisions and priorities are device-local. Never copy free text,
      // comparison preferences, filters, private notes or another member's data.
      const rows=Object.entries(this.legacy).filter(([key,c])=>/^[a-f0-9]{24}-[a-z]+$/.test(key)&&c)
        .map(([key,{ack,priority}])=>({key,ack,priority}));
      do{
        const legacy=rows.splice(0,20);
        while(legacy.length>1&&new Blob([JSON.stringify(legacy)]).size>6500)rows.unshift(legacy.pop()!);
        state=await this.request({op:'initialize',legacy,complete:rows.length===0,revision:state.revision});
      }while(!state.ready);
    }
    return state;
  }
  refresh(edit?:CheckEdit){
    if(!edit&&this.pending)return;
    this.pending++;
    this.serial=this.serial.then(async()=>{
      try{
        if(!this.revision&&edit)this.revision=(await this.load()).revision;
        const state=edit?await this.request({...edit,revision:this.revision}):await this.load();
        this.revision=state.revision;
        if(this.pending===1)this.show(state.choices);
        this.warn('');
      }catch{
        this.revision='';
        if(edit)try{const state=await this.load();this.revision=state.revision;this.show(state.choices);}catch{}
        this.warn(edit?'Couldn’t save that change. Check the latest status and try again.':'Copper review history is unavailable. Reopen this project to retry.');
      }finally{this.pending--;}
    });
  }
}
