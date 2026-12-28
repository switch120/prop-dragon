// Shared by the native scanner and Web Studio. Only canonical names and the
// allowlisted source labels below may leave the file readers.
export const destinations=['Web','Steam','Desktop','Windows','macOS','Linux','iPad','iPhone','iOS','Android','Apple TV','Console'] as const;
export type Destination=typeof destinations[number];
export type ReleaseHint={source:string;targets:Destination[]};
export const releaseFile=/^(?:export_presets\.cfg|agents?\.md|readme(?:\.md|\.txt)?)$/i;
export const releaseFileLimit=256*1024;

const aliases=new Map<string,Destination>([
  ['html5','Web'],['browser','Web'],['pc','Desktop'],['windows desktop','Windows'],
  ['mac','macOS'],['osx','macOS'],['linux/x11','Linux'],['ipados','iPad'],['tvos','Apple TV'],['appletv','Apple TV']
]);
for(const target of destinations)aliases.set(target.toLowerCase(),target);
const canonical=(s:string)=>aliases.get(s.trim().toLowerCase());

// Resolve the Godot name before treating slashes as destination separators.
// Unrecognized custom fields still retain the original spelling.
const normalizeLinux=(text:string)=>text.replace(/\blinux\s*\/\s*x11\b/gi,'Linux');

// Preserve custom destinations, including old free-text platform fields.
export function parsePlatforms(value:string){
  const targets=new Set<Destination>(),other:string[]=[];
  for(const part of value.split(/,\s*/)){
    const parts=normalizeLinux(part).split(/\s+(?:and|&)\s+|\s*\/\s*/i).map(canonical);
    if(parts.every(t=>t!==undefined))parts.forEach(t=>targets.add(t));
    else if(part.trim())other.push(part.trim());
  }
  const tbd=/^tbd$/i.test(value.trim());
  return {targets:[...targets],other:tbd?'':other.join(', '),tbd};
}

function declaredTargets(text:string){
  const found=new Set<Destination>();
  for(const line of text.split(/[\r\n]+/)){
    if(line.length>500)continue;
    const plain=line.replace(/[*_`#]/g,' ').replace(/\s+/g,' ').trim();
    if(/\b(?:not|never|no|without|except|unsupported|avoid|exclude[ds]?|cancelled|dropped|don't|won't)\b/i.test(plain))continue;
    const declaration=/\b(?:(?:platforms?|destinations?|targets?)\s*(?:[:=]| (?:is|are) )|(?:targeting|targets|(?:releas(?:e[sd]?|ing)|ship(?:s|ping|ped)?|launch(?:es|ing|ed)?) (?:on|for|to)|(?:game|built|designed) for) )\s*(?:the )?(.+)/i.exec(plain);
    if(!declaration)continue;
    const list=declaration[1].split(/[.;!?]/)[0];
    for(const token of normalizeLinux(list).split(/\s*(?:,|&|\+|\/|\band\b|\bor\b)\s*/i)){
      const target=canonical(token.replace(/\s+(?:only|first|release|build)$/i,''));
      if(target)found.add(target);
    }
  }
  return [...found];
}

function presetTargets(text:string){
  const found=new Set<Destination>();
  for(const section of text.split(/^[ \t]*\[/m)){
    if(!/^preset\.\d+\]/.test(section))continue;
    const platform=canonical(/^[ \t]*platform\s*=\s*"([^"\r\n]+)"/m.exec(section)?.[1]??'');
    if(!platform)continue;
    const name=/^[ \t]*name\s*=\s*"([^"\r\n]+)"/m.exec(section)?.[1]??'';
    const devices=platform==='iOS'?name.match(/\b(?:iPad(?:OS)?|iPhone)\b/gi):null;
    if(devices)for(const device of devices)found.add(canonical(device)!);
    else found.add(platform);
    if(/\bSteam\b/i.test(name)&&['Windows','macOS','Linux','Desktop'].includes(platform))found.add('Steam');
  }
  return [...found];
}

export function releaseHint(source:string,text:string):ReleaseHint[]{
  if((source!=='project.godot'&&!releaseFile.test(source))||text.includes('\0'))return [];
  const targets=source.toLowerCase()==='export_presets.cfg'?presetTargets(text):declaredTargets(text);
  return targets.length?[{source,targets}]:[];
}

export function suggestedTargets(hints:ReleaseHint[]=[]){
  const found=new Set(hints.flatMap(h=>h.targets));
  return destinations.filter(t=>found.has(t));
}

export function releaseContext(value:string,hints?:ReleaseHint[]){
  const saved=value.trim(),suggested=suggestedTargets(hints);
  const {targets,other,tbd}=parsePlatforms(saved);
  const names=saved?targets:suggested;
  const label=!saved&&names.length?'Possible release targets (unconfirmed)':'Release targets';
  const summary=label+' · '+(tbd?'TBD':[...names,other].filter(Boolean).join(', ')||'TBD');
  // Automatic organization receives recognized choices only, never free text.
  const organization=names.length?label+' · '+names.join(', '):'';
  return {summary,organization};
}

export function releaseWarnings(targets:Destination[]){
  const has=(...options:Destination[])=>options.some(t=>targets.includes(t));
  const tips=[];
  if(has('iPad','iPhone','iOS','Android')){
    if(has('Apple TV','Console'))tips.push('Touch-only controls can strand TV or console players. Make every menu and action work with a controller too.');
    else if(has('Steam','Desktop','Windows','macOS','Linux'))tips.push('Plan touch controls alongside desktop input. Check menus without a mouse or keyboard.');
  }
  if(has('Web')&&has('Steam'))tips.push('Keep Steam services optional so the browser build can start and save without Steam.');
  else if(has('Web')&&targets.length>1)tips.push('Test the browser build early. Check download size and provide fallbacks for native features.');
  return tips;
}
