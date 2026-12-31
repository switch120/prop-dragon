// Keep the service's plan identifier unchanged for entitlement and billing checks.
export function planLabel(plan?:string){
  return plan==='Community'?'Community (free)':plan||'';
}
