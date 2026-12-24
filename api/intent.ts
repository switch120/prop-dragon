// Shared by the composer and server. Only a direct, single-model instruction
// can dispatch work. Never interpret provider output, stored text or paths.
const words=(s:string)=>s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function namedModels<T extends {name:string}>(question:string,models:T[]){
  const text=' '+words(question)+' ';
  return models.filter(a=>words(a.name).length>1&&text.includes(' '+words(a.name)+' '))
    .sort((a,b)=>b.name.length-a.name.length).slice(0,8);
}
export function optimizeTarget<T extends {id:string;name:string}>(question:string,models:T[],target?:string){
  if(/[\n;:"“”]/.test(question)||/\b(no|not|don['’]?t|never|without|unless|if|before|after|later|instead|except|only|explain|avoid|stop|cancel|skip|wait|hold)\b/i.test(question))return;
  const text=words(question);
  const prefix=/^(?:hey )?(?:copper )?(?:(?:can|could|will|would) you |i d like (?:you )?to |let s )?(?:please )?(?:optimi[sz]e|run (?:an )?optimi[sz]ation (?:on|for)) (?:the (?:model )?)?/;
  if(!prefix.test(text))return;
  const request=text.replace(prefix,'');
  const named=namedModels(question,models);
  const model=target?models.find(a=>a.id===target):named.length===1?named[0]:undefined;
  if(!model||named.some(n=>n.id!==model.id&&(!target||words(n.name)!==words(model.name))))return;
  const name=named.length?words(model.name):'this model';
  if(!name||!(' '+request+' ').startsWith(' '+name+' '))return;
  let rest=request.slice(name.length).trim().replace(/^model(?: |$)/,'').replace(/(?:^| )(?:please|now|for me)$/,'');
  // Keep extra instructions narrow. A custom brief can always be launched
  // through the explicit optimization button.
  const connector=/^(?:(?:and then|and|then) )?/;
  const benchmark=/^(?:benchmark|test|measure)(?: (?:it|them|the results|the candidates|the gains|the performance gains|performance))?(?: in godot)?(?: |$)/;
  const recommend=/^(?:recommend|suggest) (?:the |a )?(?:best )?lod(?:s| setup| settings| strategy| levels| configuration)?(?: for godot)?$/;
  if(rest&&!/^for (?:godot|performance|frame time|fps)$/.test(rest)){
    rest=rest.replace(connector,'').replace(benchmark,'').replace(connector,'');
    if(rest&&!recommend.test(rest))return;
  }
  return model;
}
