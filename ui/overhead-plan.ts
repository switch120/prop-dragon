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
  // Keep the painted detail in the district SVG so the exported game
  // uses the same brushwork, with no extra meshes for small details.
  function at(x:number,z:number,angle:number,size:number,draw:()=>void){
    items.push(`<g transform="translate(${f(x)} ${f(z)}) rotate(${f(angle)}) scale(${f(size)})">`);
    draw();items.push('</g>');
  }
  function wash(start:string,end:string){
    items.push(`<defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="${start}"/><stop offset="1" stop-color="${end}"/></linearGradient></defs>`);
    return 'url(#wash)';
  }
  const clear=(x:number,z:number)=>Math.hypot(x,z)>5&&pads.every(p=>dist(p,[x,z])>3.9);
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
      if(i!==13)line(x,z,x+side*1.42,-21+Math.sin((i+1)*.52)*.92,'#552934',.085);
    }
    for(const side of [-1,1]){
      const bank=4+side*1.54;
      for(let i=0;i<34;i++){
        const z=-27+i*1.58;
        line(bank,z,bank,z+1.21,'#163646',.17,.42);
        if(Math.abs(z)>4&&(i+side)%4===1)at(bank-side*.22,z,side*26,.43+rand()*.42,()=>{
          path('M0 1Q-1 .2-.69-.9L0 .15Q.05-1 .56-1.29L.22 .1L1-.42Q.95 .4 0 1','#5C6930');
          path('M0 .67L-.06-.22L.66 .22Z','#FDB538');
        });
      }
    }
    const current=wash('#A7EFE0','#38A4B3');
    for(let k=0;k<11;k++){
      const z=k*5-25;
      if(!z)continue;
      at(4+.43*Math.sin(k*4),z,k*21,.8,()=>{
        path('M-1.1 .06Q-.1-.57 1.23 .15Q.34 .06-.56 .34Z',current,'none',0,.63);
        path('M-.41-.7L-.36-.31L-.89-.61L-.74-.21L-.97-.23L-.41 .22L-.05-.43L-.3-.32Z','#FB7736','#B5362D',.053);
      });
    }
    for(let i=0;i<25;i++){
      const x=rand()*48-24,z=rand()*39-20;
      if(Math.abs(x-4)>4&&clear(x,z))at(x,z,rand()*360,.50+rand()*.36,()=>{
        path('M0 1L-.12 .34L-.97 .19L-.74-.07L-.8-.43L-.26-.27L0-1.04L.26-.27L.8-.43L.74-.07L.97 .19L.12 .34Z',i%2?'#DB6933':'#BB4230');
        line(0,.52,0,-.46,'#FFD478',.085,.78);
      });
    }
    for(let i=0;i<185;i++){
      const x=rand()*54-27,z=rand()*48-24;
      if(Math.abs(x-4)>3)tuft(x,z,.25+rand()*.46,i%2?'#dd723e':'#ffcc41');
    }
  }else if(game==='spirit'||game==='lotus'){
    const night=game==='spirit';
    // Fade where the transparent district tile meets the larger terrain.
    const shade=night?'#180f3c':'#051b41';
    items.push(`<defs><linearGradient id="dusk"><stop stop-color="${shade}" stop-opacity="0"/><stop offset=".15" stop-color="${shade}"/><stop offset=".85" stop-color="${shade}"/><stop offset="1" stop-color="${shade}" stop-opacity="0"/></linearGradient></defs>`);
    beam(-32,-32,64,64,'url(#dusk)',night?.53:.3);
    const tint=night?null:wash('#429FB2','#21275E');
    if(tint)for(let i=0;i<6;i++){
      const z=f(i*10-27+Math.sin(i*5)*1.5);
      path(`M-32 ${z}q12 -5 24 .5t22 1t18 1v3q-16 5 -29 0t-18 0t-17 -.7Z`,tint,'none',0,.094);
    }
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
        if(!clear(x,z)||stops.some(p=>dist(p,[x,z])<3.6))continue;
        at(x,z,rand()*360,.31+s*.59,()=>{
          path('M0 0L-.35 .95C-1.62 .59-1.17-1.03 0-1C1.08-1 1.51 .56 .3 .95Z','#16776b','#71d6a5',.065,.86);
          path('M-.86-.14Q-.64-.95 .05-.83L-.44-.59Z','#8FCDA4');
          if(i%4===0)path('M0 .43Q-1 .14-.81-.49L-.29-.25L0-.97L.31-.25L.75-.46Q.74 .29 0 .43','#FF8B9B','#FFD8B0',.12);
        });
      }
    }
    if(!night)for(const side of [-1,1])for(let j=0;j<9;j++){
      const x=side*(21.4+rand()*6.3),z=j*6-24+rand()*2;
      if(!clear(x,z))continue;
      at(x,z,side*24+j*18,.42+rand()*.36,()=>{
        if(j%3===0)path('M-1 -1.2q.57-.59 1.71-.21t1.38.28q-.56.48-1.43.09Z','#AADDDA','none',0,.35);
        path('M-1.94-.67L-.99-.21C-.68-1.17 1.9-.73 1.92 .13C1.48 .91-.31 .7-1.03 .21L-1.87 .66L-1.63-.03Z','#60B2AB','none',0,.38);
        path('M-.37-.4Q.4-.77 1.12-.21L.24-.16Z','#9CE1CB','none',0,.48);
      });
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
    for(const s of [-1,1])for(let j=0;j<3;j++){
      const z=-18+18*j;
      at(s*25,z,90+s*8,1,()=>{
        for(let n=0;n<4;n++){
          const y=f(n*.48);
          path(`M-7 ${y}h4l1.4 1.4h3.2l2.5 -2.5h2`,'none','#F09147',.084,.57);
          circle(6.1,y-1.1,.154,'#E9B45A');
        }
      });
    }
    for(const [x,z] of [origin,...pads]){
      circle(x,z,3.12,'#452737',.95,'#f5ab4a',.18);
      circle(x,z,2.59,'#182835',1,'#c98450',.12);
      for(let i=0;i<8;i++)at(x,z,i*45,1,()=>{
        beam(-.42,2.7,.84,.26,i%2?'#C77A3D':'#F1B35B');
        circle(0,2.84,.114,'#2D2438');
        line(-.07,2.84,.07,2.84,'#FFE1AF',.06);
      });
      circle(x,z,1.84,'#0B1423',1,'#40526A',.15);
    }
  }else{
    beam(-32,-32,64,64,wash('#184864','#102A4A'),.92);
    for(let i=-24;i<=24;i+=4){
      line(i,-26,i,26,'#88d2f9',.03,.47);line(-28,i,28,i,'#88d2f9',.03,.47);
    }
    for(let i=0;i<190;i++){
      const x=rand()*58-29,z=rand()*52-26;
      if(Math.hypot(x,z)>23&&clear(x,z)){
        at(x,z,rand()*90,.36+rand()*.96,()=>{
          path('M-1.7 .51L-1.94-.31L.46-1.13L1.74-.35L1.38 1.14L-.9 1.51Z','#407AA6');
          path('M-1.94-.31L-1.31-1.08L.46-1.13L1.74-.35L1.28 .57L-.82 1.07Z',i%3?'#78ACC6':'#A6CFE4','#AECFDC',.076);
          path('M-.85-.84L.47-.95L1.46-.34L.39-.57Z','#C6E9F2');
        });
      }else line(x,z,x+.38+rand(),z,'#c2ecff',.065,.53);
    }
    // Keep each beacon centred in its ring. Taper the wet timbers
    // towards the rim and anchor a short boarding platform on the near side.
    for(const [x,z] of pads)at(x,z,0,1,()=>{
      circle(0,.18,2.28,'#111F36');
      circle(0,0,2.24,'#472D35',1,'#F3D395',.14);
      for(let i=-4;i<=4;i++){
        const u=i*.456;
        const reach=Math.sqrt(2.14**2-u*u);
        beam(u-.2,-reach,.403,2*reach,i%2?'#B36440':'#CB8250');
      }
      circle(0,0,1.42,'#552E31',.7,'#E9A964',.106);
      beam(-1.48,1.36,2.96,1.03,'#361E2D');
      for(let k=0;k<5;k++)beam(-1.38+k*.57,1.42,.514,.92,k%2?'#D58D52':'#FFD68E');
      for(const side of [-1,1])circle(side*1.31,1.94,.19,'#FFE7B1',1,'#632F29',.106);
    });
  }
  if(r.theme!==originalThemes[game])beam(-32,-32,64,64,palettes[r.theme][2],.24);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1536" height="1536" viewBox="-32 -32 64 64">${items.join('')}</svg>`;
}
