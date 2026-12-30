// Older services return an account-wide collection. Retain only the project
// association locally. The GLB, source, conversation and versions stay together.
export type Creation={key:string;title:string;kind:string;project?:string;mesh?:{id:string;created:number;summary?:string;weathered?:boolean}};
type Study={id:string;type:string;status:string;created:number;title?:string;prompt?:string;weathered?:boolean};
const prefix=(owner:string)=>'pd.creation.project.v1.'+encodeURIComponent(owner)+'.';
// Hosted keys include the original request UUID. Remember the request before
// sending it so a disconnect after settlement cannot orphan the result.
const address=(owner:string,key:string)=>prefix(owner)+key;
function requestAddress(owner:string,key:string){
  const id=/^\d{13}#([0-9a-f-]{36})$/.exec(key)?.[1];
  return id?address(owner,id):'';
}
export function creationHome(owner:string,item:Creation){
  if(item.project)return item.project;
  const saved=localStorage.getItem(address(owner,item.key));
  if(saved)return saved;
  const pending=requestAddress(owner,item.key);
  const project=pending&&localStorage.getItem(pending);
  if(project)rememberCreation(owner,item.key,project);
  return project||'';
}
export function rememberCreation(owner:string,key:string,project:string){
  if(!owner||!key||!project||project==='workshop')throw Error('Choose a project first.');
  const prior=localStorage.getItem(address(owner,key));
  if(prior&&prior!==project)throw Error('This model already belongs to another game. Refresh My Creations.');
  try{
    localStorage.setItem(address(owner,key),project);
    const pending=requestAddress(owner,key);
    if(pending&&localStorage.getItem(pending)===project)localStorage.removeItem(pending);
  }
  catch{throw Error('Unable to save the project association. Check local storage and try again.');}
}
export function releaseCreations(owner:string,deleted:string[]){
  if(!owner||!deleted.length)return;
  const start=prefix(owner);
  for(let i=localStorage.length-1;i>=0;i--){
    const k=localStorage.key(i);
    if(k?.startsWith(start)&&deleted.includes(localStorage.getItem(k)||''))localStorage.removeItem(k);
  }
}
function hasLocalHomes(owner:string,project:string){
  const start=prefix(owner);
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(k?.startsWith(start)&&localStorage.getItem(k)===project)return true;
  }
  return false;
}
type ReadPage=(request:Record<string,unknown>)=>Promise<{items:Creation[];cursor?:string}>;
// A page may contain no matches. Continue through every cursor, even on an
// older server, so project search and plugin handoffs see the same collection.
export async function projectCreations(owner:string,project:string,filter:string,read:ReadPage,current:()=>boolean){
  const items=new Map<string,Creation>();
  // Older local assignments still matter after the server gains scoping.
  const filters=filter&&filter===project&&hasLocalHomes(owner,project)?[filter,'unassigned']:[filter];
  for(const scope of filters){
    const seen=new Set<string>();
    let cursor:string|undefined;
    while(current()){
      const page=await read({op:'library',...(scope?{project:scope}:{}),...(cursor?{cursor}:{})});
      if(!current())return [];
      for(const row of page.items)if(creationHome(owner,row)===project)items.set(row.key,row);
      cursor=page.cursor;
      if(!cursor)break;
      if(seen.has(cursor))throw Error('Unable to finish reading My Creations. Refresh to try again.');
      seen.add(cursor);
    }
  }
  return [...items.values()];
}
export function readyMeshes(rows:Study[],project:string):Creation[]{
  return rows.filter(row=>row.type==='mesh'&&row.status==='ready').map(row=>({
    key:row.id,kind:'mesh',project,
    title:((row.title||'Copper model').split('\n')[0].replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,80).replace(/[\uD800-\uDBFF]$/,'')||'Copper model')+' · '+row.id.slice(0,8),
    mesh:{id:row.id,created:row.created,summary:row.prompt?.split('\n')[0].slice(0,88),weathered:row.weathered}
  }));
}
export function gamePrompt(prompt:string,context:string,limit:number){
  const label='\nGame context · ';
  const remaining=limit-prompt.length-label.length;
  if(remaining<1)return prompt;
  return prompt+label+context.slice(0,remaining).replace(/[\uD800-\uDBFF]$/,'');
}
