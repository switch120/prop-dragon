import * as T from 'three';
import type {Stage,StageContext} from './stage';
import {dist,overheadBackdrop,overheadPlan} from './overhead-plan';
import {OverheadRound,capacity,siteName} from './overhead-round';

const cream='#fff1b8',mint='#55f8d4',gold='#ffce61',dark='#131c35',red='#ff8567',soft='#bed2ef';
const home=[0,0];
type Paint=T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;

// Render all labels from local text. Updating only on a state transition
// avoids allocating a new texture per frame, even on long ferry crossings.
function plaque(parent:T.Group,wide=false){
  const canvas=document.createElement('canvas'),g=canvas.getContext('2d')!;
  canvas.width=wide?1550:440;canvas.height=wide?76:59;
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,depthTest:false,depthWrite:false,fog:false}));
  sprite.renderOrder=wide?10:4;
  parent.add(sprite);
  let previous='';
  return (x:number,y:number,z:number,name:string,color=cream)=>{
    sprite.visible=!!name;if(!name)return;
    sprite.position.set(x,y,z);
    if(previous===name+color)return;
    previous=name+color;
    const font='bold '+(wide?36:33)+'px system-ui, sans-serif';
    g.font=font;g.clearRect(0,0,canvas.width,canvas.height);
    const span=Math.min(canvas.width,Math.ceil(g.measureText(name).width)+(wide?74:38));
    const w=canvas.width,h=canvas.height;
    g.fillStyle='#10172ef5';g.strokeStyle=color;g.lineWidth=3;
    g.beginPath();g.roundRect((w-span)/2+2,2,span-4,h-4,wide?16:24);g.fill();g.stroke();
    g.font=font;g.fillStyle=color;g.textBaseline='middle';g.textAlign='center';g.fillText(name,w/2,h/2+1,w-20);
    const ratio=.04;
    sprite.scale.set(w*ratio,h*ratio,1);map.needsUpdate=true;
  };
}

export function overheadStage(ctx:StageContext):Stage{
  const {recipe,scene,pilot,camera,goals,buildings,prop,reduced}=ctx;
  const data=overheadPlan(recipe),{pads,stops,scenario:game}=data;
  const s=new OverheadRound(data,ctx.sound);
  const post=game==='post',rescue=game==='spirit',raft=game==='lotus',grid=game==='outpost',bay=game==='harbor';
  const root=new T.Group(),extras=new T.Group();scene.add(root,extras);
  const backup=camera.clone(),oldPilot=pilot.rotation.clone();
  camera.position.set(0,47,40);camera.lookAt(0,0,0);camera.zoom=.88;camera.updateProjectionMatrix();

  function place(x:number,z:number,scale=1.5){
    const m=prop.clone();
    m.scale.multiplyScalar(scale);m.position.set(x,.12,z);m.traverse(o=>o.castShadow=true);
    extras.add(m);
    return m;
  }
  function mesh(g:T.BufferGeometry,color:string,x:number,y:number,z:number):Paint{
    const m=new T.Mesh(g,new T.MeshBasicMaterial({color}));
    m.position.set(x,y,z);root.add(m);return m;
  }
  function beam(x:number,y:number,z:number,w:number,h:number,d:number,color:string){
    return mesh(new T.BoxGeometry(w,h,d),color,x,y,z);
  }
  function ring(p:number[],r:number,color:string,width=.14){
    const m=mesh(new T.RingGeometry(r-width,r,56),color,p[0],.18,p[1]);
    m.rotation.x=-Math.PI/2;return m;
  }
  function cable(){
    const line=beam(0,.15,0,1,.058,1,dark),tip=mesh(new T.ConeGeometry(.46,1.13,4),mint,0,.33,0);
    return (a:number[],b:number[]|undefined,live:boolean,pending=false)=>{
      line.visible=!!b;tip.visible=!!b&&live;if(!b)return;
      const angle=Math.atan2(b[0]-a[0],b[1]-a[1]);
      line.position.set((a[0]+b[0])/2,.15,(a[1]+b[1])/2);
      line.scale.set(pending?.36:live?.21:.31,1,dist(a,b));line.rotation.y=angle;
      line.material.color.set(pending?gold:live?bay?'#4dbaaf':mint:'#372534');
      tip.material.color.copy(line.material.color);
      tip.rotation.set(Math.PI/2,angle,0,'YXZ');
      const t=reduced?.55:.5+.13*Math.sin(s.ticks/24);
      tip.position.set(a[0]*(1-t)+b[0]*t,.32,a[1]*(1-t)+b[1]*t);
    };
  }
  const image=new Image(),map=new T.Texture(image);
  map.colorSpace=T.SRGBColorSpace;map.flipY=true;
  image.onload=()=>{map.needsUpdate=true;};
  image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(overheadBackdrop(recipe));
  const ground=mesh(new T.PlaneGeometry(64,64),'#ffffff',0,.061,0);
  ground.rotation.x=-Math.PI/2;
  Object.assign(ground.material,{transparent:true,depthWrite:false,map});
  ground.renderOrder=-1;
  const sign=plaque(root,true),spot=plaque(root),target=ring(home,2.7,cream,.29);
  const pins=pads.map(([x,z],i)=>{
    const m=goals[i];
    m.position.set(x,.12,z);
    const markers=m.children.filter(o=>o.name==='Guide');
    const prev=markers.map(o=>o.visible);
    markers.forEach(o=>o.visible=false);
    const hull=bay?buildings[i]:undefined;
    if(hull){
      hull.visible=true;
      hull.scale.set(1.46,1,1.46);
      hull.position.y=.06;
    }
    const pylon=grid?place(x,z,1.04):undefined;
    const crate=bay?beam(x,1,z+1.84,1.5,1.76,1.32,'#ef7c32'):undefined;
    return {m,pylon,crate,paint:plaque(root),rim:ring([x,z],2.22,mint),
      wire:grid||bay?cable():undefined,restore:()=>{
        markers.forEach((o,j)=>o.visible=prev[j]);
        if(hull){hull.position.set(x,0,z);hull.scale.setScalar(1);}
        m.position.set(ctx.pads[i][0],0,ctx.pads[i][1]);
      }};
  });
  const bonus=grid?null:place(0,0,post?1.26:bay?1.55:raft?.76:1.55);
  const glow=new T.PointLight(post?gold:mint,bay?9:rescue?13:raft?16:65,9);root.add(glow);
  const aura=ring(home,rescue?3.64:raft?3.43:2.5,rescue?gold:cream,rescue||raft?.32:.18);
  const symbols:Paint[]=[];
  if(post){
    for(const x of [2.18,5.82])for(const z of [-1.78,1.78]){
      beam(x,1,z,.35,2.25,.35,'#b53e28');beam(x,2.13,z,.56,.37,.56,gold);
    }
    for(let j=0;j<10;j++)symbols.push(beam(2.29+j*.38,.2,0,.34,.16,3.3,j%2?'#e58644':'#e9a44d'));
    bonus!.position.set(4,.18,0);
  }else if(grid){
    beam(0,.52,0,2,.9,2,dark);
    for(let i=0;i<3;i++)beam(0,.6+i*.44,0,1.7,.2,1.7,i%2?gold:mint);
    glow.position.set(0,2,0);aura.position.set(0,.19,0);
  }else if(bay){
    for(let i=0;i<s.n;i++)symbols.push(beam(0,0,0,.68,.7,.81,i%2?'#ffa85a':'#df5031'));
  }
  function view(){
    const [x,z]=s.pos;
    pilot.visible=!bay;pilot.position.set(x,s.leap>47?1.6*Math.sin((69-s.leap)*Math.PI/22):.11,z);
    pilot.rotation.y=s.yaw;
    const n=s.nearest(),next=s.route.length,ship=s.sailed>0;
    const bob=reduced?0:Math.sin(s.ticks/18);
    let focus=home,caption='';
    if(post){
      const bell=s.wantsEast&&!s.lowered;
      focus=s.refilling?home:bell?[1.5,0]:pads[n]??home;
      bonus!.rotation.z=s.lowered?0:1.1;bonus!.position.y=s.lowered?.18:1.74;
      symbols.forEach(m=>m.visible=s.lowered);
      spot(4,6,-2.1,s.lowered?'CROSS':bell?'E  BELL':'CLOSED',s.lowered?mint:gold);
      aura.position.set(1.5,.23,0);aura.visible=bell;
      glow.position.set(4,2,0);
      caption='Canal mail    '+s.letters+' in bag    ·    '+(s.refilling?'Return to office':bell?'E at the bell':s.wantsEast?'Any east ✉  →':'←  Any west ✉');
    }else if(rescue){
      const p=stops[s.timid]??home;
      const keeper=s.timid>=0;
      focus=s.mustCalm?p:s.escort?home:pads[n]??home;
      bonus!.visible=keeper;bonus!.position.set(p[0],.15,p[1]-3.65);glow.visible=keeper;glow.position.set(p[0],2.1,p[1]);
      spot(p[0],7.96,p[1]-4.03,keeper?(s.calm===48?'CALM':'REST'):'',gold);
      aura.visible=keeper;aura.position.set(p[0],.23,p[1]);aura.scale.setScalar(1-.16*s.calm/48);
      caption=s.mustCalm?'Stay still at the shelter to calm the kitten    '+capacity(Math.floor(s.calm/8),6):
        s.escort?'Lead your kitten to the gate':keeper&&!s.has(s.timid)?
        'E calls a kitten    ·    Calm the shy one at the shelter':'E calls a nearby kitten    ·    Lead it to the gate';
    }else if(raft){
      const p=s.ride?s.pos:s.stop??home;
      focus=s.mustRide?p:s.escort?home:pads[n]??home;
      const visible=s.mustRide;
      bonus!.visible=visible;bonus!.position.set(p[0]-(s.ride?0:.61),.15,p[1]);glow.visible=visible;glow.position.set(p[0],2,p[1]);
      if(s.ride)pilot.position.y=1.68;
      spot(p[0],9.13,p[1],visible&&!s.ride?(s.open?'E  BOARD':'WAIT'):'',s.open?mint:gold);
      aura.visible=visible;aura.position.set(p[0],.22,p[1]);
      aura.scale.setScalar(s.open?1.12+bob*.10:.89);aura.material.color.set(s.open?mint:gold);
      caption=s.ride?'Petal ferry    ·    Returning to lotus':s.mustRide?'Board on a bright ripple    ·    E':
        s.escort?'Escort the first tadpole home':'Lily tide    ·    E calls a tadpole';
    }else if(grid){
      focus=pads[n<0?s.destination:n];spot(0,5.91,0,'GEN',gold);
      const tip=n<0?'E reroute ['+siteName(s.destination)+'] → '+siteName(s.redirect):'E install at any open site';
      caption='Load    '+capacity(Math.min(s.load,s.n+1),s.n+1)+'    '+s.load+'/'+(s.n+1)+'   ·   '+tip;
    }else if(bay){
      focus=pads[ship?s.route[s.score]:s.cursor]??home;
      bonus!.position.set(x,.13,z);bonus!.rotation.y=s.yaw;
      symbols.forEach((m,i)=>{
        m.visible=i>=s.score;
        m.position.set((i%4-1.5)*.71,1.22,2.1+Math.floor(i/4)*.87).applyEuler(bonus!.rotation).add(bonus!.position);
      });
      aura.position.set(x,.19,z);aura.scale.setScalar(1+.1*bob);glow.position.set(x,2,z);
      const action=next<s.n?'◆ Next '+(s.cursor+1)+' · E add'+(next?' · S undo':''):
        s.used<=data.budget?'W depart · S undo':'S undo';
      const itinerary=next?'Route '+s.route.map(i=>i+1).join('›')+' · ':'A/D choose   ·   ';
      caption=ship?'Supply run    ·    '+(s.n-s.score)+' crates aboard':
        itinerary+action+(next<s.n?' · If added ':' · ')+(s.proposed/100).toFixed(2)+' / '+(data.budget/100).toFixed(2)+' m';
    }
    target.visible=!s.complete;target.position.set(focus[0],.21,focus[1]);
    target.scale.setScalar((bay||grid?1.27:1)+bob*.06);
    target.material.color.set(bay||grid?gold:cream);
    pins.forEach(({m,pylon,rim,crate,paint,wire},i)=>{
      const [px,pz]=pads[i],hit=s.has(i);
      let label='',color=cream;
      m.visible=!hit&&!bay;
      if(s.following===i)m.position.set(x+(raft?(s.mustRide?6.6:4.02):3.33),s.ride?1.36:.17,z+1.1);
      if(rescue&&s.returned===i){
        const p=stops[s.timid];m.visible=true;m.position.set(p[0]-3.63,.15,p[1]+.96);
      }
      rim.visible=m.visible&&s.following!==i&&!hit;
      if(post){
        if(!hit){label=(s.eligible(i)?'✉  ':'')+(px>4?'EAST':'WEST');color=s.eligible(i)?mint:soft;}
      }else if(rescue){
        if(i===s.timid&&!hit&&s.following!==i){label='SHY';color=gold;}
        else if(i===n&&!s.escort&&!hit)label=s.near(pads[i])?'E  CALL':'NEAREST';
      }else if(grid){
        const live=s.chain.includes(i),to=s.links[i];
        pylon!.visible=hit;
        const end=pads[to];
        if(end)pylon!.rotation.y=Math.atan2(end[0]-px,end[1]-pz);
        wire!(pads[i],pads[to],live);
        label=siteName(i)+(hit&&i<3?' › '+siteName(to):'');color=hit?(live?mint:soft):cream;
        if(n<0&&!s.complete&&i===s.destination){label='['+siteName(i)+'] › '+siteName(to);color=gold;}
        rim.visible=true;
      }else if(bay){
        const active=i===s.cursor&&!ship&&next<s.n;
        const j=s.route.indexOf(i);
        crate!.visible=hit;
        label=active?'◆ NEXT '+(i+1):String(i+1)+(hit?' ✓':j>=0?' · '+(j+1):'');
        color=active?gold:j>=0?mint:soft;
        const from=j>0?s.route[j-1]:active?s.route.at(-1):undefined;
        wire!(from===undefined?home:pads[from],j>=0||active?pads[i]:undefined,true,active);
        rim.visible=true;
      }
      rim.material.color.set(color);
      const below=pz< -15;
      const lift=below?4.56:grid?6.36:bay?5.02:4.56;
      paint(px,lift,below?pz+(bay?7.85:8.72):pz,label,color);
    });
    sign(0,2,26.8,s.complete?'Complete   ·   R to restart':caption,s.complete?mint:(grid&&s.load>s.n+1||bay&&!ship&&s.proposed>data.budget)?red:cream);
  }
  return {
    step(dt,keys,pressed){s.step(dt,keys,pressed);view();return s.hint;},
    dispose(){
      image.onload=null;scene.remove(root,extras);
      root.traverse(o=>{
        if(o instanceof T.Mesh||o instanceof T.Sprite){
          if(o instanceof T.Mesh)o.geometry.dispose();
          o.material.map?.dispose();o.material.dispose();
        }
      });
      pins.forEach(p=>p.restore());
      pilot.rotation.copy(oldPilot);pilot.visible=true;
      camera.position.copy(backup.position);camera.quaternion.copy(backup.quaternion);
      camera.zoom=backup.zoom;camera.updateProjectionMatrix();
    }
  };
}
