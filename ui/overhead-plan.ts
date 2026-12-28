import {layout,palettes,originalThemes,type Recipe} from './foundation';

export const dist=(a:number[],b:number[])=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const origin=[0,0];
const money=(a:number[],b:number[])=>Math.round(100*dist(a,b));

// A path visits every stop once. Cache the cheapest suffix for each subset
// rather than replaying 8! orders whenever the recipe changes.
function ferry(pads:number[][]){
  const costs=[...pads,origin].map(a=>pads.map(b=>money(a,b)));
  const cache=new Map<number,{route:number[];fuel:number}>();
  function solve(from:number,mask:number):{route:number[];fuel:number}{
    if(!mask)return {route:[],fuel:0};
    const key=mask*10+from;
    const stored=cache.get(key);
    if(stored)return stored;
    let fuel=Infinity,route:number[]=[];
    for(let i=0;i<pads.length;i++){
      if(!(mask&1<<i))continue;
      const suffix=solve(i,mask^(1<<i));
      const total=costs[from][i]+suffix.fuel;
      if(total<fuel){fuel=total;route=[i,...suffix.route];}
    }
    const result={route,fuel};cache.set(key,result);
    return result;
  }
  const {route,fuel}=solve(pads.length,(1<<pads.length)-1);
  return {route,costs,budget:Math.floor(fuel*105/100)};
}

export function overheadPlan(r:Recipe){
  // The bonus takes place in the same district as the opening round.
  const {pads}=layout({...r,v:2,scenario:r.scenario==='outpost'?undefined:r.scenario});
  if(r.scenario==='post'){
    // Exactly one address on each side per satchel. Keep a clear three
    // metre canal, even on remix seeds where a house was on the bank.
    const east=pads.slice().sort((a,b)=>b[0]-a[0]).slice(0,pads.length>>1);
    for(const point of pads)point[0]=east.includes(point)?Math.max(8,point[0]):Math.min(0,point[0]);
  }
  // Side jetties and shelters sit off the return line, away from the shrine
  // and from other objectives. Resolve equidistant choices in pad order.
  const stops=pads.map(([x,z])=>{
    const d=Math.hypot(x,z);
    const choices=[1,-1].map(k=>[x*.54-k*z*2.6/d,z*.54+k*x*2.6/d].map(v=>Math.round(v*100)/100));
    const gap=(p:number[])=>Math.min(...pads.map(a=>dist(p,a)),dist(p,origin));
    return gap(choices[0])>=gap(choices[1])?choices[0]:choices[1];
  });
  const ship=r.scenario==='harbor'?ferry(pads):{route:[],costs:[],budget:0};
  return {scenario:r.scenario!,seed:r.seed,speed:r.speed,theme:r.theme,pads,stops,...ship};
}
export type Region=ReturnType<typeof overheadPlan>;

export function overheadBackdrop(r:Recipe):string{
  const area=overheadPlan(r);
  const {scenario:game,pads,stops}=area;
  let seed=r.seed;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const items:string[]=[];
  const f=(n:number)=>Math.round(n*100)/100;
  const circle=(x:number,z:number,radius:number,fill:string,opacity=1,stroke='none',w=.1)=>
    items.push(`<circle cx="${f(x)}" cy="${f(z)}" r="${f(radius)}" fill="${fill}" opacity="${opacity}" stroke="${stroke}" stroke-width="${w}"/>`);
  const path=(d:string,fill:string,stroke='none',w=.1,opacity=1)=>
    items.push(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" opacity="${opacity}"/>`);
  function line(x:number,z:number,X:number,Z:number,color:string,w=.1,alpha=1){
    path(`M${f(x)} ${f(z)} L${f(X)} ${f(Z)}`,'none',color,w,alpha);
  }
  function beam(x:number,z:number,width:number,depth:number,color:string,opacity=1){
    path(`M${f(x)} ${f(z)} h${f(width)} v${f(depth)} h${-f(width)}Z`,color,'none',.1,opacity);
  }
  function tuft(x:number,z:number,s:number,color:string){
    items.push(`<path transform="translate(${f(x)} ${f(z)}) rotate(${f(rand()*360)}) scale(${f(s)})" d="M0 -1 Q1 0 0 1 Q-1 0 0 -1" fill="${color}"/>`);
  }
  function pennant(x:number,z:number,s:number){
    line(x-.5*s,z,x+.5*s,z,'#552934',.1);
    path(`M${f(x-.42*s)} ${f(z)} h${f(.84*s)} l${f(-.42*s)} ${f(.82*s)} Z`,rand()<.5?'#c9363c':'#ffe6a0');
  }
  if(game==='post'){
    for(const [x,z] of pads){
      // Golden traces from each sorting office to its own bank.
      const road=`M${x>4?'6':'0'} 0 Q${f(x)} ${f(z*.4)} ${x} ${z}`;
      path(road,'none','#854324',1.4,.4);
      path(road,'none','#ffe699',.88,.94);
      circle(x,z,2.45,'#bf5831',.54,'#ffe6a0',.26);
    }
    beam(2.1,-32,3.8,64,'#88412b');beam(2.5,-32,3,64,'#147380');beam(2.78,-32,2.44,64,'#269ea2');
    for(let i=0;i<88;i++)beam(2.66+rand()*2.1,rand()*62-31,.15+rand()*.56,.04+rand()*.075,'#abfbf4',.67);
    for(let i=-31;i<32;i++)for(const x of [2.04,5.54])beam(x,i+.04,.42,.92,i%2?'#f0ae68':'#ffda90');
    for(const side of [-1,1])for(let i=0;i<14;i++){
      const x=4+side*(2.8+i*1.42),z=-21+Math.sin(i*.52)*.92;
      pennant(x,z,1.58);
    }
    for(let i=0;i<185;i++){
      const x=rand()*54-27,z=rand()*48-24;
      if(Math.abs(x-4)>3)tuft(x,z,.25+rand()*.46,i%2?'#dd723e':'#ffcc41');
    }
  }else if(game==='spirit'||game==='lotus'){
    const night=game==='spirit';
    beam(-32,-32,64,64,night?'#180f3c':'#051b41',night?.53:.3);
    for(let i=0;i<6;i++)circle(0,0,2.7+i*.68,night?'#9f53f8':'#3fdfcc',.09);
    for(const [i,[x,z]] of pads.entries()){
      const [a,b]=stops[i];
      const d=`M0 0 Q${a} ${b} ${x} ${z}`;
      path(d,'none',night?'#ae91fa':'#70dec8',2.3,.09);
      for(let j=0;j<24;j++){
        const t=j/24,k=2*t*(1-t);
        circle(x*t*t+a*k,z*t*t+b*k,j%4===0?.14:.07,night?'#ffc46b':'#c9ffe7',.73);
      }
      if(!night)circle(a,b,1.96,'none',.38,'#9affc5');
      for(let j=0;j<6;j++)circle(x,z,2+j*.23,night?'#c564ff':'#6cffe9',.1);
    }
    for(let i=0;i<98;i++){
      const x=rand()*55-27.5,z=rand()*50-25,s=rand();
      if(night){
        circle(x,z,.12+s*.4,'#ffc577',.17);
        circle(x,z,.06+s*.11,'#ffe594');
      }else{
        circle(x,z,.18+s*.67,'#1a8473',.8,'#67d7a6',.055);
        if(i%3===0)for(let j=0;j<5;j++)tuft(x+Math.cos(j*1.26)*.26,z+Math.sin(j*1.26)*.26,.35,j%2?'#ff7895':'#ffc7a8');
      }
    }
    for(let j=0;j<28;j++){
      const a=j*Math.PI/14;
      line(3.32*Math.sin(a),3.32*Math.cos(a),3.78*Math.sin(a),3.78*Math.cos(a),night?'#ffd797':'#ffe6a8',j%7?.09:.22);
    }
  }else if(game==='outpost'){
    beam(-32,-32,64,64,'#160f37',.47);
    for(let i=-28;i<=28;i+=2){
      line(i,-28,i,28,'#e5bc79',.03,.36);line(-28,i,28,i,'#e5bc79',.03,.36);
    }
    for(let i=0;i<130;i++){
      const x=Math.floor(rand()*26)*2-26,z=Math.floor(rand()*24)*2-24;
      circle(x,z,.08,'#f9bf68',.88);
    }
    for(const [x,z] of [origin,...pads]){
      circle(x,z,3.12,'#452737',.95,'#f5ab4a',.18);
      circle(x,z,2.59,'#182835',1,'#c98450',.12);
      for(let i=0;i<8;i++)circle(x+2.84*Math.cos(i*.7854),z+2.84*Math.sin(i*.7854),.115,'#ffdf92');
    }
  }else{
    beam(-32,-32,64,64,'#112c51',.85);
    for(let i=-24;i<=24;i+=4){
      line(i,-26,i,26,'#88d2f9',.03,.47);line(-28,i,28,i,'#88d2f9',.03,.47);
    }
    for(let i=0;i<190;i++){
      const x=rand()*58-29,z=rand()*52-26;
      if(Math.hypot(x,z)>23){
        const s=.45+rand()*1.75;
        path(`M${f(x)} ${f(z)} l${f(s)} -.4 l${f(s)} .6 l-.67 ${f(s)} l-1.3 -.1 Z`,i%3?'#b6e7ef':'#e9faff','#6dc6ed',.11,.93);
      }else line(x,z,x+.38+rand(),z,'#c2ecff',.065,.53);
    }
    for(const [x,z] of pads){
      circle(x,z,2.5,'#1b4157',1,'#faffd8',.16);
      circle(x,z,2.1,'#fa8553',.47);
      for(let j=0;j<5;j++)beam(x-1.61+j*.68,z+1.28,.59,1.26,'#be754e');
    }
  }
  if(r.theme!==originalThemes[game])beam(-32,-32,64,64,palettes[r.theme][2],.24);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1536" viewBox="-32 -32 64 64">${items.join('')}</svg>`;
}
