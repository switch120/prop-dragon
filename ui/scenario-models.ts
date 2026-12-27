import {grade} from './scenario-palette';
import * as T from 'three';
import type {Recipe} from './foundation';

type Point=[number,number,number];
type Surface='Paint'|'Metal'|'Light';
type Batch={positions:number[];normals:number[];colors:number[];indices:number[]};
const pi=Math.PI,tau=pi*2,sides=[-1,1];
const ink='#172235',milk='#fff4d6',gold='#ffb435',red='#e33738',wood='#793939',cyan='#57fff6';
const around=(radius:number,y:number,a:number):Point=>[radius*Math.sin(a),y,radius*Math.cos(a)];
const vector=(p:Point)=>new T.Vector3(...p);
const heights:Record<string,number>={
  Biplane:1.8,Windmill:3,Hoop:1,Tugboat:1.8,Lighthouse:3,Buoy:1,
  Courier:1.8,Posthouse:3,Neighbor:1,Wisp:1.8,Shrine:3,Kitten:1,
  Ranger:1.8,Blossom:3,Beetle:1,Bot:1.8,Reactor:3,Core:1
};

// Bake the tiny details into shared vertex-colored surfaces. Clones of a
// landmark share at most three geometries and require no texture lookups.
function workshop(name:string,r:Recipe){
  const tone=grade(r);
  const batches=new Map<Surface,Batch>();
  let bottom=Infinity,top=-Infinity;
  const clean=(n:number)=>Math.abs(n)<1e-12?0:n;
  function add(g:T.BufferGeometry,color:string,p:Point,finish:Surface='Paint',rotation?:Point){
    if(rotation)g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation,'YXZ')));
    if(!batches.has(finish))batches.set(finish,{positions:[],normals:[],colors:[],indices:[]});
    const b=batches.get(finish)!,start=b.positions.length/3,tint=new T.Color(tone(parseInt(color.slice(1),16)));
    // The villagers share the courier's construction but look toward the
    // overhead camera (+Z), like the kittens in the other rescue scene.
    g.translate(...p);
    if(name==='Neighbor')g.scale(-1,1,-1);
    const pos=g.getAttribute('position'),normal=g.getAttribute('normal'),index=g.getIndex();
    for(let i=0;i<pos.count;i++){
      const y=pos.getY(i);
      bottom=Math.min(bottom,y);top=Math.max(top,y);
      b.positions.push(clean(pos.getX(i)),y,clean(pos.getZ(i)));
      b.normals.push(clean(normal.getX(i)),clean(normal.getY(i)),clean(normal.getZ(i)));
      b.colors.push(tint.r,tint.g,tint.b);
    }
    for(let i=0;i<(index?.count??pos.count);i++)b.indices.push(start+(index?index.getX(i):i));
    g.dispose();
  }
  function oval(c:string,p:Point,w:number,h:number,d:number,rotation?:Point,f?:Surface){
    add(new T.SphereGeometry(1,12,8).scale(w,h,d),c,p,f,rotation);
  }
  function block(c:string,p:Point,w:number,h:number,d:number,rotation?:Point,f?:Surface){
    add(new T.BoxGeometry(w,h,d),c,p,f,rotation);
  }
  function rod(c:string,a:Point,b:Point,r:number,end=r,f?:Surface,n=8){
    const axis=vector(b).sub(vector(a));
    const g=new T.CylinderGeometry(end,r,axis.length(),n);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    add(g,c,vector(a).lerp(vector(b),.5).toArray(),f);
  }
  function tier(c:string,y:number,h:number,r:number,end=r,n=12,f?:Surface){
    rod(c,[0,y,0],[0,y+h,0],r,end,f,n);
  }
  function ring(c:string,p:Point,r:number,w:number,rotation:Point=[pi/2,0,0],f:Surface='Metal'){
    add(new T.TorusGeometry(r,w,6,24),c,p,f,rotation);
  }
  function gem(c:string,p:Point,w:number,h:number,d=w,rotation?:Point,f:Surface='Light'){
    add(new T.OctahedronGeometry(1).scale(w,h,d),c,p,f,rotation);
  }
  function finish(glow:string){
    const group=new T.Group(),k=heights[name]/(top-bottom);
    group.name=name;
    for(const [surface,b] of batches){
      const g=new T.BufferGeometry();
      for(let i=0;i<b.positions.length;i++)b.positions[i]=(b.positions[i]-(i%3===1?bottom:0))*k;
      g.setAttribute('position',new T.Float32BufferAttribute(b.positions,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(b.normals,3));
      g.setAttribute('color',new T.Float32BufferAttribute(b.colors,3));
      g.setIndex(b.indices);
      const m=new T.MeshStandardMaterial({vertexColors:true,roughness:surface==='Paint'?.75:.34,
        metalness:surface==='Metal'?.39:.02,emissive:surface==='Light'?glow:0,emissiveIntensity:.43});
      m.name=name+' '+surface;
      const mesh=new T.Mesh(g,m);mesh.name=m.name;group.add(mesh);
    }
    return group;
  }
  return {oval,block,rod,tier,ring,gem,finish};
}
type Kit=ReturnType<typeof workshop>;

function flight(name:string,{oval,block,rod,tier,ring,gem}:Kit){
  if(name==='Biplane'){
    // High visibility racing livery, fabric wings and a leather flying cap.
    oval(red,[0,.74,.12],.38,.36,1.39);
    rod(ink,[0,.76,-1.19],[0,.76,-.84],.35,.4,'Metal',16);
    for(const z of [-1.18,-.92])ring(gold,[0,.76,z],z<-1?.35:.385,.031,[0,0,0]);
    for(const s of sides){
      oval(wood,[s*.23,.76+s*.38,-1.265],.091,.45,.042,[0,0,-.54]);
      oval(gold,[s*.411,.76+s*.686,-1.267],.062,.085,.043,[0,0,-.54]);
      rod(ink,[s*.15,.63,-.37],[s*.42,.2,-.54],.045);
      rod(ink,[s*.33,.2,-.54],[s*.49,.2,-.54],.2,.2,'Paint',14);
      rod(gold,[s*.49,.2,-.54],[s*.51,.2,-.54],.098,.074,'Metal');
      for(const y of [.59,1.42]){
        const z=y>1?-.56:-.38;
        oval(red,[s*.94,y,z],1.18,.079,.446);
        block(red,[s*.85,y,z],1.73,.12,.75);
        for(const x of [1.44,1.66])block(milk,[s*x,y,z],.099,.137,.763);
        oval(gold,[s*1.931,y,z],.184,.068,.254);
      }
      for(const z of [-.67,-.11]){
        rod(ink,[s*1.27,.61,z],[s*1.24,1.42,z-.15],.031);
        rod(ink,[s*.22,.97,z],[s*.51,1.41,z-.15],.027);
      }
      rod(milk,[s*.38,.63,-.21],[s*1.24,1.4,-.23],.011);
      rod(milk,[s*1.27,.63,-.21],[s*.52,1.4,-.23],.011);
    }
    oval(gold,[0,.76,-1.26],.157,.157,.18,undefined,'Metal');
    oval(ink,[0,1.014,.231],.265,.074,.36);
    oval(wood,[0,1.16,.24],.21,.218,.192);
    rod(gold,[0,1.19,.24],[0,1.234,.24],.214);
    for(const s of sides)oval('#79d6ef',[.093*s,1.21,.072],.087,.074,.04);
    oval(red,[0,.769,1.129],.905,.055,.322);
    oval(milk,[0,.779,1.246],.772,.057,.194);
    oval(red,[0,.988,1.25],.064,.418,.277,[-.39,0,0]);
    for(const s of sides)oval(milk,[s*.061,1.137,1.31],.018,.122,.115);
  }else if(name==='Windmill'){
    tier(wood,0,.19,.74,.72);
    tier('#ffdaa2',.18,1.65,.697,.428);
    for(const y of [.24,.89,1.59])tier('#ae4c30',y,.075,.76-y*.16,.75-y*.16);
    tier(wood,1.78,.16,.466,.636);
    tier(red,1.94,.639,.66,.077);
    tier(gold,2.57,.17,.115,.012);
    for(let i=0;i<8;i++){
      const a=i*pi/4;
      block(wood,around(.592,.52,a),.22,.475,.212,[0,a,0]);
      block(gold,around(.689,.567,a),.139,.25,.046,[0,a,0],'Light');
      block(wood,around(.515,1.285,a),.132,.273,.083,[0,a,0]);
    }
    rod(wood,[0,1.78,.36],[0,1.78,.917],.103);
    for(let i=0;i<4;i++){
      const a=.566+i*pi/2,s=Math.sin(a),c=Math.cos(a);
      const sail=(r:number,x:number,z:number):Point=>[r*s+x*c,1.78+r*c-x*s,z];
      block(milk,sail(.833,.107,.766),.297,1.013,.078,[0,0,-a]);
      block(wood,sail(.702,-.061,.813),.069,1.412,.094,[0,0,-a]);
      for(const r of [.41,.65,.89,1.13,1.281])block(r>1?red:'#c18955',sail(r,.099,.817),.313,r>1?.089:.037,.039,[0,0,-a]);
    }
    oval(gold,[0,1.78,.925],.19,.19,.117,undefined,'Metal');
  }else{
    ring(red,[0,.5,0],.421,.052,[0,0,0],'Paint');
    ring(gold,[0,.5,0],.371,.013,[0,0,0],'Light');
    for(let i=0;i<12;i++){
      const a=i*pi/6,x=Math.sin(a),y=Math.cos(a);
      block(i%3?milk:gold,[x*.424,.5+y*.424,0],.08,.11,.094,[0,0,-a]);
      if(i%3===0)gem('#fff883',[x*.469,.5+y*.469,0],.042,.064,.04,[0,0,-a]);
    }
    for(const s of sides)for(let j=0;j<3;j++){
      const w=.28-j*.062;
      block(j===1?red:gold,[s*(.448+w/2),.49-j*.065,0],w,.059,.046,[0,0,s*.17]);
    }
  }
}

function coast(name:string,{oval,block,rod,tier,ring}:Kit){
  const navy='#163258',teal='#118999',orange='#ff7032';
  if(name==='Tugboat'){
    // A deep keel, flared bow, brass wheelhouse and tire fenders.
    for(const [c,y,w,h,d] of [[navy,.274,.692,.36,1.263],[red,.443,.721,.257,1.302],
      [navy,.533,.757,.182,1.336],['#d68e43',.648,.69,.09,1.21]] as const)oval(c,[0,y,0],w,h,d);
    block(milk,[0,.834,-.209],.975,.407,1.026);
    block(teal,[0,1.124,-.23],.933,.307,.941);
    for(const s of sides){
      for(const n of [-1,0,1]){
        block(navy,[n*.276,1.129,s*.47-.23],.223,.206,.028);
        block(navy,[s*.464,1.129,n*.271-.23],.028,.206,.216);
        const x=(n===0?.72:.632)*s,z=n*.601;
        ring(ink,[x,.428,z],.173,.054,[0,pi/2-n*s*.27,0],'Paint');
        rod(milk,[x,.564,z],[x*.86,.679,z*.9],.028);
      }
      rod(gold,[s*.43,1.233,.174],[s*.43,1.456,.174],.029);
      oval(gold,[s*.43,1.463,.174],.079,.075,.079,undefined,'Light');
      block(milk,[s*.45,.734,.734],.093,.177,.092);
      rod(ink,[s*.57,.81,.737],[s*.35,.81,.737],.044);
    }
    block(red,[0,1.3,-.23],1.112,.111,1.116);
    rod(navy,[0,.69,.558],[0,1.637,.661],.171,.202);
    for(const [y,c] of [[1.36,milk],[1.488,orange],[1.61,ink]] as const)
      rod(c,[0,y,.49+y*.105],[0,y+.118,.505+y*.105],.21,.21,'Paint',12);
    rod(gold,[0,1.37,-.413],[0,1.9,-.413],.025);
    for(const s of sides)rod(gold,[0,1.61,-.403],[s*.249,1.61,-.403],.022);
    ring(orange,[0,.484,1.298],.204,.057,[0,0,0],'Paint');
    for(let j=0;j<4;j++){
      const a=j*pi/2;
      block(milk,[Math.sin(a)*.204,.484+Math.cos(a)*.204,1.302],.078,.115,.114,[0,0,-a]);
    }
  }else if(name==='Lighthouse'){
    tier(navy,0,.153,.62,.583);
    for(let j=0;j<5;j++)tier(j%2?red:milk,.15+j*.36,.36,.515-.049*j,.466-.049*j);
    tier(navy,1.941,.111,.353,.52);
    tier(teal,2.051,.062,.523);
    tier('#ffdf62',2.095,.45,.289,.289,12,'Light');
    ring(gold,[0,2.32,0],.494,.023);
    for(let j=0;j<8;j++){
      const a=j*pi/4;
      rod(ink,around(.49,2.077,a),around(.49,2.315,a),.017);
      rod(navy,around(.295,2.096,a),around(.295,2.57,a),.029);
      if(j%2===0){
        block(teal,around(.472,.413,a),.239,.54,.118,[0,a,0]);
        block(gold,around(.534,.531,a),.106,.144,.029,[0,a,0],'Light');
        for(const y of [.954,1.637]){
          oval(navy,around(.551-.137*y,y,a),.075,.129,.067,[0,a,0]);
          oval('#8bdada',around(.606-.137*y,y,a),.043,.077,.021,[0,a,0]);
        }
      }
    }
    tier(navy,2.538,.077,.391,.432);
    tier(red,2.614,.279,.439,.048);
    tier(gold,2.893,.114,.066,.024);
  }else{
    oval(orange,[0,.219,0],.452,.212,.452);
    tier(milk,.165,.128,.47,.462);
    ring(navy,[0,.162,0],.464,.03);
    tier(red,.344,.356,.239,.119);
    tier(milk,.461,.106,.218,.185);
    tier(navy,.687,.043,.21);
    tier('#fff981',.73,.203,.123,.098,8,'Light');
    tier(red,.925,.074,.156,.048);
    for(const s of sides){
      rod(navy,[s*.276,.297,0],[s*.154,.69,0],.025);
      rod(navy,[0,.699,s*.132],[0,.944,s*.132],.018);
    }
  }
}

function village(name:string,{oval,block,rod,tier,ring,gem}:Kit){
  const moss='#1b6553',jam='#b43142',apricot='#ffbf86';
  if(name==='Posthouse'){
    // Gabled village sorting office. Striped porch, chimney and envelope seal.
    block(wood,[0,.17,0],2,.34,1.72);
    block('#f2b16b',[0,.95,0],1.88,1.389,1.58);
    block('#f1a552',[0,1.518,0],1.299,1.299,1.56,[0,0,pi/4]);
    for(const s of sides){
      block(wood,[s*.852,.972,0],.143,1.45,1.723);
      block(wood,[0,.312,s*.818],1.952,.125,.091);
      block(wood,[0,1.542,s*.818],1.952,.146,.091);
      block(moss,[0,.727,s*.814],.446,1.03,.126);
      block(gold,[0,.838,s*.893],.28,.074,.034);
      for(const x of [-.55,.55]){
        block(wood,[x,.906,s*.843],.354,.514,.104);
        block('#ffdc61',[x,.906,s*.897],.277,.423,.03,undefined,'Light');
        block(wood,[x,.89,s*.937],.313,.037,.055);
      }
      for(let j=-2;j<=2;j++)block(j%2?jam:milk,[j*.144,1.354,s*.98],.144,.107,.487,[s*.266,0,0]);
      for(const z of [-.333,.333]){
        block(wood,[s*.943,.976,z],.054,.644,.416);
        block('#ffdc61',[s*.974,.976,z],.034,.528,.311,undefined,'Light');
        block(moss,[s*.991,.98,z],.044,.046,.333);
      }
      block(milk,[0,1.884,s*.821],.583,.362,.061);
      for(const k of sides)rod(jam,[k*.286,2.034,s*.86],[0,1.843,s*.86],.027);
      oval(red,[0,1.847,s*.886],.061,.064,.027);
      block(wood,[s*.565,2.003,0],1.619,.133,2.044,[0,0,-s*pi/4]);
      for(let j=0;j<5;j++)block(j%2?'#bd3f25':'#db5832',[s*(.148+j*.208),2.584-j*.208,0],.38,.119,2.059,[0,0,-s*.72]);
    }
    rod(moss,[0,2.728,-1.071],[0,2.728,1.071],.112);
    block(wood,[-.72,2.418,-.388],.331,.911,.325);
    block('#cb6245',[-.72,2.882,-.388],.436,.154,.427);
    return;
  }
  const courier=name==='Courier',coat=courier?moss:jam,skin=courier?'#bb7051':apricot;
  for(const s of sides){
    oval(wood,[s*.149,.134,-.058],.135,.139,.212);
    rod(ink,[s*.147,.155,0],[s*.122,.554,0],.111,.122);
    rod(coat,[s*.256,.947,0],[s*.416,.646,-.11],.14,.094);
    oval(skin,[s*.419,.6,-.121],.103,.108,.101);
  }
  tier(coat,.42,.632,.361,.266);
  tier(gold,.473,.056,.362,.354);
  tier(courier?red:moss,.966,.143,.347,.338);
  oval(skin,[0,1.326,0],.434,.382,.407);
  oval(courier?wood:'#f6ddc4',[0,1.379,.119],.454,.367,.333);
  for(const s of sides){
    oval(skin,[s*.425,1.293,0],.087,.117,.093);
    oval(ink,[s*.151,1.308,-.386],.042,.067,.034);
    oval(milk,[s*.139,1.337,-.411],.012,.018,.009);
    oval('#ec7a68',[s*.25,1.211,-.316],.081,.044,.024,[0,-s*.569,0]);
    if(!courier)ring(wood,[s*.149,1.291,-.412],.123,.015,[0,0,0]);
  }
  oval('#df8463',[0,1.231,-.402],.048,.039,.043);
  if(courier){
    oval(ink,[0,1.534,-.312],.418,.043,.316);
    oval(coat,[0,1.637,0],.513,.204,.484,[0,0,-.081]);
    tier(ink,1.507,.085,.464,.47);
    gem(gold,[0,1.623,-.476],.093,.108,.035);
    rod(wood,[-.246,.99,-.178],[0,.786,-.315],.046);
    rod(wood,[0,.786,-.315],[.244,.581,-.242],.046);
    oval(gold,[0,.786,-.352],.067,.065,.019,undefined,'Metal');
    block(wood,[0,.75,.32],.633,.455,.242);
    block('#b95c32',[0,.829,.453],.645,.253,.056);
    block(milk,[0,.841,.493],.324,.188,.039);
    for(const s of sides)rod(jam,[.159*s,.921,.519],[0,.82,.519],.014);
    for(let i=-1;i<=1;i++)block(milk,[i*.117,1.018,.326+i*.029],.193,.157,.025,[0,0,-i*.236]);
  }else{
    oval(milk,[0,1.154,-.348],.252,.097,.079);
    oval(jam,[.028,1.625,.006],.488,.254,.454,[0,0,.094]);
    tier('#f7833c',1.485,.119,.465);
    oval(gold,[.04,1.896,0],.123,.121,.119);
    for(const s of sides)oval('#ffdf72',[s*.078,1.638,.462],.063,.112,.027,[0,0,-s*.608]);
    oval(moss,[0,.833,.284],.34,.196,.085);
    for(let j=0;j<3;j++)oval(gold,[0,.618+j*.122,-.329+j*.018],.033,.033,.026);
  }
}

function moon(name:string,{oval,block,rod,tier,ring,gem}:Kit){
  const violet='#563695',plum='#34255e',peach='#ff91af',mist='#b8ffff';
  if(name==='Wisp'){
    // A tapering comet with a pearl mask and twin trails of stardust.
    oval('#48cfdf',[0,1,0],.511,.544,.46);
    oval(mist,[0,1.082,-.066],.481,.468,.46);
    rod('#48cfdf',[0,.854,.069],[-.122,.349,.245],.406,.151,'Paint',12);
    rod('#5684ec',[-.122,.349,.245],[.114,.045,.492],.151,.009);
    oval(plum,[0,1.024,-.391],.353,.279,.169);
    for(const s of sides){
      oval(cyan,[s*.134,1.04,-.543],.051,.099,.025,undefined,'Light');
      oval(mist,[s*.534,1.143,.184],.11,.313,.155,[.491,0,-s*.916]);
      oval('#6999ff',[s*.476,.906,.192],.092,.219,.134,[.628,0,-s*1.17]);
      for(let i=0;i<3;i++)gem(i%2?milk:cyan,[s*(.418-i*.095),.663-i*.212,.389+i*.21],.065-i*.011,.095-i*.015);
    }
    ring(gold,[0,1.716,0],.354,.034);
    gem('#fff996',[0,1.709,-.332],.096,.182);
    gem(milk,[0,1.122,.433],.174,.278,.058);
    gem(violet,[0,1.122,.49],.091,.15,.025,undefined,'Paint');
  }else if(name==='Shrine'){
    tier(plum,0,.164,1.146,1.063,8);
    tier(violet,.164,.13,.977,.921,8);
    for(const s of sides){
      const x=s*.687;
      rod(plum,[x,.286,0],[x,.632,0],.205,.167);
      rod('#ba426b',[x,.614,0],[x,2.371,0],.123,.107);
      for(const y of [.639,1.846,2.224])rod(gold,[x,y,0],[x,y+.071,0],.155,.15,'Metal');
      for(const z of sides){
        rod(gold,[x,1.831,.115*z],[0,1.571,.115*z],.023);
        gem(peach,[x*.65,1.581,.135*z],.082,.174,.048);
      }
      block(plum,[s*.591,2.455,0],1.28,.213,.81,[0,0,s*.173]);
      block('#7f5bc8',[s*.59,2.602,0],1.321,.142,.586,[0,0,s*.206]);
      rod(gold,[s*1.074,2.474,0],[s*1.334,2.947,0],.107,.009);
      for(const z of sides){
        rod(plum,[x,.206,z*.486],[x,.569,z*.486],.112,.079);
        oval(peach,[x,.684,z*.486],.141,.195,.14,undefined,'Light');
        rod(plum,[x,.841,z*.486],[x,1,z*.486],.187,.026);
      }
    }
    block('#be4875',[0,1.984,0],2.131,.153,.213);
    ring(gold,[0,1.083,0],.426,.045,[0,0,0]);
    gem(cyan,[0,1.083,0],.205,.359,.206);
    gem(gold,[0,2.243,.151],.126,.223,.053);
  }else{
    // The turned head, looped tail and bell read from the overhead camera.
    oval(milk,[0,.36,-.098],.343,.345,.354);
    oval(milk,[0,.653,.093],.441,.32,.337);
    for(const s of sides){
      oval('#ffac60',[s*.178,.105,.149],.122,.103,.161);
      rod(s===1?'#ff973c':milk,[s*.262,.795,.082],[s*.344,1.092,.044],.166,.014,'Paint',5);
      gem(peach,[s*.305,.909,.213],.059,.112,.035,undefined,'Paint');
      oval(ink,[s*.155,.675,.406],.056,.075,.032);
      oval(milk,[s*.138,.705,.429],.018,.022,.013);
      for(const y of [.548,.605])rod(wood,[s*.194,y,.367],[s*.497,y+(y-.581)*1.4,.379],.009,.006);
    }
    oval('#ff9d44',[.165,.847,.229],.173,.106,.136,[0,0,-.488]);
    oval(peach,[0,.595,.434],.042,.032,.025);
    for(const s of sides)rod(wood,[0,.564,.418],[s*.047,.552,.408],.009);
    ring(violet,[0,.399,.057],.31,.05);
    oval(gold,[0,.336,.404],.083,.088,.081,undefined,'Metal');
    const tail:Point[]=[[.219,.213,-.153],[.463,.176,-.264],[.579,.314,-.285],[.6,.569,-.257],[.52,.682,-.255]];
    for(let j=1;j<tail.length;j++){
      rod(j===4?milk:'#ef802d',tail[j-1],tail[j],.073);
      oval(j===4?milk:'#ef802d',tail[j],.078,.079,.078);
    }
  }
}

function garden(name:string,{oval,rod,tier,ring,gem}:Kit){
  const leaf='#188654',lime='#99d634',coral='#f64667',marigold='#ffca33';
  if(name==='Blossom'){
    const stem:Point[]=[[0,0,0],[.161,.861,.141],[-.149,1.667,.122],[0,2.233,0]];
    for(let j=1;j<stem.length;j++)rod(leaf,stem[j-1],stem[j],.092,.081);
    for(const s of sides){
      oval(leaf,[s*.496,.539,.029],.713,.147,.338,[0,0,s*.443]);
      oval(lime,[s*.517,.631,.037],.591,.094,.146,[0,0,s*.443]);
      oval(leaf,[s*.423,1.163,.12],.584,.093,.254,[0,0,s*.667]);
    }
    for(let j=0;j<9;j++){
      const a=tau*j/9,x=Math.sin(a),y=Math.cos(a);
      oval(j%2?'#fc6697':coral,[x*.605,2.204+y*.56,-y*.221],.273,.548,.154,[-.361,0,-a]);
      oval('#ffab72',[x*.454,2.204+y*.424,.127-y*.156],.169,.324,.078,[-.361,0,-a]);
      oval(gold,[x*.216,2.27+y*.198,.344-y*.073],.063,.063,.059);
    }
    oval(marigold,[0,2.244,.163],.402,.408,.219,[-.361,0,0]);
    oval('#9d5738',[0,2.305,.368],.176,.176,.071,[-.361,0,0]);
  }else if(name==='Ranger'){
    // Acorn helmet, leaf pauldrons and a brass nectar sprayer.
    tier(leaf,.39,.673,.351,.251);
    tier(wood,.536,.101,.353,.339);
    tier(lime,.907,.172,.309,.377);
    for(const s of sides){
      oval(wood,[s*.152,.118,-.056],.139,.121,.214);
      rod(ink,[s*.148,.144,0],[s*.125,.542,0],.113,.128);
      rod(leaf,[s*.26,.939,0],[s*.427,.693,-.148],.137,.109);
      oval(lime,[s*.358,.95,0],.235,.111,.189,[0,0,-s*.482]);
      oval(wood,[s*.429,.656,-.161],.119,.122,.125);
      rod(gold,[s*.156,.532,.306],[s*.156,.973,.306],.138);
      oval(ink,[s*.154,.99,.306],.124,.074,.124);
    }
    oval('#c57633',[0,1.309,0],.419,.374,.398);
    oval(ink,[0,1.285,-.289],.362,.223,.177);
    for(const s of sides)oval(marigold,[s*.133,1.291,-.451],.043,.082,.021,undefined,'Light');
    oval(wood,[0,1.591,0],.489,.243,.471);
    ring('#a6532e',[0,1.508,0],.463,.058);
    for(let i=0;i<10;i++)oval('#a55a32',around(.387,1.681,i*pi/5),.105,.088,.098);
    rod(wood,[0,1.747,0],[.071,1.963,0],.074,.044);
    oval(lime,[-.104,1.896,0],.215,.046,.11,[0,0,-.339]);
    rod(ink,[.427,.696,-.201],[.427,.696,-.612],.092,.133);
    rod(gold,[.427,.696,-.583],[.427,.696,-.664],.149,.142,'Metal');
    rod(ink,[.427,.696,-.668],[.427,.696,-.679],.094);
  }else{
    // Six legs, split spotted elytra and bright antenna tips.
    oval(ink,[0,.443,.009],.479,.318,.458);
    for(const s of sides){
      for(let j=-1;j<=1;j++){
        const knee:Point=[s*(.694-.079*Math.abs(j)),.319,j*.368];
        const foot:Point=[s*(.764-.07*Math.abs(j)),.055,j*.491];
        rod(ink,[s*.261,.347,j*.167],knee,.057,.047);
        rod(ink,knee,foot,.054,.031);
        oval(gold,foot,.087,.056,.068);
      }
      oval(red,[s*.256,.566,-.109],.291,.321,.439,[.12,0,s*.264]);
      for(const z of [-.304,-.065,.141])oval(ink,[s*(z<-.1?.306:.331),z<-.1?.806:.844,z],.077,.039,.074);
      oval(milk,[s*.172,.503,.412],.123,.145,.082);
      oval(ink,[s*.17,.496,.472],.065,.084,.043);
      oval(milk,[s*.17-.014,.541,.508],.022,.023,.015);
      rod(ink,[s*.129,.615,.339],[s*.336,.937,.421],.027,.018);
      oval(marigold,[s*.336,.937,.421],.066,.071,.061,undefined,'Light');
    }
    oval(ink,[0,.498,.308],.318,.231,.193);
    gem(marigold,[0,.367,.468],.062,.051,.044);
  }
}

function energy(name:string,{oval,block,rod,tier,ring,gem}:Kit){
  const steel='#4f5485',alloy='#b4cae8',orchid='#de28dd',plasma='#7afefd';
  if(name==='Bot'){
    // Splayed feet, armored gauntlets, a single optic and a backpack turbine.
    for(const s of sides){
      block(ink,[s*.209,.123,-.09],.336,.247,.527);
      block(alloy,[s*.209,.174,-.219],.361,.165,.293);
      block(cyan,[s*.209,.184,-.368],.242,.053,.027,undefined,'Light');
      rod(steel,[s*.212,.193,0],[s*.159,.623,0],.129,.159,'Metal');
      rod(ink,[s*.229,.946,0],[s*.513,.671,-.126],.127);
      block(alloy,[s*.438,.991,0],.328,.289,.52,[0,0,-s*.229]);
      block(orchid,[s*.459,.988,-.264],.228,.114,.048,[0,0,-s*.229]);
      rod(ink,[s*.541,.714,-.003],[s*.541,.623,-.462],.168,.154,'Metal');
      rod(cyan,[s*.541,.64,-.379],[s*.541,.632,-.416],.164,.16,'Light');
      block(steel,[s*.361,1.426,0],.136,.336,.341);
      block(orchid,[s*.379,1.677,.064],.074,.349,.12,[.416,0,-s*.167]);
    }
    tier(ink,.474,.447,.274,.337,8);
    tier(alloy,.762,.379,.316,.402,8,'Metal');
    block(alloy,[0,1.409,0],.667,.49,.557);
    block(ink,[0,1.392,-.274],.673,.263,.076);
    rod(steel,[0,1.384,-.296],[0,1.384,-.393],.172,.161);
    oval(plasma,[0,1.384,-.394],.114,.114,.056,undefined,'Light');
    block(steel,[0,.922,.312],.583,.532,.273);
    ring(cyan,[0,.931,.463],.187,.025,[0,0,0],'Light');
    for(let j=-1;j<=1;j++)block(ink,[0,.928+j*.064,.472],.198,.029,.051);
  }else if(name==='Reactor'){
    tier(ink,0,.217,1.006,.919,8);
    tier(steel,.214,.239,.918,.691,8,'Metal');
    tier(orchid,.389,.071,.793,.777,8);
    tier(ink,.46,1.895,.641,.429,8);
    tier(cyan,.642,1.314,.578,.542,8,'Light');
    for(let j=0;j<8;j++){
      const a=j*pi/4;
      block(steel,around(.679,1.338,a),.311,1.923,.288,[.027,a,0],'Metal');
      block(ink,around(.784,1.412,a),.218,1.886,.149,[.027,a,0]);
      block(j%2?orchid:plasma,around(.861,1.343,a),.064,1.312,.058,[.027,a,0],j%2?'Paint':'Light');
      rod(alloy,around(.889,.153,a),around(.769,.66,a),.129,.084);
      rod(steel,around(.693,2.212,a),around(.531,2.701,a),.156,.063);
    }
    tier(steel,2.169,.213,.869,.737,8);
    ring(plasma,[0,2.38,0],.706,.044,undefined,'Light');
    tier(ink,2.393,.099,.712,.656,8);
    gem(cyan,[0,2.616,0],.393,.512);
    ring(orchid,[0,2.737,0],.605,.029);
  }else{
    // Two tilted gyroscopes frame the floating power cell from either side.
    ring(steel,[0,.502,0],.437,.06,[0,0,0]);
    ring(plasma,[0,.502,0],.398,.023,[0,0,0],'Light');
    ring(orchid,[0,.502,0],.456,.027,[.975,0,.763],'Paint');
    ring(orchid,[0,.502,0],.456,.027,[-.975,0,-.763],'Paint');
    gem('#21bbec',[0,.502,0],.302,.348,.292,[0,.61,0]);
    for(const s of sides)gem(milk,[0,.502,s*.24],.098,.166,.085);
    for(let j=0;j<6;j++){
      const a=tau*j/6;
      const p:Point=[Math.sin(a)*.457,.502+Math.cos(a)*.457,0];
      block(ink,p,.194,.119,.213,[0,0,-a]);
      for(const s of sides)block(alloy,[p[0],p[1],s*.115],.121,.046,.027,[0,0,-a],'Metal');
    }
  }
}

// Names are unique across all scenario kits. Ordinary catalog swaps continue
// to the standard sculptor without creating empty meshes.
export function scenarioModel(r:Recipe,name:string):T.Group|undefined{
  if(!Object.hasOwn(heights,name))return undefined;
  const kit=workshop(name,r);
  switch(name){
    case 'Biplane':case 'Windmill':case 'Hoop':flight(name,kit);return kit.finish(gold);
    case 'Tugboat':case 'Lighthouse':case 'Buoy':coast(name,kit);return kit.finish('#ffe766');
    case 'Courier':case 'Posthouse':case 'Neighbor':village(name,kit);return kit.finish(gold);
    case 'Wisp':case 'Shrine':case 'Kitten':moon(name,kit);return kit.finish('#b1faff');
    case 'Ranger':case 'Blossom':case 'Beetle':garden(name,kit);return kit.finish(gold);
    case 'Bot':case 'Reactor':case 'Core':energy(name,kit);return kit.finish(cyan);
    default:return undefined;
  }
}
