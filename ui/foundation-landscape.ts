import * as T from 'three';
import {extent,layout,type Recipe} from './foundation';

// The play surface is level in both engines. Keep relief outside the playable
// square, and use ground cover, light and pigment for detail underfoot.
const biomes={
  forest:{
    soil:[108,156,67],trail:[208,170,106],shade:[37,98,81],
    rock:['#305468','#517c80','#8bada6','#c6d3ae','#fff6de'],
    leaf:['#245f50','#599033','#cde264'],bloom:['#ffb530','#fff4d6','#ff805a'],
    sky:['#ffefcd','#b4e1ed','#4985b8']
  },
  desert:{
    soil:[208,136,78],trail:[233,185,120],shade:[169,75,45],
    rock:['#713d50','#a94f3f','#d16b41','#f69d5a','#ffdc91'],
    leaf:['#18575b','#41958a','#c1ca67'],bloom:['#ff5d42','#ffbc4f','#fff2ba'],
    sky:['#ffdda9','#a5dfdf','#5b90b6']
  },
  snow:{
    soil:[181,207,223],trail:[116,171,210],shade:[83,113,178],
    rock:['#32426f','#516da0','#8ac8e2','#c8e9ff','#ffffff'],
    leaf:['#425e91','#87cde7','#ffffff'],bloom:['#99fefe','#ffffff','#b69afa'],
    sky:['#fff7ef','#cadff7','#4676bc']
  },
  dusk:{
    soil:[114,71,141],trail:[204,125,134],shade:[61,38,100],
    rock:['#392b63','#604884','#865999','#e89caa','#ffd6be'],
    leaf:['#462669','#aa579f','#ffadad'],bloom:['#c89fdd','#ee9c88','#cc7eaf'],
    sky:['#ffc798','#c38fd7','#34245e']
  }
};
const tau=Math.PI*2;
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
const smooth=(t:number)=>{const s=clamp(t);return s*s*(3-2*s);};
const random=(s:number)=>()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);

// Connect every destination even when the layout changes. Broad paired
// service roads in the outpost, a branching footpath in the RPG and
// straighter sightlines for shooting. Pixel art uses the same routes.
function trails(r:Recipe,size:number){
  const map=new Float32Array(size*size),width=extent(r).land,scale=size/width;
  const {pads}=layout(r);
  const sim=r.mode==='sim',rpg=r.mode==='rpg',shoot=r.mode==='shooter';
  const rnd=random(r.seed+78);
  function stamp(x:number,z:number,radius:number){
    const cx=(x+width/2)*scale,cz=(z+width/2)*scale,w=radius*scale;
    for(let j=Math.floor(cz-w);j<=cz+w;j++)for(let i=Math.floor(cx-w);i<=cx+w;i++){
      const value=1-((i-cx)**2+(j-cz)**2)/(w*w);
      if(value>map[j*size+i])map[j*size+i]=value;
    }
  }
  stamp(0,0,sim?2.75:1.94);
  pads.forEach(([x,z],i)=>{
    const [xx,zz]=pads[(i+1)%pads.length];
    const radial=!i||(!rpg&&(!sim||i%2===0))||(rpg&&i===Math.floor(pads.length/2));
    const curve=(i%2?1:-1)*(.54+rnd()*.43);
    stamp(x,z,sim?2.84:2.05);
    const theta=Math.atan2(x,-z),arc=(Math.atan2(xx,-zz)-theta+tau)%tau;
    const start=Math.hypot(x,z),end=Math.hypot(xx,zz);
    for(let j=0;j<=120;j++){
      const t=j/120,mid=Math.sin(t*Math.PI),wiggle=Math.sin(t*tau)*curve;
      const bend=shoot?wiggle*.012:sim?curve*mid*.047:wiggle*.08+mid*curve*.06;
      const width=sim?1.65:rpg?1.12:shoot?(i===0?1.42:.86):1.23;
      if(radial)stamp(x*t-z*bend,z*t+x*bend,width*(1+.14*wiggle-.13*t));
      if(sim){
        // Follow direct chords with a slight dogleg. Every other road is
        // broad enough for a convoy. Leave a break behind the first pad.
        if(i!==0)stamp(x+(xx-x)*t+mid*curve*2,z+(zz-z)*t+mid*curve,i%2?1.62:1.15);
      }else if(!shoot){
        const a=theta+t*arc,d=start*(1-t)+end*t+(rpg?3.1:1.4)*curve*mid+wiggle;
        stamp(Math.sin(a)*d,-Math.cos(a)*d,(rpg?1.12:.84)+.14*wiggle);
      }
    }
  });
  return map;
}

export function valleyTerrain(r:Recipe){
  const {soil,trail,shade}=biomes[r.theme],rnd=random(r.seed);
  const size=r.pixel?128:768,tracks=trails(r,size),width=extent(r).land;
  const data=new Uint8Array(size*size*4);
  // Layers of smoothly interpolated pigment, flecks of grit and a
  // broken lip on each path. Use the same bytes for DataTexture and PNG.
  const overhead=r.mode==='sim'||r.mode==='rpg';
  const table=Float32Array.from({length:65536},()=>rnd()-.5);
  function noise(x:number,z:number){
    const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
    const k=(i&255)+((j&255)<<8);
    return (table[k]*(1-u)+table[(k+1)&65535]*u)*(1-v)+
      (table[(k+256)&65535]*(1-u)+table[(k+257)&65535]*u)*v;
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=width*i/size,z=width*j/size,k=j*size+i;
    const broad=noise(x*.32,z*.32),small=noise(x*1.5,z*1.5),fine=noise(x*6,z*6);
    const lip=tracks[k]+small*.21+fine*.28;
    const path=smooth((lip-.32)*5);
    const edge=smooth((Math.max(Math.abs(x-width/2),Math.abs(z-width/2))-24)*.115);
    const shadeAmount=clamp(edge*.78+Math.max(0,-broad*.56)+.16*(1-smooth(Math.abs(lip-.37)*10)));
    const fleck=noise(x*2,z*2);
    const patina=22*small+30*fine+(rnd()-.5)*15+(fleck>.29?11:fleck<-.28?-10:0);
    const tint=36*broad+patina*(overhead ? .56 : 1)+(path>.9?18*(lip-.78):0);
    for(let ch=0;ch<3;ch++){
      const pigment=soil[ch]+path*(trail[ch]-soil[ch]);
      data[k*4+ch]=Math.round(Math.min(255,Math.max(0,pigment+(shade[ch]-pigment)*shadeAmount+tint)));
    }
    data[k*4+3]=255;
  }
  return {data,size};
}

export function valleySky(r:Recipe){
  const stops=biomes[r.theme].sky.map(c=>new T.Color(c)),data=new Uint8Array(256*4);
  const color=new T.Color();
  for(let y=0;y<256;y++){
    const t=clamp((y/255-.58)/.48);
    if(t<.32)color.lerpColors(stops[0],stops[1],smooth(t/.32));
    else color.lerpColors(stops[1],stops[2],smooth((t-.32)/.68));
    color.convertLinearToSRGB();
    data.set([color.r*255,color.g*255,color.b*255,255],y*4);
  }
  const map=new T.DataTexture(data,1,256);
  map.colorSpace=T.SRGBColorSpace;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}

// Indexed vertex colours let us keep dozens of hand-drawn colour bands in
// just a few meshes, including in the exported GLB.
class Paint {
  private points:number[]=[];
  private shades:number[]=[];
  private faces:number[]=[];
  private pigments=new Map<string,T.Color>();
  point(x:number,y:number,z:number,hex:string,light=1){
    let c=this.pigments.get(hex);
    if(!c){c=new T.Color(hex);this.pigments.set(hex,c);}
    this.shades.push(Math.min(1,c.r*light),Math.min(1,c.g*light),Math.min(1,c.b*light));
    return this.points.push(x,y,z)/3-1;
  }
  face(a:number,b:number,c:number){this.faces.push(a,b,c);}
  quad(a:number,b:number,c:number,d:number){
    this.face(a,b,c);this.face(c,d,a);
  }
  finish(name:string,group:T.Group,soft=false,glow=false){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.shades,3));
    g.setIndex(this.faces);g.computeVertexNormals();
    const m=new T.Mesh(g,new T.MeshStandardMaterial({
      vertexColors:true,flatShading:!soft,roughness:.94,side:soft?T.DoubleSide:T.FrontSide,
      emissive:glow?'#ffce80':'#000000',emissiveIntensity:.65
    }));
    m.name=name;m.castShadow=!soft&&!glow;m.receiveShadow=!glow;group.add(m);
  }
}
type Band=[height:number,radius:number,colour:string];
// One side of the overhead valley is anchored by a working landmark,
// outside the walkable square. Face the ornament toward the raised camera.
function landmark(batch:Paint,pump:boolean,x:number,z:number){
  type V=[number,number,number];
  const dark=pump?'#203342':'#372452',trim=pump?'#b05b34':'#93518b';
  const glow=pump?'#ffce75':'#ffbd95',enamel=pump?'#23606a':'#bda2fc';
  const point=([dx,dy,dz]:V,c:string)=>batch.point(x+dx,dy,z+dz,c);
  function column(a:V,b:V,w:number,v:number,c:string,cap=c,n=6){
    const up=new T.Vector3().subVectors(new T.Vector3(...b),new T.Vector3(...a)).normalize();
    const across=new T.Vector3(1,0,0).cross(up).normalize(),along=up.clone().cross(across);
    const ring=(base:V,radius:number,color:string)=>Array.from({length:n},(_,i)=>{
      const angle=tau*i/n;
      const d=across.clone().multiplyScalar(Math.cos(angle)).addScaledVector(along,Math.sin(angle));
      return point([base[0]+d.x*radius,base[1]+d.y*radius,base[2]+d.z*radius],color);
    });
    const lo=ring(a,w,c),hi=ring(b,v,cap),centre=point(b,cap);
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      batch.quad(lo[i],lo[j],hi[j],hi[i]);batch.face(hi[i],hi[j],centre);
    }
  }
  column([0,-.1,0],[0,.28,0],2.25,2.1,dark,trim,16);
  column([0,.28,0],[0,.48,0],1.95,1.78,glow,dark,16);
  if(pump){
    // Riveted timber trestle with a sloping copper drivetrain.
    for(let i=0;i<3;i++){
      const s=Math.sin(i*tau/3),c=Math.cos(i*tau/3);
      column([s*1.46,.45,c*1.46],[s*.21,4.6,c*.21],.24,.13,trim,dark);
      column([s*1.47,.43,c*1.47],[s*1.39,.78,c*1.39],.32,.29,dark,glow);
      column([s*1.3,1,c*1.3],[Math.sin((i+1)*tau/3)*.63,3,Math.cos((i+1)*tau/3)*.63],.088,.08,dark);
    }
    column([0,3.8,0],[0,4.6,0],.87,.52,dark,trim,10);
    for(let i=0;i<4;i++){
      const a=i*tau/4+.55,s=Math.sin(a),c=Math.cos(a);
      const blade=(d:number,w:number,bias=0):V=>{
        const v=d*s+w*c;
        return [d*c-w*s,4.52+.81*v+bias,.72-.59*v+bias];
      };
      column(blade(0,0),blade(2.8,.16),.1,.075,dark);
      const p=point(blade(.57,.03),dark),q=point(blade(2.76,.12),trim);
      const t=point(blade(2.56,1.07),glow),b=point(blade(.81,.31),enamel);
      batch.quad(p,q,t,b);
      column(blade(2.76,.12,.04),blade(2.56,1.07,.04),.15,.15,glow);
    }
    column([0,4.31,.46],[0,4.86,1.18],.61,.42,dark,glow,12);
  }else{
    column([0,.48,0],[0,.52,0],1.54,1.54,enamel,enamel,20);
    // Faceted crescent holding a pearl above a lavender pool.
    let previous:number[]=[];
    for(let i=0;i<=22;i++){
      const t=i/22,a=1.15+4.56*t,thickness=.038+Math.sin(t*Math.PI)*.63;
      const node=(d:number,bias:number,c:string)=>{
        const v=Math.sin(a)*d;
        return point([Math.cos(a)*d,2.45+.82*v+bias,-.57*v+bias],c);
      };
      const row=[node(2.04+thickness,0,trim),node(2.04,.58*thickness,glow),
        node(2.04-thickness,0,enamel),node(2.04,-.58*thickness,dark)];
      if(previous.length)for(let j=0;j<4;j++){
        const k=(j+1)%4;batch.quad(previous[j],row[j],row[k],previous[k]);
      }
      previous=row;
    }
    column([.36,1.77,0],[.36,2.37,0],.12,.76,trim,enamel,12);
    column([.36,2.37,0],[.36,2.85,0],.76,.64,enamel,'#ffeac4',12);
    column([.36,2.85,0],[.36,3.2,0],.64,.13,'#ffeac4','#fff9df',12);
  }
}

export function valleyScenery(r:Recipe,outpost=false){
  const {rock,leaf,bloom}=biomes[r.theme],rand=random(r.seed+330);
  const desert=r.theme==='desert',snow=r.theme==='snow',dusk=r.theme==='dusk';
  const overhead=r.mode==='sim'||r.mode==='rpg',range=desert&&r.mode==='shooter';
  const cliffs=new Paint(),stones=new Paint(),plants=new Paint(),sky=new Paint();
  // Each profile shares the same irregular ridge line, with changing
  // overhang, strata and a tilted crown. Normals point out and up.
  function outcrop(batch:Paint,x:number,y:number,z:number,w:number,h:number,d:number,
                   bands:Band[],n=7,lean=0){
    const phase=rand()*tau;
    const rim=Array.from({length:n},(_,i)=>{
      const a=phase+i*tau/n;
      return [Math.cos(a)*(.76+rand()*.32),Math.sin(a)*(.76+rand()*.32),rand()-.5,.64+rand()*.36];
    });
    let last:number[]=[];
    for(const [t,span,c] of bands){
      const row=rim.map(([u,v,j,k])=>batch.point(x+w*(u*span+t*lean),y+h*(t+j*.1*span),z+d*v*span,c,k));
      if(last.length)for(let i=0;i<n;i++){
        const j=(i+1)%n;
        batch.quad(last[i],row[i],row[j],last[j]);
      }
      last=row;
    }
    const [t,,col]=bands[bands.length-1];
    const summit=batch.point(x+t*w*lean,y+h*(t+.014),z,col);
    for(let i=0;i<n;i++)batch.face(last[i],summit,last[(i+1)%n]);
  }
  const mountain:Band[]=desert?
    [[0,1,rock[0]],[.37,.68,rock[1]],[.43,.54,rock[2]],[.57,.5,rock[1]],[.81,.47,rock[2]],[.89,.54,rock[3]],[1,.48,rock[4]]]:
    [[0,1,rock[0]],[.31,.78,rock[1]],[.57,.48,rock[2]],[.67,.41,rock[1]],[.74,.32,rock[3]],[.94,.21,rock[4]],[1,.06,rock[4]]];
  const boulder:Band[]=[[-.18,.91,rock[0]],[.55,.93,rock[1]],[.94,.57,rock[2]],[1,.43,rock[3]]];
  // A dark valley floor stops the sky showing between distant ridges
  // at the left and right edges of the orthographic view.
  if(overhead){
    cliffs.quad(cliffs.point(-64,-.6,-64,rock[0]),cliffs.point(-64,-.6,64,rock[1]),
      cliffs.point(64,-.6,64,rock[1]),cliffs.point(64,-.6,-64,rock[0]));
  }
  // Stagger the silhouettes around the horizon. Leave a low pass directly
  // ahead of spawn so the first goal reads clearly against the sky.
  for(let i=0;i<36;i++){
    const a=tau*(i+rand()*.6)/36,s=Math.sin(a),c=Math.cos(a),dist=(48+rand()*9)/Math.max(Math.abs(s),Math.abs(c));
    const height=(9+rand()**1.5*15)*(c>.94||range&&c>.66&&s>0 ? .28 : 1);
    outcrop(cliffs,s*dist,-4,-c*dist,9+rand()*10,height,10+rand()*7,mountain,10,(rand()-.5)*1.25);
  }
  // The escarpment overlaps the ground plane, well outside the playable area.
  for(let i=0;i<82;i++){
    const a=tau*i/82,s=Math.sin(a),c=Math.cos(a),d=(34+rand()*4)/Math.max(Math.abs(s),Math.abs(c));
    const size=2+rand()*4;
    outcrop(cliffs,d*s,-.7,d*c,size,(1.8+rand()*4)*(c<-.93 ? .68 : 1),size,boulder,7,.21);
  }
  // Distinctive paired spires frame the opening. Their shelves carry
  // warm strata in the canyon and veins of ice or quartz elsewhere.
  const spire:Band[]=[[0,1,rock[0]],[.19,.69,rock[1]],[.64,.5,rock[2]],[.73,.58,rock[3]],
    [.76,.69,rock[1]],[.93,.65,rock[2]],[1,.54,rock[4]]];
  for(const side of [-1,1])for(let i=0;i<3;i++){
    if(range&&side>0)continue;
    const x=side*(13+4*i),h=[6,11,8.5][i]*(side===1?.81:1);
    outcrop(cliffs,x,-.45,-35-rand()*3,desert?3.7:5.8,h,5,desert?spire:mountain,8,-side*.46);
  }
  // Wind-cut span meets the two nearest hoodoos. The underside follows
  // a deeper curve than the cap rock, exposing two bands of sandstone.
  if(desert){
    let previous:number[]=[];
    if(range)for(const x of [6,23])outcrop(cliffs,x,-1,-34,4.1,9.4,4,spire,9,x===6 ? .34 : -.35);
    for(let i=0;i<=16;i++){
      const t=i/16,x=range?5+19*t:10.8+11*t,lip=.19*Math.sin(t*tau*4);
      const scale=range?1.58:1;
      const top=(4.5+Math.sin(t*Math.PI)*3.1+lip)*scale,bottom=(.2+6.1*Math.sin(t*Math.PI)+lip)*scale;
      const row=[
        cliffs.point(x,bottom,-33,rock[0]),
        cliffs.point(x,top*.6+bottom*.4,-32.7,rock[1]),
        cliffs.point(x,top-.21,-32.65,rock[2]),
        cliffs.point(x,top,-32.9,rock[3]),
        cliffs.point(x,top,-35,rock[3]),
        cliffs.point(x,bottom,-35,rock[0])
      ];
      if(previous.length)for(let j=0;j<row.length;j++){
        const k=(j+1)%row.length;
        cliffs.quad(previous[j],row[j],row[k],previous[k]);
      }
      previous=row;
    }
  }
  // A warm rising disk in the gap between peaks gives the player a compass.
  // Its eastward offset keeps the first target and reticle unobstructed.
  const sun=new Paint(),hue=dusk?'#ffcfb4':snow?'#ffffea':'#ffe7a7';
  const centre=sun.point(-4,9,-47,'#ffffff');
  const contour=Array.from({length:40},(_,i)=>{
    const a=i*tau/40,radius=dusk?3.15:2.45;
    return sun.point(-4+Math.cos(a)*radius,9+Math.sin(a)*radius,-47,hue);
  });
  for(let i=0;i<contour.length;i++)sun.face(centre,contour[i],contour[(i+1)%contour.length]);
  // Shallow pairs of swept wings pick up the darker tones of the ridges.
  for(let i=0;i<7;i++){
    const s=.17+(i%3)*.13,x=2+i*.79,y=7+Math.sin(i*1.4)+i*.35;
    for(const side of [-1,1]){
      const c=rock[0];
      sky.quad(sky.point(x,y,-32,c),sky.point(x+s*.3*side,y+s*.51,-32,c),
        sky.point(x+s*side,y+s*.56,-32,c),sky.point(x+s*.4*side,y+s*.27,-32,c));
    }
  }
  const puffs:Band[]=[[0,.64,'#ffdcbb'],[.22,1,'#fff1dd'],[.75,.76,'#fff7f3'],[1,.26,'#ffffff']];
  if(!overhead)for(let i=0;i<10;i++){
    const a=tau*(i+.22)/10,x=Math.sin(a)*44,z=-Math.cos(a)*44,y=5+rand()*4;
    for(let j=0;j<4;j++)outcrop(sky,x+Math.cos(a)*j*2,y,z+Math.sin(a)*j*2,
      3+rand()*4,.36+rand()**2*2,2,puffs,7,.15);
  }
  // Layered, lobed shrubs break up the edge. Place taller agaves and
  // crystals outside the square so the player can always reach the pads.
  for(let i=0;i<58;i++){
    const a=i*2.4,x=Math.sin(a),z=Math.cos(a),d=(27+rand()*2)/Math.max(Math.abs(x),Math.abs(z));
    if(overhead&&Math.abs(z*d)<17)continue;
    const w=.44+rand()**2*1.36,h=.37+rand()**2*1.86;
    const leaves:Band[]=desert?[[0,.37,leaf[0]],[.63,.48,leaf[1]],[1,.29,leaf[2]]]:
      snow||dusk?[[0,.9,rock[0]],[.78,.57,rock[2]],[1,.04,bloom[0]]]:
      [[0,.66,leaf[0]],[.36,1,leaf[0]],[.74,.85,leaf[1]],[1,.31,leaf[2]]];
    for(let j=-1;j<=1;j++){
      const t=1-Math.abs(j)*.34;
      outcrop(stones,x*d+z*j*w*.7,-.06,z*d-x*j*w*.7,w*t,h*t,w*.86,leaves,6,j*.3);
    }
  }
  if(overhead){
    const pump=r.mode==='sim',side=pump?-1:1;
    const {decor}=layout(r);
    // Prefer a free opening in the existing perimeter, allowing room for
    // the footprint and for the height projected onto the orthographic view.
    const gap=(z:number)=>Math.min(...decor.map(([x,y])=>Math.hypot(side*28-x,z-y)));
    const order=pump?[-8,-3,5,-13,11]:[8,13,3,-6,-11];
    const z=order.find(y=>gap(y)>6)??order.sort((a,b)=>gap(b)-gap(a))[0];
    landmark(stones,pump,side*28,z);
    // Large silhouettes remain off the walkable square. Lower rock gardens
    // and ground cover fan in a few metres toward the nearest path.
    const crystal:Band[]=[[0,.81,rock[0]],[.7,.66,rock[1]],[1,.027,rock[3]]];
    const groups=[[side*28,z-5.2],[-side*28,pump?12:-14],[-side*28,pump?-3:0],
      [side*28,z>0?-14:15],[side*15,28],[-side*19,-28]];
    for(const [x,y] of groups){
      for(let i=0;i<18;i++){
        const t=i/17,a=i*2.4,spread=(.38+t)*2.32;
        const u=x+Math.cos(a)*spread,v=y+Math.sin(a)*spread;
        const w=(1.47-t)*(.4+rand());
        const height=Math.max(Math.abs(u),Math.abs(v))>27?(dusk?2.3:1.51):.42;
        outcrop(stones,u,-.035,v,w,w*height,.78*w,dusk?crystal:boulder,7,(rand()-.5)*.8);
      }
    }
  }
  const tracks=trails(r,256),width=extent(r).land;
  const cell=(v:number)=>Math.floor((v/width+.5)*256);
  const {pads}=layout(r);
  const clearOfGoals=(x:number,z:number,margin:number)=>
    pads.every(([px,pz])=>(x-px)**2+(z-pz)**2>margin*margin);
  const open=(x:number,z:number)=>
    (!outpost||Math.hypot(x,z)>7)&&tracks[cell(z)*256+cell(x)]<.18&&clearOfGoals(x,z,2.7);
  const chips:Band[]=[[-.1,.94,rock[1]],[.62,1,rock[2]],[1,.53,rock[3]]];
  const clusters:number[][]=range?[[-2.7,-3.6],[2.5,-5.2]]:[];
  for(let i=0;i<118;i++){
    const x=rand()*51-25.5,z=rand()*51-25.5;
    if(!open(x,z)||!clearOfGoals(x,z,4.3))continue;
    clusters.push([x,z]);
    const span=(.18+rand()**2*.55)*(overhead?1.48:1);
    for(let j=0;j<3;j++){
      const w=span*(1-.3*j),px=x+j*span*.67,pz=z+Math.sin(j*3.8)*span;
      if(open(px,pz))outcrop(stones,px,0,pz,w,w*.53,w*.72,chips,5,.16);
    }
  }
  // Low flagstones on either side of the trail, with a sprinkling of
  // small chips picked up by the light in the foreground.
  const pavers:Band[]=[[-.15,.9,rock[1]],[.46,1,rock[2]],[1,.8,rock[3]]];
  for(let i=0;i<(overhead?55:210);i++){
    const x=rand()*24-12,z=rand()*24-12;
    if(open(x,z)||Math.hypot(x,z)<1.6||!clearOfGoals(x,z,2.8))continue;
    const radius=.035+rand()**2*.17;
    outcrop(stones,x,0,z,radius,.013+radius*.14,radius*.75,pavers,6);
  }
  // Naturalistic clumps built from bent ribbons with darker roots. Keep
  // silhouette and highlights even at the low pixel-art resolution.
  for(let i=0;i<(outpost?292:overhead?670:990);i++){
    const [cx,cz]=clusters[i%clusters.length]??[0,0],d=rand()*1.6+.4;
    const x=i%5?cx+Math.sin(i*2.4)*d:(rand()*2-1)*17;
    const z=i%5?cz+Math.cos(i*2.4)*d:(rand()*2-1)*17;
    if(!open(x,z))continue;
    const h=(.14+rand()**2*.41)*(overhead?1.38:range ? .74 : 1);
    const flower=rand()<(overhead ? .058 : snow ? .09 : .23);
    for(let j=0;j<5;j++){
      const a=j*2.4+i,dx=Math.sin(a)*h,dz=Math.cos(a)*h;
      const l=.28+rand()*.74,u=1.18-l*.53;
      const left=plants.point(x+dz*.12,-.01,z-dx*.12,leaf[0]);
      const right=plants.point(x-dz*.12,-.01,z+dx*.12,leaf[0]);
      const mid=plants.point(x+dx*l*.35+dz*.08,h*u*.76,z+dz*l*.35-dx*.08,leaf[1]);
      const tip=plants.point(x+dx*l,h*u,z+dz*l,leaf[2]);
      plants.face(left,right,mid);plants.face(mid,right,tip);
    }
    if(!flower)continue;
    const petal=bloom[i%5===0?2:i%4===0?1:0],height=h*1.08;
    const centre=plants.point(x,height,z,'#ffca48');
    plants.quad(plants.point(x-.013,.05,z,leaf[0]),plants.point(x+.013,.05,z,leaf[0]),
      plants.point(x+.009,height,z,leaf[1]),plants.point(x-.009,height,z,leaf[1]));
    for(let j=0;j<5;j++){
      const a=j*tau/5+i,dx=Math.cos(a)*.15,dz=Math.sin(a)*.15;
      const l=plants.point(x+dx*.6+dz*.37,height+.028,z+dz*.6-dx*.37,petal);
      const t=plants.point(x+dx,height+.055,z+dz,petal);
      const b=plants.point(x+dx*.6-dz*.37,height+.028,z+dz*.6+dx*.37,petal);
      plants.quad(centre,b,t,l);
    }
  }
  // Distant, collectible-like lights stay out of the playable square.
  if(!overhead&&(dusk||snow)){
    for(let i=0;i<24;i++){
      const a=rand()*tau,d=29/Math.max(Math.abs(Math.sin(a)),Math.abs(Math.cos(a)));
      const x=Math.sin(a)*d,z=Math.cos(a)*d,y=.6+rand()*4,w=.025+rand()*.06;
      const colour=i%2?bloom[0]:bloom[1];
      sky.quad(sky.point(x-w,y,z,colour),sky.point(x,y-w*2,z,colour),
        sky.point(x+w,y,z,colour),sky.point(x,y+w*2,z,colour));
    }
  }
  const group=new T.Group();group.name='Valley';
  cliffs.finish('Ridgelines',group);stones.finish('Outcrops',group);
  plants.finish('Understory',group,true);sky.finish('Cloud banks',group,true);
  sun.finish('Daybreak',group,false,true);
  return group;
}
