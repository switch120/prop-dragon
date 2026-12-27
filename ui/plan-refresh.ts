export type UsageNotice='focus'|'blur'|'plans'|'online'|{plan:string};
export const confirmationDelays=[2000,6000,15000,35000] as const;

// One instance per signed-in renderer. Only a trip to the plans page warrants
// short retries. The existing member heartbeat catches later changes.
export function planRefresh(read:()=>void,current:()=>string|undefined,message:(text:string)=>void){
  let baseline:string|undefined,attempt=0,focused=true,lastFocus=-Infinity;
  let waitingForFocus=false;
  let timer:ReturnType<typeof setTimeout>|undefined,dismiss:ReturnType<typeof setTimeout>|undefined;
  function cancel(){
    clearTimeout(timer);
    timer=undefined;
  }
  function finish(text:string){
    baseline=undefined;
    message(text);
    dismiss=setTimeout(()=>message(''),20000);
  }
  function notice(reason?:UsageNotice){
    if(reason==='plans'){
      cancel();
      clearTimeout(dismiss);
      baseline=current();
      attempt=0;
      waitingForFocus=true;
      message('');
      return;
    }
    if(reason==='blur'){
      focused=false;
      cancel();
      return;
    }
    if(reason==='focus'){
      const returning=!focused;
      focused=true;
      const remaining=lastFocus+2500-Date.now();
      if(!waitingForFocus&&remaining>0){
        // Rapid app switches still get a final read after the burst.
        if(returning)timer=setTimeout(()=>notice('focus'),remaining);
        return;
      }
      waitingForFocus=false;
      lastFocus=Date.now();
    }else if(reason!==undefined){
      if(!focused||reason!=='online'&&reason.plan===current())return;
    }
    cancel();
    if(baseline&&focused&&!waitingForFocus)message('Checking for a plan change…');
    read();
  }
  function received(plan?:string){
    cancel();
    if(!baseline)return;
    if(plan&&plan!==baseline){
      finish(plan+' is active. Your credits are up to date.');
      return;
    }
    if(!focused||waitingForFocus)return;
    if(attempt<confirmationDelays.length){
      timer=setTimeout(()=>{attempt++;read();},confirmationDelays[attempt]);
      return;
    }
    finish('If you paid, check that Web Studio shows the same email. Contact support before paying again.');
  }
  return {notice,received,dispose:()=>{cancel();clearTimeout(dismiss);baseline=undefined;}};
}
