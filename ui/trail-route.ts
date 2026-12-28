import {trailSites,type Recipe} from './foundation';
export {trailSites} from './foundation';

export function elevation(x:number){
  const t=Math.max(0,Math.min(1,(-x-17)/16));
  return t*t*(3-2*t)*6;
}
// A narrow waist between two vaulted rooms. Solid outer ridges are also
// camera blockers. A perimeter path reaches all three repairs without caves.
export function wall(z:number){return 4.25+2.6*Math.sin(Math.PI*z/15)**2;}
export function blocked(x:number,z:number){
  return Math.abs(z)<15&&Math.abs(x)<16&&Math.abs(x)>wall(z);
}
export function cameraReach(x:number,z:number,yaw:number){
  for(let d=.3;d<5;d+=.15)if(blocked(x+d*Math.sin(yaw),z+d*Math.cos(yaw)))return Math.max(.25,d-.35);
  return 5;
}
export function trailState(r:Recipe){
  const sites=trailSites(r);
  return {sites,speed:r.speed,seed:r.seed,theme:r.theme,fits:r.fits,pixel:!!r.pixel,seconds:r.seconds};
}

const trailPrefix='pd-trail-v3:';
const profileKey=(owner:string,project?:string)=>project===undefined?'shelf:'+JSON.stringify(owner):JSON.stringify([owner,project]);
export function purgeTrailCheckpoints(owner:string,projects:string[]){
  const profiles=new Set(projects.map(project=>profileKey(owner,project)));
  for(const key of Object.keys(localStorage)){
    if(!key.startsWith(trailPrefix))continue;
    let parts;
    try{parts=JSON.parse(key.slice(trailPrefix.length));}catch{continue;}
    if(Array.isArray(parts)&&profiles.has(parts[0]))localStorage.removeItem(key);
  }
}

// Keep draft progress in the open preview. Only a saved recipe or the
// Community example may write a persistent checkpoint.
export class TrailProgress {
  private readonly profile:string;
  private saved?:string;
  private drafts=new Map<string,string>();
  constructor(owner:string,project?:string,recipe?:Recipe){
    this.profile=profileKey(owner,project);
    if(recipe)this.commit(recipe);
  }
  private key(r:Recipe){return trailPrefix+JSON.stringify([this.profile,trailState(r)]);}
  restore(run:TrailRun){
    const key=this.key(run.recipe);
    try{run.restore(JSON.parse(this.drafts.get(key)??localStorage.getItem(key)??'null'));}catch{/* Ephemeral preview. */}
  }
  checkpoint(run:TrailRun){
    const key=this.key(run.recipe);
    this.drafts.set(key,JSON.stringify(run.checkpoint()));
    if(key===this.saved)this.flush(key);
  }
  commit(recipe:Recipe){
    this.saved=recipe.scenario==='trail'?this.key(recipe):undefined;
    if(this.saved)this.flush(this.saved);
  }
  private flush(key:string){
    const data=this.drafts.get(key);
    if(data===undefined)return;
    try{localStorage.setItem(key,data);this.drafts.delete(key);}catch{/* Play continues in memory. */}
  }
}

export class TrailRun {
  readonly sites;
  x=0;z=36;y=0;dy=0;yaw=0;elapsed=0;flags=0;crossed=false;
  constructor(readonly recipe:Recipe){this.sites=trailSites(recipe);}
  get jobs(){return (this.flags&1)+((this.flags>>1)&1)+((this.flags>>2)&1);}
  get count(){return this.sites.filter((_,i)=>this.flags&(1<<i)).length;}
  get tide(){return this.elapsed%8;}
  get atDock(){return Math.hypot(this.x,this.z-36)<3;}
  distance(i:number){const s=this.sites[i];return Math.hypot(this.x-s.x,this.z-s.z);}
  get nearby(){return this.sites.findIndex((_,i)=>!(this.flags&1<<i)&&this.distance(i)<3);}
  reset(){this.flags=0;this.crossed=false;this.home();this.elapsed=0;}
  home(){this.x=this.y=this.dy=this.yaw=0;this.z=36;}
  // The save contains no project, account, player position or executable values.
  checkpoint(){return {flags:this.flags,crossed:this.crossed,tide:this.tide};}
  restore(data:ReturnType<TrailRun['checkpoint']>){
    if(!data||!Number.isInteger(data.flags)||data.flags<0||data.flags>=1<<this.sites.length||
      typeof data.crossed!=='boolean'||!Number.isFinite(data.tide)||data.tide<0||data.tide>=8)return;
    this.flags=data.flags;this.crossed=this.jobs>=2&&data.crossed;this.elapsed=data.tide;this.home();
  }
  move(dt:number,dx:number,dz:number,turn:number,jump:boolean){
    this.elapsed+=dt;this.yaw+=turn*dt*2;
    const a=this.yaw,d=this.recipe.speed*dt/Math.max(1,Math.hypot(dx,dz));
    const clamp=(n:number)=>Math.max(-52,Math.min(52,n));
    const x=clamp(this.x+d*(dx*Math.cos(a)+dz*Math.sin(a)));
    const z=clamp(this.z+d*(dz*Math.cos(a)-dx*Math.sin(a)));
    if(!blocked(x,this.z))this.x=x;
    if(!blocked(this.x,z))this.z=z;
    if(jump&&this.y<=0)this.dy=7;
    this.dy-=18*dt;this.y=Math.max(0,this.y+dt*this.dy);
    if(!this.y)this.dy=0;
  }
  interact(){
    const i=this.nearby;
    if(i>=0){
      if(i===1&&this.tide>=4)return false;
      this.flags|=1<<i;return true;
    }
    if(this.atDock&&this.jobs>=2&&!this.crossed){this.crossed=true;return true;}
    return false;
  }
  hint(){
    const i=this.nearby;
    if(i===1&&this.tide>=4)return 'Marsh · low tide in '+Math.ceil(8-this.tide)+'s';
    if(i>=0)return 'E · '+(['Light the ridge','Recover coupling','Turn the crank'][i]??'Collect relic');
    if(this.atDock&&this.jobs>=2)return this.crossed?(this.jobs===3?'Night ferry running':'Ferry running · Find the last repair'):'E · Launch ferry';
    if(this.crossed&&this.count===this.sites.length)return 'Night ferry running';
    const dock=this.jobs>=2&&!this.crossed;
    const inCave=Math.abs(this.z)<15&&Math.abs(this.x)<8;
    const open=this.sites.map((_,j)=>j).filter(j=>!(this.flags&1<<j)).sort((a,b)=>this.distance(a)-this.distance(b));
    if(!inCave)open.sort((a,b)=>Number(a>=3)-Number(b>=3));
    const s=dock?{name:'Dock',x:0,z:36}:this.sites[open[0]];
    if(!s)return 'Ferry running';
    const label=inCave?(this.z<0?'Echo vault':'Crystal grotto'):this.x < -26?'High ridge':this.x>29?'Marsh':'Lantern Trail';
    const heading=Math.atan2(s.x-this.x,this.z-s.z)+this.yaw;
    const dir=['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(heading*4/Math.PI)%8+8)%8];
    return label+' · '+s.name+' '+dir+' '+Math.ceil(Math.hypot(s.x-this.x,s.z-this.z))+' m';
  }
}
