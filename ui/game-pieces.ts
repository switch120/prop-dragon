import {catalog,illustrated,type Role,type Recipe} from './foundation';

export type Source={name:string;origin:string;model:boolean;remote?:boolean;load:()=>Promise<File>;preview?:string;hash?:string};
export type Piece={name:string;hash:string;file:File;preview:string};
export type Binding=Partial<Record<Role,Piece>>;
export type Fit={piece:Piece;bytes:Uint8Array;path:string;size?:number};
export type Fits=Partial<Record<Role,Fit>>;
export function label(r:Recipe,i:number){
  if(i===2&&r.mode==='adventure'&&!r.scenario)return 'Collectible';
  if(r.mode==='depth')return ['Hero','Enemy',r.scenario==='vault'?'Spire':'Boss'][i];
  if(illustrated(r.mode))return catalog(r)[i].model;
  return [r.mode==='shooter'?'First person':'Player',r.mode==='platform'?'Platform':'Landmark','Goal'][i];
}
export function compatible(r:Recipe,i:number,model:boolean){
  return !(i===0&&r.mode==='shooter')&&(!model||(!illustrated(r.mode)&&r.mode!=='platform'));
}
export function assign(r:Recipe,role:Role,hash?:string){
  const {swaps,...base}=r, next={...swaps};
  if(hash)next[role]=hash;else delete next[role];
  return Object.keys(next).length?{...base,swaps:next}:base;
}
const words=(s:string)=>s.toLowerCase().replace(/\.(png|jpe?g|webp|glb)\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Resolve the artist's request against visible names only. Do not silently
// choose between duplicate names or treat an unknown instruction as a swap.
export function matchPiece(r:Recipe,request:string,items:Source[]){
  const normalized=words(request);
  if(/\b(no|not|never|without|don t|dont|avoid|except)\b/.test(normalized))return;
  const command=/^(?:please )?(?:can you |could you )?(?:use|add|put|swap(?: in)?|place|make|replace|change|set|play as|import|fit) (.+)$/.exec(normalized);
  if(!command)return;
  const slots=catalog(r),alternates=catalog({...r,fits:r.fits^7});
  const aliases=slots.map((s,i)=>[words(s.model),words(alternates[i].model),words(label(r,i)),s.role,
    ...(!i?['player','hero','character','main character','avatar']:i===1?['scenery','prop']:['goal','target','collectible','pickup'])]);
  const target=aliases.flat().sort((a,b)=>b.length-a.length).join('|');
  let body=command[1].replace(/ (?:in|into|to|for) (?:my |the |this |a )?game$/,'');
  const whole=body;
  body=body.replace(/ (?:and|then|also|but) .+$/,'');
  const before=new RegExp('^(?:the |my )?('+target+') (?:to|with|for|into) (.+)$').exec(body);
  const after=new RegExp('^(.+?) (?:as|for|instead of|in place of|to replace) (?:the |my |a |an )?(?:glowing )?('+target+')$').exec(body);
  const who=before?.[1]||after?.[2];
  body=before?.[2]||after?.[1]||body;
  const personal=/\b(my|library|image|drawing|asset|art|picture|png|model|sprite|illustration|uploaded|imported|created)\b/.test(body);
  const term=body.replace(/ i (?:just )?(?:made|created|imported|uploaded)$/,'').replace(/^(?:the |my |a |an |new |newly |latest |last |just |imported |uploaded |created )+/,'')
    .replace(/^(?:picture|drawing|image) of (?:a |my )?/,'').replace(/ (?:from )?(?:my |the )?library$/,'')
    .replace(/(?:^| )(?:asset|picture|image|sprite|drawing|art|illustration|model|character)$/,'').trim();
  if(!personal&&aliases.flat().includes(term))return;
  const exact=items.filter(s=>words(s.name)===term);
  const matches=exact.length?exact:items.filter(s=>!term?(/\b(image|drawing|picture|png|sprite|illustration)\b/.test(body)?!s.model:/\bmodel\b/.test(body)?s.model:true):(' '+words(s.name)+' ').includes(' '+term+' '));
  const related=items.filter(s=>term&&(' '+term+' ').includes(' '+words(s.name)+' '));
  if(!personal&&!matches.length&&!related.length&&!who)return;
  if(!who&&!exact.length&&/\b(glow|glowing|halo|animate|fly|flap)\b/.test(normalized))return;
  const index=who?aliases.findIndex(a=>a.includes(who)):-1;
  if(!term&&!personal)return;
  const choice=matches.length===1?matches[0]:!matches.length&&related.length===1?related[0]:undefined;
  const partial=whole.replace(/ (?:and|then|also|but) .+$/,'')!==whole||!matches.length||/\b(glow|glowing|animate|animated|fly|flying|then|and|also)\b/.test(normalized.replace(words(choice?.name??''),''));
  return {index,choice,partial,term};
}
