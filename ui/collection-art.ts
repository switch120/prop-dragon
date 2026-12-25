import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {gunzipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {heritage} from './heritage';

// All parts share a local origin. Dimensions are normalized once at assembly.
const half=Math.PI/2,turn=Math.PI*2;
const ink=0x243443,iron=0x536980,cream=0xffeac0,gold=0xf7ab36,red=0xe65137,oak=0x955136,
 mint=0x25b6ab,blue=0x3366ba,rose=0xf57699,light=0x8deff7,leaf=0x599146,plum=0x7348ad;
type Paint=number|'fir'|'slab'|'plaster';
export function craft(id:number){
 const root=new T.Group(),materials=new Map<Paint,T.MeshStandardMaterial>();
 function part(g:T.BufferGeometry,c:Paint,x:number,y:number,z:number){
   if(!materials.has(c)){
     const m=new T.MeshStandardMaterial({color:typeof c==='number'?c:0xffffff,
       metalness:[gold,iron].includes(Number(c))?.43:.05,roughness:c===light?.23:.57,
       emissive:c===light?0x14646e:0,side:T.DoubleSide});
     if(typeof c==='string'){
       const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
       const ctx=canvas.getContext('2d')!,im=ctx.createImageData(256,256),rgb=gunzipSync(heritage[c]);
       for(let i=0;i<rgb.length/3;i++)im.data.set([rgb[i*3],rgb[i*3+1],rgb[i*3+2],255],4*i);
       ctx.putImageData(im,0,0);m.map=new T.CanvasTexture(canvas);m.map.colorSpace=T.SRGBColorSpace;
     }
     materials.set(c,m);
   }
   const mesh=new T.Mesh(g,materials.get(c));mesh.position.set(x,y,z);root.add(mesh);return mesh;
 }
 const box=(c:Paint,x:number,y:number,z:number,w:number,h:number,d:number,r=.045)=>part(new RoundedBoxGeometry(w,h,d,1,r),c,x,y,z);
 const cyl=(c:Paint,x:number,y:number,z:number,r:number,h:number,t=r,n=24)=>part(new T.CylinderGeometry(t,r,h,n),c,x,y,z);
 const oval=(c:Paint,x:number,y:number,z:number,w:number,h=w,d=w)=>{const a=part(new T.SphereGeometry(1,18,12),c,x,y,z);a.scale.set(w,h,d);return a;};
 const ring=(c:Paint,x:number,y:number,z:number,r:number,t=.04,arc=turn)=>part(new T.TorusGeometry(r,t,9,36,arc),c,x,y,z);
 const disc=(c:Paint,x:number,y:number,z:number,r:number,h=.09)=>{const a=cyl(c,x,y,z,r,h);a.rotation.x=half;return a;};
 function rail(c:Paint,a:number[],b:number[],r=.045){
   const v=new T.Vector3(...a),d=new T.Vector3(...b).sub(v),p=v.addScaledVector(d,.5);
   const obj=cyl(c,p.x,p.y,p.z,r,d.length(),r,10);obj.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return obj;
 }
 function badge(c:Paint,points:number[][],z:number,d=.15){
   const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));shape.closePath();
   return part(new T.ExtrudeGeometry(shape,{depth:d,bevelEnabled:true,bevelThickness:.025,bevelSize:.022,bevelSegments:2}),c,0,0,z);
 }
 const both=[-1,1];
 function around(n:number,fn:(a:number,x:number,z:number,i:number)=>void){
   for(let i=0;i<n;i++){const a=i*turn/n;fn(a,Math.sin(a),Math.cos(a),i);}
 }
 const star=(c:number,y:number,z:number,r:number)=>badge(c,Array.from({length:10},(_,i)=>[Math.sin(i*turn/10)*r*(i%2?.53:1),y+Math.cos(i*turn/10)*r*(i%2?.53:1)]),z,.1);
 function bolts(w:number,h:number,z:number,cy=0){for(const s of both)for(const t of both)disc(cream,s*w,cy+t*h,z,.032,.026);}
 function roof(y:number,width:number,depth:number){
   for(const s of both)for(let i=0;i<5;i++)box(i%2?red:0xb73c2f,s*width*.24,y,(i-2)*depth*.19,width*.63,.09,depth*.2).rotation.z=-s*.56;
   box(oak,0,y+width*.16,0,.13,.13,depth);
 }
 function frame(w:number,h:number,d:number,c:Paint){
   box(c,0,0,0,w,h,d,.095);
   for(const s of both){
     box(ink,s*(w/2-.12),0,0,.13,h+.045,d+.04);
     box(iron,0,s*(h/2-.05),0,w+.025,.105,d+.05);
   }
   bolts(w/2-.12,h/2-.055,d/2+.04);
 }
 switch(id){
 case 4:
   badge(mint,[[-1,0],[0,1.25],[1,0]],-.76,1.52);
   badge(ink,[[-.64,.02],[0,1.12],[.62,.02]],.8,.015);
   for(const s of both){
     badge(gold,[[s*.98,.02],[0,1.24],[s*.38,.22]],.85,.015);
     for(const t of both){rail(cream,[0,1.3,t*.82],[s*1.03,0,t*.82]);rail(cream,[s*.57,.62,t*.75],[s*1.33,0,t*.97],.014);cyl(ink,s*1.33,.05,t*.97,.04,.16);}
   }
   box(red,0,1.25,0,.12,.12,1.8);break;
 case 5:
   box(iron,0,0,0,1.05,.29,.62);disc(gold,0,.12,.18,.18,.6);
   for(const s of both){
     const x=s*.45;cyl(mint,x,0,0,.24,1.15,.38).rotation.x=half;
     for(const [z,r] of [[.57,.39],[.42,.38],[-.57,.26],[-.32,.31]])disc(ink,x,0,z,r,.12);
     disc(blue,x,0,.64,.3);ring(gold,x,0,.69,.31);oval(light,x-.07,.08,.695,.12,.065,.012);
   }break;
 case 6:
   box(leaf,0,0,0,1.14,1.38,.62,.22);box(oak,0,-.58,0,1.18,.32,.68,.1);
   box(mint,0,-.2,.35,.94,.58,.3,.1);box(gold,0,.34,.3,1.1,.44,.22,.1);
   cyl(cream,0,.78,0,.2,1.36).rotation.z=half;
   for(const s of both){box(oak,s*.36,.51,.1,.1,1,.7);box(gold,s*.36,.1,.48,.16,.16,.06);box(leaf,s*.61,-.2,0,.26,.68,.49,.09);}
   star(cream,-.24,.5,.13);break;
 case 7:
   around(12,(a,x,z,i)=>oval(i%2?iron:ink,x*.84,0,z*.84,.23,.18,.22));
   around(6,(a,x,z)=>{rail(oak,[x*.66,.13,z*.66],[-x*.1,.45,-z*.1],.115);oval(cream,x*.68,.13,z*.68,.08);});
   for(const s of [-1,0,1]){cyl(red,s*.22,.69,0,.3,s? .75:1.28,.025,7).rotation.z=-s*.3;oval(gold,s*.17,.54,.22,.18,.42,.15);}
   cyl(cream,0,.6,.34,.17,.57,0,6);break;
 case 8:
   ring(ink,0,.61,0,.36,.036);cyl(gold,0,0,0,.35,.8,.3,8);
   for(const s of both)cyl(ink,0,s*.42,0,.43,.14,.43,8);
   cyl(mint,0,.57,0,.51,.26,.18,8);cyl(gold,0,.73,0,.15,.1);
   around(8,(_,x,z)=>rail(iron,[x*.39,-.38,z*.39],[x*.35,.4,z*.35],.029));break;
 case 9:
   cyl('fir',0,0,0,.115,2,.09,8);cyl(red,0,1,0,.14,.24,.01,8);
   for(const s of both){const y=.26+s*.25;
     box('fir',0,y,.13,1.5,.37,.12).rotation.z=s*.08;
     badge(s>0?mint:gold,[[s*.32,y+.04],[s*.32,y+.17],[s*.64,y+.06],[s*.32,y-.08],[s*.32,y]],.2,.03);
     disc(iron,0,y,.205,.04,.035);}
   for(let i=0;i<6;i++)oval(iron,Math.cos(i)*.2,-.9,Math.sin(i)*.2,.16,.11,.14);break;
 case 10:case 38:case 47:
   ring(gold,0,.94,0,.15);disc(ink,0,0,0,.91,.31);disc(gold,0,0,.12,.94,.13);disc(id===38?0xe18325:cream,0,0,.195,.81);
   ring(gold,0,0,.23,.85,.062);around(24,(a,x,z,i)=>box(i%3?oak:ink,.71*x,.71*z,.25,.028,i%3?.05:.13,.036).rotation.z=-a);
   if(id===38)star(gold,0,.25,.59);
   else{for(const s of both)rail(s>0?red:blue,[0,0,.31],[s*.34,s>0?.5:id===10?-.5:.21,.31],.065);
    disc(gold,0,0,.39,.115);}
   if(id===47)for(const s of both)oval(red,.65*s,.78,0,.34,.2,.27).rotation.z=-s*.6;break;
 case 11:
   for(let i=-4;i<=4;i++)box('fir',i*.34,.19-i*i*.013,0,.33,.12,1.35).rotation.z=-i*.071;
   for(const s of both)for(let i=-1;i<=1;i++){cyl(oak,i*1.33,.23,s*.6,.081,1.04);
     cyl(gold,i*1.33,.74,s*.6,.1,.09);if(i<1)rail(cream,[i*1.33,.64,s*.6],[(i+1)*1.33,.64,s*.6]);}break;
 case 12:case 28:case 29:
   frame(1.55,1,.96,id===29?cream:'fir');
   if(id===12){cyl(oak,0,.47,0,.49,1.55,.49,16).rotation.z=half;
     for(const x of [-.64,0,.64])cyl(gold,x,.47,0,.52,.11,.52,16).rotation.z=half;
     box(gold,0,.42,0,1.63,.105,1.08);box(gold,0,.27,.58,.36,.4,.1);disc(ink,0,.28,.64,.087);}
   else{box(ink,0,.6,0,.68,.22,.22);box(gold,0,.22,.54,.23,.19,.09);
     if(id===29)for(let i=0;i<2;i++)box(red,0,-.1,.53,i?.19:.56,i?.56:.19,.075);
     else for(const s of both)box(gold,0,0,.56,1.23,.12,.07).rotation.z=s*.55;}
   break;
 case 13:
   for(const [i,c] of [gold,blue].entries())badge(c,[[-.77,.7],[0,.98],[.77,.7],[.63,-.33],[0,-1],[-.63,-.33]].map(([x,y])=>[x*(1-.13*i),y*(1-.14*i)]),i*.17);
   star(gold,.09,.34,.46);disc(red,0,.09,.48,.12);bolts(.51,.33,.33,.16);break;
 case 14:
   badge(cream,[[-.19,.1],[-.21,1.33],[0,1.77],[.21,1.33],[.19,.1]],-.08);
   badge(light,[[0,1.62],[.055,.25],[-.055,.25]],.1,.026);
   box(gold,0,.05,0,1.22,.18,.24);cyl(ink,0,-.42,0,.11,.78);
   for(let i=0;i<6;i++)cyl(gold,0,-i*.12-.12,0,.12,.04);
   oval(gold,0,-.87,0,.18);disc(red,0,.06,.15,.15);break;
 case 15:
   oval(plum,0,-.13,0,.64,.67,.64);cyl(mint,0,.57,0,.24,.51);
   for(const y of [.36,.76])cyl(gold,0,y,0,.32,.1);cyl(oak,0,.91,0,.21,.24,.25);
   ring(gold,0,-.16,.618,.24);star(light,-.16,.64,.163);oval(cream,-.31,.13,.5,.07,.13,.024);break;
 case 16:
   for(let j=0;j<3;j++)around(12,(a,x,z)=>{a+=j*.26;box('slab',Math.sin(a)*.68,j*.235,Math.cos(a)*.68,.36,.225,.2).rotation.y=a;});
   cyl(blue,0,.31,0,.6,.05);
   for(const s of both)box(oak,s*.66,1,0,.14,1.54,.16);rail(oak,[-.88,1.18,0],[.88,1.18,0],.08);rail(cream,[0,.97,0],[0,1.2,0],.02);
   cyl(oak,0,.86,0,.13,.26,.17);roof(1.75,2,1.7);break;
 case 17:
   frame(2,.68,1,'fir');for(const s of both)box(oak,s*.89,.93,0,.1,1.4,.1);
   for(let i=-4;i<=4;i++){const c=i%2?cream:red;box(c,i*.23,1.51,0,.24,.085,1.43).rotation.x=.17;oval(c,i*.23,1.33,.69,.12,.13,.04);
     for(let j=0;j<3;j++)oval([red,leaf,gold][Math.floor((i+4)/3)],i*.2,.44,j*.23-.22,.107);}
   break;
 case 18:
   ring(ink,0,.83,0,.82,.21);ring(light,0,.83,.14,.71,.065);
   around(12,(a,x,z)=>box(plum,x*.91,z*.91+.83,0,.43,.29,.5).rotation.z=-a);
   for(const s of both){box(iron,s*.77,.18,0,.54,.49,.76);box(gold,s*.77,.43,0,.58,.08,.79);}
   star(gold,1.74,.28,.22);break;
 case 19:
   for(const s of [-1,0,1]){const h=s?.67:1.23;
     const gem=part(new T.OctahedronGeometry(.42),s?blue:mint,s*.45,h*.45,0);gem.scale.y=h/.42;gem.rotation.z=-s*.3;}
   cyl(ink,0,-.06,0,.82,.32,.69,8);cyl(gold,0,.09,0,.71,.1,.68,8);break;
 case 20:
   box(cream,0,0,0,1.24,1.61,.32);
   for(const s of both)box(plum,0,0,s*.2,1.4,1.76,.1);
   box(oak,-.65,0,0,.19,1.74,.51);for(const s of both)for(const t of both)box(gold,.52*s,.73*t,.26,.23,.2,.06);
   ring(gold,0,0,.28,.4);star(light,.015,.28,.29);box(red,.31,-.89,0,.147,.38,.049);break;
 case 21:
   box(cream,0,0,0,1.22,1.36,.07);
   for(const s of both){rail(cream,[-.74,s*.67,0],[.74,s*.67,0],.153);for(const t of both)oval(gold,t*.77,s*.67,0,.115);}
   for(let i=0;i<5;i++)box(oak,0,.38-i*.125,.04,i%2?.76:.93,.04,.029);
   disc(red,.23,-.28,.09,.19);star(gold,-.28,.15,.093).position.x=.23;break;

 case 25:case 34:
   frame(2.4,1,.5,id===25?'slab':'plaster');
   for(const s of both)box(iron,s*.92,-.53,0,.52,.21,.96);
   box(ink,0,0,.28,2.01,.4,.08);
   for(let i=-3;i<=3;i++)box(id===25?gold:mint,i*.265,0,.33,.14,.41,.046).rotation.z=-.42;
   if(id===34){box(ink,0,.84,0,2.3,.69,.37);box(light,0,.85,.2,1.85,.22,.06);bolts(1,.19,.21,.84);}
   break;
 case 26:
   oval(cream,0,.1,0,.52,.36,.51);disc(ink,0,.06,.42,.26);disc(light,0,.06,.49,.16);
   for(const s of both)for(const t of both){
     rail(iron,[0,.1,0],[s*.74,.26,t*.6],.077);cyl(red,s*.74,.31,t*.6,.14,.18);
     ring(ink,s*.74,.42,t*.6,.39).rotation.x=half;box(iron,s*.74,.42,t*.6,.71,.041,.105).rotation.y=s*t*.68;
     rail(ink,[s*.28,.05,t*.19],[s*.46,-.39,t*.32]);}
   break;
 case 27:
   frame(1.54,1.07,.78,'plaster');box(ink,-.23,.08,.43,.87,.61,.083);
   for(let i=0;i<8;i++)box(light,i*.085-.52,.025,.485,.036,.14+Math.sin(i*4)*.112,.02);
   for(let j=0;j<3;j++)disc([red,iron,ink][j],.39,.3-.26*j,.47,.102,.115);
   for(let i=0;i<6;i++)box(i===1?gold:iron,i*.111-.53,-.34,.436,.078,.094,.072);
   rail(iron,[.55,.51,0],[.73,1.46,0],.027);oval(red,.73,1.46,0,.05);break;
 case 30:
   for(const s of both){box('slab',s*1.31,.88,0,.35,1.84,.41);box(iron,s*1.31,1.8,0,.43,.16,.51);
     cyl(red,s*1.31,1.97,0,.107,.18);}
   for(let i=-5;i<=5;i++)box(iron,i*.205,.76,0,.081,1.43,.081);
   for(const y of [.21,1.25])box(ink,0,y,0,2.43,.14,.14);box(red,0,.79,.1,.72,.51,.08);box(cream,0,.79,.16,.52,.095,.055);break;
 case 31:
   cyl(iron,0,-.68,0,.56,.21,.45);cyl(ink,0,-.36,0,.18,.55);
   part(new T.SphereGeometry(.9,28,13,0,turn,2.08,1.06),cream,0,.79,.6).rotation.x=1.02;
   for(const s of both)rail(iron,[s*.65,.4,.02],[0,.64,.85],.028);oval(red,0,.64,.85,.11);
   break;
 case 32:
   cyl(mint,0,0,0,.56,1.68);oval(iron,0,.78,0,.56,.28,.56);cyl(gold,0,1.08,0,.146,.26);
   ring(red,0,1.24,0,.29).rotation.x=half;
   for(const s of both)cyl(ink,0,s*.62,0,.61,.13);
   disc(cream,0,.26,.58,.19);rail(red,[0,.26,.64],[.087,.34,.64],.016);
   for(let i=0;i<3;i++)box(cream,0,-.07-i*.117,.56,.39,.045,.052);break;
 case 33:
   frame(1.64,1,1,gold);box(ink,.23,0,.53,.67,.68,.1);
   for(let i=-2;i<=2;i++)box(iron,.24,.104*i,.61,.54,.042,.043);
   disc(ink,-.34,.09,.53,.22);disc(red,-.34,.09,.6,.13);cyl(iron,.51,.69,-.23,.099,.54);
   for(const s of both)for(const t of both)rail(ink,[s*.85,-.61,t*.56],[s*.85,.66,t*.56],.067);
   for(const t of both)for(const y of [-.61,.66])rail(ink,[-.85,y,t*.56],[.85,y,t*.56],.065);break;
 case 35:
   for(const s of both)rail(oak,[s*.42,-1,0],[0,0,0],.073);
   for(let i=0;i<6;i++)disc([ink,cream,red,cream,red,gold][i],0,.34,i*.066,.87-.145*i);
   break;
 case 36:
   for(const s of both){cyl(red,0,s*.55,0,.71,.21,.7);cyl(gold,0,s*.68,0,.59,.08);}
   for(let i=0;i<48;i++){const pt=(j:number)=>[.4*Math.sin(j*.52),j*.02-.47,.4*Math.cos(j*.52)];rail(iron,pt(i),pt(i+1),.084);}break;
 case 37:
   box(blue,0,-.21,0,2.22,.34,.82,.14);
   for(let i=-2;i<=2;i++)oval(cream,i*.44,.014,0,.46,i===0?.48:.3,.53);
   for(const s of both){star(gold,-.26,.46,.158).position.x=s*.7;cyl(light,s*.7,-.51,0,.064,.29,.18);}
   break;
 case 39:
   ring(red,0,0,0,.65,.236,Math.PI).rotation.z=Math.PI;
   for(const s of both){cyl(red,s*.65,.36,0,.237,.73);cyl(iron,s*.65,.82,0,.25,.23);cyl(cream,s*.65,.64,0,.24,.087);}
   break;
 case 40:star(gold,0,-.12,1);star(cream,0,.04,.72);star(gold,0,.19,.46);break;
 case 41:
   ring(gold,-.65,0,0,.4,.124);box(gold,.36,0,0,1.44,.19,.21);
   for(const x of [.56,.94])box(gold,x,-.18,0,.18,.39,.21);ring(mint,-.65,0,0,.26,.048);break;
 case 42:
   ring(iron,0,.35,0,.49,.124);frame(1.46,.99,.64,gold);disc(ink,0,.08,.34,.19);box(ink,0,-.13,.34,.17,.28,.1);break;
 case 43:
   box(ink,0,-.49,0,2.33,.29,.79);for(let i=-2;i<=2;i++){cyl(iron,i*.442,.08,0,.22,.96,.01,8);cyl(gold,i*.442,-.3,0,.228,.12,.21,8);disc(red,i*.442,-.49,.41,.081);}
   break;
 case 44:
   cyl(iron,-.6,0,0,.075,2);oval(gold,-.6,1,0,.13);cyl(blue,-.6,-.9,0,.39,.23,.24);
   badge(red,[[-.58,.86],[.97,.72],[.58,.33],[.88,-.08],[-.58,.04]],0,.048);star(cream,.422,.096,.26);break;
 case 45:
   oval(oak,0,-.15,0,.79,.71,.63);cyl(oak,0,.58,0,.35,.41,.58,10);cyl(gold,0,.45,0,.46,.12);
   disc(gold,0,-.14,.63,.37);star(cream,-.14,.69,.22);around(6,(_,x,z,i)=>part(new T.OctahedronGeometry(.23),i%2?mint:blue,x*.329,.81,z*.32));break;
 case 46:
   for(const [i,c] of [rose,red].entries())badge(c,[[0,.48],[.29,.78],[.69,.78],[.99,.49],[.99,.01],[0,-.94],[-.99,.01],[-.99,.49],[-.69,.78],[-.29,.78]].map(([x,y])=>[x*(1-i*.13),y*(1-i*.13)]),i*.19);
   oval(cream,-.46,.4,.36,.17,.093,.023);break;
 case 58:
   cyl('plaster',0,.81,0,.74,1.62,.5,12);cyl(red,0,1.87,0,.82,.74,0,12);
   box(oak,0,.31,.69,.45,.63,.14);disc(gold,.13,.28,.78,.037);
   around(4,(a,x,z)=>{a+=.48;box('fir',Math.sin(a)*.8,1.52+Math.cos(a)*.8,.94,.37,1.13,.09).rotation.z=-a;
     rail(oak,[0,1.52,1],[Math.sin(a)*1.42,1.52+Math.cos(a)*1.42,1]);});
   disc(gold,0,1.52,1.02,.17,.22);break;
 case 59:
   box('slab',0,0,0,2.3,.26,1.52);box(mint,0,.65,0,2.16,1,1.34);
   for(let i=-2;i<=2;i++)for(const s of both){box(cream,i*.54,.68,s*.68,.06,1.1,.063);
     box(light,i*.54,1.36,s*.38,.53,.075,.91).rotation.x=s*.57;
     box(cream,i*.54,1.4,s*.38,.05,.08,.93).rotation.x=s*.57;}
   box(cream,0,1.65,0,2.28,.1,.11);box('fir',0,.58,.75,.5,.95,.092);disc(gold,.16,.5,.85,.05);
   for(const s of both)for(let i=0;i<3;i++)oval(leaf,s*(.52+i*.22),.21,.81,.17,.3,.162);break;
 default:throw Error('Unknown collection item.');
 }
 return root;
}
