import * as T from 'three';
import {buildSculpture,type Sculpture} from './sculpture';
import relay from './trail-relay.json';
import type {Recipe} from './foundation';
import {elevation,trailSites,wall} from './trail-route';

const tau=2*Math.PI;
type Point=[number,number,number];
type Tint=string|T.Color;
const stone=['#172440','#273958','#485572','#706384'];
const brass='#dc934f',bronze='#87483a',wood='#794641',indigo='#172034';

// Consolidate blocks of the landscape, preserving vertex paint and emissive
// groups in the editable GLB. The CPU preview and Godot use the same mesh.
class Brush {
  position:number[]=[];
  color:number[]=[];
  indices:number[]=[];
  point(x:number,y:number,z:number,c:Tint,f=1){
    const rgb=typeof c==='string'?new T.Color(c):c;
    this.color.push(rgb.r*f,rgb.g*f,rgb.b*f);
    return this.position.push(x,y,z)/3-1;
  }
  quad(a:number,b:number,c:number,d:number){this.indices.push(a,b,c,a,c,d);}
  // Swept polygon. Stacked bands let wood and rock share a silhouette
  // without sharing texture, tilt or dimensions.
  loft(x:number,y:number,z:number,n:number,bands:[number,number,number,string,number?,number?][],phase=0){
    let last:number[]=[];
    for(const [h,w,d,c,dx=0,dz=0] of bands){
      const row=Array.from({length:n},(_,i)=>{
        const a=phase+i*tau/n;
        return this.point(x+dx+Math.cos(a)*w,y+h,z+dz+Math.sin(a)*d,c,.83+.14*Math.cos(a+.58));
      });
      if(last.length)for(let i=0;i<n;i++){
        const j=(i+1)%n;this.quad(last[i],row[i],row[j],last[j]);
      }else for(let i=2;i<n;i++)this.indices.push(row[0],row[i-1],row[i]);
      last=row;
    }
    for(let i=2;i<n;i++)this.indices.push(last[0],last[i],last[i-1]);
  }
  block(x:number,y:number,z:number,w:number,h:number,d:number,c:string,angle=0){
    const ring=(level:number)=>[[-w,-d],[w,-d],[w,d],[-w,d]].map(([u,v])=>
      this.point(x+(u*Math.cos(angle)-v*Math.sin(angle))/2,level,z+(u*Math.sin(angle)+v*Math.cos(angle))/2,c,level>y?1:.56));
    const a=ring(y-h/2),b=ring(y+h/2);
    for(let i=0;i<4;i++){const j=(i+1)%4;this.quad(a[i],b[i],b[j],a[j]);}
    this.quad(b[3],b[2],b[1],b[0]);this.quad(a[0],a[1],a[2],a[3]);
  }
  finish(root:T.Group,name:string,unlit=false){
    if(!this.position.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.position,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3));
    g.setIndex(this.indices);g.computeVertexNormals();
    const options={side:T.DoubleSide,vertexColors:true};
    const material=unlit?new T.MeshBasicMaterial(options):new T.MeshStandardMaterial({...options,roughness:.87,flatShading:true});
    const mesh=new T.Mesh(g,material);mesh.name=name;mesh.receiveShadow=!unlit;root.add(mesh);
  }
}
function lantern(body:Brush,light:Brush,x:number,y:number,z:number,h:number){
  const s=h/3.5;
  body.loft(x,y,z,8,[[0,.32,.32,indigo],[.4*s,.24,.24,bronze],[.52*s,.12,.12,brass],[2.25*s,.1,.1,bronze],[2.45*s,.39*s,.39*s,brass]]);
  body.loft(x,y,z,8,[[3.04*s,.51*s,.51*s,bronze],[3.13*s,.48*s,.48*s,brass],[3.36*s,.13*s,.13*s,'#1a7779'],[h,.05,.05,brass]]);
  for(const dx of [-1,1])for(const dz of [-1,1])body.block(x+dx*.22*s,y+2.75*s,z+dz*.22*s,.052,.67*s,.052,bronze);
  light.loft(x,y,z,8,[[2.44*s,.23*s,.23*s,'#ff871e'],[2.74*s,.31*s,.31*s,'#fff7af'],[3.03*s,.24*s,.24*s,'#ffc35b']]);
}
export function moduleModel(ferry:boolean){
  const root=new T.Group(),body=new Brush(),light=new Brush();
  if(ferry){
    // The keel lies below the waterline at the origin. Point the bow down +X.
    body.loft(0,0,0,12,[[-.42,2.1,.82,indigo],[.2,3.2,1.25,'#17676e'],[.28,3.3,1.28,brass],[.42,3.27,1.28,wood],[.51,3.16,1.17,'#c48450']]);
    for(const i of [-1,1]){
      body.block(0,.7,i,4.1,.18,.14,bronze);
      for(let j=-2;j<=2;j++)body.block(j,.67,i,.12,.58,.12,wood);
    }
    body.block(-.45,1,0,2.4,1.2,1.7,'#29385a');
    for(let i=0;i<3;i++)for(const side of [-1,1])light.block(-1.18+i*.72,1.32,side*.855,.51,.51,.02,'#ffcf7b');
    body.loft(-.45,1.63,0,8,[[0,1.98,1.38,brass],[.09,1.97,1.38,'#138084'],[.46,1.25,.6,'#204761']]);
    body.loft(-1.1,2,0,8,[[0,.25,.25,bronze],[.65,.16,.16,indigo],[.76,.23,.23,brass]]);
    lantern(body,light,2.24,.46,0,1.6);
  }else{
    // A validated Copper loft, pinned as data. Normalize its two-unit design
    // to the 3.5 m relay socket used by both game runtimes.
    const detail=buildSculpture(relay as Sculpture);
    detail.scale.setScalar(1.75);
    const glass=detail.getObjectByName('Amber cut glass');
    if(glass instanceof T.Mesh){glass.material.emissive.set('#ffaf32');glass.material.emissiveIntensity=1.65;}
    root.add(detail);
  }
  body.finish(root,ferry?'Cedar ferry':'Copper relay');
  light.finish(root,'Amber glass',true);
  const socket=new T.Object3D();socket.name='LightSocket';socket.position.set(ferry?2.24:0,ferry?1.72:2.75,0);root.add(socket);
  return root;
}

// The classic Relic GLB is shared with other kits. A separate, cut-rose
// setting clips to its plinth in this scene alone. Both renderers use these
// same dimensions, measured in the objective's local coordinates.
export const roseSetting=[
  {bottom:.18,top:.58,h:.31,y:.21,ink:'#79194e'},
  {bottom:.58,top:.51,h:.09,y:.41,ink:'#da3268'},
  {bottom:.51,top:.29,h:.075,y:.4925,ink:'#ff9dae'}
];

const tint={forest:'#326659',snow:'#94adc1',desert:'#9b6545',dusk:'#38526a'};
function groundPaint(r:Recipe){
  const sites=trailSites(r);
  const paths=[[0,36,0,-29],[0,-29,sites[2].x,sites[2].z],[0,32,-28,16],[-28,16,-38,sites[0].z],
    [0,32,28,18],[28,18,40,sites[1].z],[-38,sites[0].z,-29,-31],[-29,-31,0,-29],[40,sites[1].z,34,-27],[34,-27,sites[2].x,-42]];
  const dist=(x:number,z:number)=>{
    let best=999;
    for(const [x1,z1,x2,z2] of paths){
      const u=x2-x1,v=z2-z1,t=Math.min(1,Math.max(0,((x-x1)*u+(z-z1)*v)/(u*u+v*v)));
      best=Math.min(best,Math.hypot(x-x1-t*u,z-z1-t*v));
    }
    return best;
  };
  function color(x:number,z:number){
    const d=dist(x,z);
    const noise=.75+.11*Math.sin(x*1.65+z)+.09*Math.cos(z*2.51-x*.71);
    const inside=Math.abs(x)<15.8&&Math.abs(z)<15;
    const water=z>=40||x>=30&&z> -9&&z<17;
    const light=water?'#195269':inside?'#152139':tint[r.theme];
    const trail=inside?'#69969a':water?'#917054':'#edab75';
    const c=new T.Color(light).lerp(new T.Color(trail),Math.min(1,Math.max(0,2.35-d+noise*.3)));
    if(inside)c.lerp(new T.Color('#3af9ed'),Math.max(0,1-Math.hypot(Math.abs(x)-4,Math.abs(z)-7)/3.2));
    return c.multiplyScalar(noise);
  }
  return {dist,color};
}
export function trailTexture(r:Recipe){
  const size=256,data=new Uint8Array(size*size*4),{color}=groundPaint(r);
  for(let i=0;i<size*size;i++){
    const c=color((i%size)/size*124-62,Math.floor(i/size)/size*124-62).convertLinearToSRGB();
    data.set([c.r*255,c.g*255,c.b*255,255],i*4);
  }
  return {size,data};
}

export function trailLandscape(r:Recipe){
  const scene=new T.Group(),land=new Brush(),cliffs=new Brush(),flora=new Brush(),trim=new Brush(),glow=new Brush();
  let seed=r.seed;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const {dist,color}=groundPaint(r);
  for(let z=-62;z<=62;z++)for(let x=-62;x<=62;x++){
    const i=land.point(x,elevation(x),z,color(x,z));
    if(x> -62&&z> -62)land.quad(i-126,i-1,i,i-125);
  }
  function basalt(x:number,y:number,z:number,w:number,h:number){
    const m=.7+.35*rand(),p=.25*w*(rand()-.5);
    cliffs.loft(x,y,z,7,[[-.3,w,w*m,stone[0]],[h*.39,w*.97,w*m,stone[1],p],[h*.83,w*.86,w*m*.9,stone[2],-p],[h,w*.43,w*m*.68,stone[3],-p]],rand()*tau);
  }
  // Two cathedrals of fluted rock with a narrow stone saddle. Both mouths
  // are open, with a walkable dry causeway at the centre and pools to either side.
  let prior:number[]=[];
  for(let j=0;j<=30;j++){
    const z=j-15,half=wall(z)+.72,h=7+(half-5)*1.55,mouth=Math.abs(z)===15;
    const row=Array.from({length:19},(_,i)=>{
      const a=i*Math.PI/18,arch=i===0||i===18;
      const x=half*Math.cos(a)*(1+.04*rand());
      const y=arch?-.17:2+h*Math.sin(a)+.4*rand();
      if(mouth&&y<5.6)return cliffs.point(x+Math.sign(x)*1.05,y,z*.966,stone[(i+j)%3],1.22);
      return cliffs.point(x,y,z,stone[(i+j)%3],1.22);
    });
    for(let i=0;prior.length&&i<18;i++)cliffs.quad(prior[i],prior[i+1],row[i+1],row[i]);
    prior=row;
    for(const s of [-1,1]){
      if(j%2===0){
        basalt(s*13,0,z,4.25,10+rand()*5);
        // Recess the rock behind the metal column instead of letting it
        // protrude past the wall where the camera traverses the opening.
        basalt(s*(mouth?8.54:half+1.65),0,mouth?Math.sign(z)*12.7:z,2.1,7+rand()*5);
      }
      if(j%4===0){
        const cx=s*(half-.63);
        for(let k=0;k<5;k++){
          const x=cx+rand()-.5,height=1+rand()*2.5;
          glow.loft(x,0,z+rand()*.83,5,[[0,.24,.28,'#114e69'],[height*.78,.16,.21,j<15?'#9069ff':'#30d8df',-.25*s],[height,.01,.01,'#dbfeff',-.44*s]]);
        }
      }
    }
    if(j%2===0)for(let i=0;i<8;i++){
      const x=(rand()-.5)*7;
      cliffs.loft(x,h+2,z,5,[[-1.1-rand()*1.6,.03,.02,'#444067'],[.3,.62,.61,stone[1]]]);
    }
  }
  for(const side of [-1,1]){
    const z=15*side;
    for(let k=0;k<15;k++){
      const a=(k+.5)*Math.PI/15;
      const x=6.15*Math.cos(a),y=1.2+7.7*Math.sin(a);
      // Inset the low shoulder stones as well, leaving the high vault intact.
      if(y<4.9)basalt(Math.sign(x)*Math.max(6.75,Math.abs(x)+.85),y-1,side*13.48,1.27,2.4+rand());
      else basalt(x,y-1,z,1.27,2.4+rand());
    }
    for(const s of [-1,1]){
      // Inset mineral shelves leave dark shallows and stepping stones
      // between the luminous water and the dry path.
      const poolX=4.85*s,poolZ=side*(7+rand()-.5),violet=side<0;
      glow.loft(poolX,.019,poolZ,19,[
        [0,2.8,3.72,'#10213c'],[.012,2.45,3.46,violet?'#251c51':'#113655'],
        [.023,1.95,2.68,violet?'#6147b0':'#14787f',s*.3,.28],
        [.03,1.32,1.67,violet?'#4d4a98':'#136067',s*.1,.6]
      ]);
      for(let i=0;i<13;i++){
        const dx=rand()*2.42-1.21,dz=rand()*4-2;
        glow.block(poolX+dx,.058,poolZ+dz,.1+rand()*.63,.012,.03,violet?'#b4a3f0':'#76dbe1');
      }
      for(let i=0;i<28;i++){
        const a=i*tau/28,px=poolX+2.52*Math.cos(a),pz=poolZ+3.59*Math.sin(a);
        const radius=.15+rand()*.39,h=.03+rand()*.22;
        cliffs.loft(px,0,pz,6,[[0,radius,radius*.76,stone[1]],[h,radius*.68,radius*.6,stone[i%2+2]]],a);
      }
      lantern(trim,glow,s*3.38,0,z+side*.8,3.5);
    }
  }
  for(let j=-14;j<=15;j++){
    trim.block(0,.03,j,3.8,.09,.91,j%3?'#8d695d':'#b68b68',(rand()-.5)*.029);
    for(const s of [-1,1]){
      trim.block(1.78*s,.109,j,.14,.06,.92,brass);
      if(j%3===0)glow.block(1.78*s,.16,j,.15,.04,.38,'#ffdc80');
    }
  }
  // The tunnel was bored through six-sided basalt. Copper voussoirs and
  // oxidized trim bring its silhouette forward out of the deep blue rock.
  for(const side of [-1,1]){
    // Carve the columns into the blocked wall. On either side of the cave,
    // |z| >= 15 is walkable and must stay clear for the trailing camera.
    const z=side*14.51;
    // Only the hood projects forward from the facade. Its lowest point
    // clears a full-height jump plus the camera's maximum vertical offset.
    const hood=side*16.46;
    for(const sign of [-1,1]){
      const x=5.12*sign;
      trim.loft(x,0,z,8,[[0,.69,.32,indigo],[.38,.67,.31,stone[2]],
        [.52,.65,.3,brass],[.66,.55,.24,bronze],[3.22,.48,.23,'#216376'],
        [3.39,.64,.29,brass],[3.88,.68,.27,bronze]]);
      for(const d of [-1,1])glow.block(x+d*.19,1.98,z+side*.24,.053,2.18,.048,'#df955a');
      trim.block(x,3.72,z,1.36,.31,.64,stone[2]);
      trim.block(x,4.07,side*15.45,1.43,.39,2.26,stone[2]);
      for(const y of [.83,3.08])trim.block(x,y,z,1.17,.14,.53,brass);
    }
    for(let i=0;i<19;i++){
      const edge=(ang:number,r:number,d:number,c:string,brush:Brush)=>
        brush.point(r*Math.cos(ang),3.98+r*Math.sin(ang),hood+side*d,c);
      const a=Math.PI*(i+.021)/19,b=Math.PI*(i+.979)/19;
      const face=(r:number,w:number,d:number,c:string,top:string,brush=trim)=>
        brush.quad(edge(a,r,d,c,brush),edge(b,r,d,c,brush),edge(b,r+w,d,top,brush),edge(a,r+w,d,top,brush));
      face(4.17,1.38,.02,stone[2],stone[1]);
      face(4.2,.19,.06,bronze,brass);
      face(4.41,.69,.06,i%2?'#146275':'#193f56','#298081');
      face(5.12,.24,.07,brass,bronze);
      if(i%3===0)face(4.66,.16,.09,'#c77644','#ffd992',glow);
    }
    // Hooded keystone lamp and shallow wall sconces kept above the route.
    trim.loft(0,7.83,hood+side*.31,6,[[0,.35,.37,bronze],[.21,.62,.59,brass],
      [1.46,.76,.58,'#22687d'],[1.72,.68,.64,brass],[2.07,.05,.04,bronze]]);
    glow.loft(0,8.13,hood+side*.74,6,[[0,.16,.17,'#dc5828'],[.41,.39,.34,'#ffe284'],[1.11,.24,.23,'#ff9341']]);
    for(const sign of [-1,1])for(let i=0;i<6;i++){
      const u=i/6,h=1.09+2.02*(1-u);
      trim.loft(sign*(5.93+u*5.9),0,z-side*.47,6,
        [[0,.89,.86,stone[0]],[h,.68,.69,stone[2]],[h+.13,.68,.68,bronze]]);
    }
  }
  // A pier, a string of relay lights and brass-inlaid guideposts.
  for(const x of [-1,1]){
    for(let i=0;i<5;i++)lantern(trim,glow,x*(i>2?3.5:3.2),0,38-i*4.18,i%2?1.22:2.35);
    for(let j=0;j<13;j++){
      const z=42-j*.57;
      trim.block(x*1.57,.02,z,3.08,.09,.51,j%2?'#965a40':'#a66c49');
      for(const u of [.27,2.83])trim.loft(x*u,.065,z,6,[[0,.073,.073,indigo],[.018,.053,.053,brass]]);
      // Unequal grain strokes keep neighboring cedar boards distinct.
      for(let k=0;k<4;k++){
        const m=1.4+.38*Math.sin(j*7+k);
        trim.block(x*m,.068,z-.19+k*.116,1.15+.77*Math.cos(j+k*4),.004,.021,k%3?'#784639':'#d78a5e',.017*Math.cos(k*j));
      }
    }
    for(let i=0;i<4;i++){
      const post=x*2.97,z=35.6+i*2.08;
      trim.loft(post,0,z,7,[[0,.16,.16,indigo],[.67,.13,.13,wood],[.71,.19,.19,bronze],[.83,.19,.19,brass]]);
      if(i===0)continue;
      let prior:number[]=[];
      for(let j=0;j<=7;j++){
        const y=.65-.23*Math.sin(j*Math.PI/7);
        const rope=Array.from({length:6},(_,k)=>{
          const a=tau*k/6;
          return trim.point(post+.044*Math.cos(a),y+.044*Math.sin(a),z-j*2.08/7,'#dfa377');
        });
        if(j>0)for(let k=0;k<6;k++){
          const next=(k+1)%6;
          trim.quad(prior[k],rope[k],rope[next],prior[next]);
        }
        prior=rope;
      }
    }
    for(let j=0;j<36;j++)glow.block((rand()-.5)*68,.08,43+rand()*9,.7+rand()*2,.02,.04,'#4685a0');
    for(let j=0;j<12;j++){
      const u=x*(7+j*2.1),z=32-Math.abs(u)*.53;
      if(j%2===0)lantern(trim,glow,u,elevation(u),z,1.73);
    }
  }
  // A copper line from the pier splits in three. The stagger keeps it
  // readable in silhouette without washing out the underground light.
  for(let j=0;j<20;j++){
    const z=34-j;
    for(const side of [-1,1]){
      trim.block(1.59*side,.017,z,.22,.038,.81,bronze);
      if(j%3===0)glow.block(1.59*side,.04,z,.12,.021,.46,'#ffbe68');
      if(j>=2&&j<17)trim.block(side*j*1.51,.015,32-j*.79,.81,.053,.45,brass,-side*.48);
    }
    if(j%4===0)for(const side of [-1,1])glow.block(.28*side,.051,z,.65,.025,.105,'#ffd383',side*.48);
  }
  const mill=trailSites(r)[2];
  trim.block(mill.x,2,mill.z-4,6.5,4,4.7,wood);
  trim.loft(mill.x,4,mill.z-4,4,[[0,5.3,4.1,bronze],[2.4,3,.22,'#376979']],Math.PI/4);
  for(let i=-2;i<=2;i++)glow.block(mill.x+i*1.17,2.47,mill.z-1.64,.61,1.05,.1,'#ffbc6a');
  for(let i=0;i<170;i++){
    const a=i*tau/170,d=(59+rand()*14)/Math.max(Math.abs(Math.sin(a)),Math.abs(Math.cos(a)));
    basalt(d*Math.cos(a),-1,d*Math.sin(a),3+rand()*7,8+rand()*25);
  }
  const leaf={forest:'#278461',dusk:'#206568',desert:'#936459',snow:'#96bdce'}[r.theme];
  const near=trailSites(r);
  for(let i=0;i<590;i++){
    const x=rand()*110-55,z=rand()*94-55,y=elevation(x);
    if((Math.abs(x)<17&&Math.abs(z)<18)||Math.hypot(x-mill.x,z-mill.z)<9||dist(x,z)<4||near.some(s=>Math.hypot(s.x-x,s.z-z)<4))continue;
    const h=2+rand()*6;
    if(x>29&&z> -9&&z<17){
      for(let j=0;j<17;j++)flora.loft(x+rand(),0,z+rand(),3,[[0,.05,.06,'#21434a'],[.45+rand(),.02,.02,'#dea560',.21]]);
    }else if(i%4===0)basalt(x,y,z,1.52,h*.31);
    else{
      flora.loft(x,y,z,6,[[-.32,.18,.18,wood],[.65*h,.09,.09,wood]]);
      for(let j=0;j<3;j++){
        const w=h*(.23-.04*j);
        flora.loft(x,y+h*(.15+.2*j),z,7,[[0,w*.52,w*.47,'#132639'],[.11*h,w,w*.96,leaf],[.49*h,.03,.03,r.theme==='snow'?'#f5fbff':'#408780',.13]]);
      }
    }
  }
  for(let i=0;i<700;i++){
    const x=rand()*88-44,z=rand()*76-39;
    if(dist(x,z)<2.2||Math.abs(x)<17&&Math.abs(z)<16)continue;
    for(let j=0;j<5;j++)flora.loft(x+rand(),elevation(x),z+rand(),3,[[0,.05,.05,'#314052'],[.12+rand()*.43,.01,.01,i%5?'#639690':'#fcab78',rand()*.4-.2]]);
  }
  land.finish(scene,'Watershed');cliffs.finish(scene,'Twin vaults');flora.finish(scene,'Reeds and firs');
  trim.finish(scene,'Boardwalk');glow.finish(scene,'Minerals and lamplight',true);
  return scene;
}
