// Keep the reference on this client only. Do not persist draft text, impact or view.
const lifetime=14*24*60*60*1000;
export function reportKey(client:string,id?:string){
  return id?'pd.last-report.v1.'+client+'.'+id:'';
}
export function validReceipt(value:unknown):value is string{
  return typeof value==='string'&&/^PD-[A-F0-9]{12}$/.test(value);
}
export function lastReport(key:string){
  if(!key)return '';
  try{
    const raw=localStorage.getItem(key);
    if(!raw)return '';
    const record=JSON.parse(raw);
    const now=Date.now();
    if(validReceipt(record?.reference)&&Number.isSafeInteger(record.expires)&&
      record.expires>now&&record.expires<=now+lifetime)return record.reference as string;
    localStorage.removeItem(key);
  }catch{/* Storage may be unavailable. Reporting must still work. */}
  return '';
}
export function keepReport(key:string,reference:string){
  if(!key||!validReceipt(reference))return false;
  try{
    localStorage.setItem(key,JSON.stringify({reference,expires:Date.now()+lifetime}));
    return true;
  }catch{return false;}
}
