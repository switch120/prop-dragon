export type Notice={kind:'online'|'offline'|'projects'|'creations'|'assets'|'gallery';key?:string};
export function listen(host:string,id:string,token:()=>Promise<string>,emit:(notice:Notice)=>void):()=>void;
