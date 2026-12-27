import * as T from 'three';
import {palettes,type Recipe} from './foundation';

// Expedition set. Local Y is up, the two pilots travel toward -Z. Each
// silhouette is lofted through rings of varying width, depth and offset.
type Point=[number,number,number];
type Ring=[height:number,width:number,depth?:number,x?:number,z?:number];
type Finish='Pigment'|'Brass'|'Beacon';
const tau=2*Math.PI;
const v=(p:Point)=>new T.Vector3(...p);
const polar=(a:number,r:number,y:number):Point=>[Math.sin(a)*r,y,Math.cos(a)*r];
const mix=(a:string,b:string,f:number)=>'#'+new T.Color(a).lerp(new T.Color(b),f).getHexString();

function loft(rings:Ring[],steps:number,square=1){
  const positions:number[]=[],indices:number[]=[];
  const signed=(n:number)=>Math.sign(n)*Math.pow(Math.abs(n),square);
  for(const [y,w,d=w,x=0,z=0] of rings){
    for(let i=0;i<steps;i++){
      const angle=i*tau/steps;
      positions.push(x+w*signed(Math.sin(angle)),y,z+d*signed(Math.cos(angle)));
    }
  }
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<steps;i++){
    const a=j*steps+i,b=j*steps+(i+1)%steps;
    indices.push(a,b,a+steps,b,b+steps,a+steps);
  }
  // Copy the rim for a crisp seam between the cap and the sides.
  for(const top of [false,true]){
    const offset=top?(rings.length-1)*steps*3:0,first=positions.length/3;
    positions.push(...positions.slice(offset,offset+steps*3));
    for(let i=1;i<steps-1;i++){
      if(top)indices.push(first,first+i,first+i+1);
      else indices.push(first,first+i+1,first+i);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);return g;
}

export function sculpt(r:Recipe,name:string):T.Group{
  const [,,,dark,gold,accent,light]=palettes[r.theme];
  const ink='#172336',leather='#783f32',copper='#ce753c',brass='#f9ba5d',aqua='#84fdf7';
  const shadow=mix(dark,ink,.66),milk=mix(light,'#fffcec',.5),paint=mix(accent,ink,.48);
  // Merge by finish. Per-vertex tints survive the GLB export, keeping repeated
  // landmarks to at most three draw calls even with painted trims and rivets.
  const batches=new Map<Finish,{p:number[];c:number[];n:number[];i:number[]}>();
  // Trigonometry in different JS engines leaves tiny signed residues on
  // axis-aligned normals. Canonical zero keeps stock GLB hashes portable.
  const component=(n:number)=>Math.abs(n)<1e-12?0:n;
  function add(g:T.BufferGeometry,color:string,at:Point,finish:Finish='Pigment'){
    let batch=batches.get(finish);
    if(!batch){
      batch={p:[],c:[],n:[],i:[]};batches.set(finish,batch);
    }
    const start=batch.p.length/3,c=new T.Color(color);
    if(!g.hasAttribute('normal'))g.computeVertexNormals();
    const p=g.getAttribute('position'),n=g.getAttribute('normal');
    for(let i=0;i<p.count;i++){
      batch.p.push(p.getX(i)+at[0],p.getY(i)+at[1],p.getZ(i)+at[2]);
      batch.n.push(component(n.getX(i)),component(n.getY(i)),component(n.getZ(i)));
      batch.c.push(c.r,c.g,c.b);
    }
    const index=g.getIndex();
    for(let i=0;i<(index?.count??p.count);i++)batch.i.push(start+(index?index.getX(i):i));
    g.dispose();
  }
  function shell(color:string,rows:Ring[],steps=12,square=1,finish:Finish='Pigment'){
    add(loft(rows,steps,square),color,[0,0,0],finish);
  }
  function bar(color:string,a:Point,b:Point,width:number,end=width,finish:Finish='Pigment',steps=8){
    const axis=v(b).sub(v(a));
    const g=new T.CylinderGeometry(end,width,axis.length(),steps);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    add(g,color,v(a).lerp(v(b),.5).toArray(),finish);
  }
  function hoop(color:string,at:Point,radius:number,wire:number,axis:'x'|'y'|'z'='y',finish:Finish='Brass',tilt=0){
    const g=new T.TorusGeometry(radius,wire,5,24);
    if(axis==='y')g.rotateX(Math.PI/2);
    if(axis==='x')g.rotateY(Math.PI/2);
    g.rotateZ(tilt);add(g,color,at,finish);
  }
  function lens(color:string,at:Point,w:number,h:number,d:number,finish:Finish='Pigment'){
    add(new T.SphereGeometry(1,14,8).scale(w,h,d),color,at,finish);
  }
  function flare(at:Point,width:number,height:number,color=gold){
    add(new T.OctahedronGeometry(1).scale(width,height,width),color,at,'Beacon');
  }

  if(name==='Scout'){
    // A little trail warden in a storm hood, with a travelling cloak, rolled
    // sleeping mat, leather satchel and two listening fins.
    for(const s of [-1,1]){
      const x=s*.155;
      shell(ink,[[0,.127,.19,x,-.046],[.065,.14,.2,x,-.05],[.15,.126,.16,x,-.024],[.23,.102,.11,x]],10,.65);
      shell(copper,[[.055,.142,.204,x,-.05],[.085,.14,.2,x,-.05]],10,.65,'Brass');
      bar(dark,[x,.17,0],[x*.74,.63,0],.109,.139);
      bar(leather,[x,.18,0],[x,.29,0],.129,.136);
      shell(accent,[[.625,.092,.1,s*.426,-.043],[.92,.13,.14,s*.367],[1.033,.08,.125,s*.311]]);
      bar(brass,[s*.424,.62,-.04],[s*.416,.68,-.03],.112,.11,'Brass');
      lens(ink,[s*.435,.561,-.049],.103,.121,.114);
    }
    shell(paint,[[.426,.353,.259],[.56,.306,.23],[.82,.276,.193],[1.02,.331,.224],[1.104,.217,.166]],16,.8);
    shell(leather,[[.601,.307,.242],[.686,.297,.225]],16,.8);
    bar(brass,[0,.646,-.219],[0,.646,-.25],.084,.075,'Brass',6);
    shell(accent,[[.398,.31,.081,-.071,.298],[.51,.391,.103,-.04,.243],[.92,.297,.163,0,.149],[1.125,.248,.178,0,.075]]);
    shell(milk,[[.408,.323,.086,-.071,.298],[.443,.36,.095,-.065,.279]]);
    shell(leather,[[.64,.198,.047,0,.381],[.699,.242,.087,0,.381],[.954,.241,.096,0,.337],[.995,.215,.08,0,.335]],12,.54);
    shell(copper,[[.798,.221,.047,0,.436],[.84,.247,.054,0,.429],[.968,.24,.08,0,.364]],12,.54);
    bar(brass,[0,.812,.463],[0,.812,.498],.054,.054,'Brass',6);
    bar(milk,[-.298,.994,.356],[.298,.994,.356],.078);
    for(const x of [-.193,.193])bar(leather,[x-.024,.994,.356],[x+.024,.994,.356],.086);
    shell(gold,[[.991,.387,.29],[1.087,.413,.33],[1.172,.338,.306]],16);
    shell(accent,[[1.07,.276,.272],[1.166,.419,.385],[1.43,.468,.415],[1.605,.357,.342],[1.701,.102,.139]],20,.82);
    lens(ink,[0,1.341,-.261],.396,.269,.208);
    for(const s of [-1,1]){
      shell(paint,[[1.45,.139,.139,s*.276],[1.598,.1,.086,s*.34],[1.8,.008,.009,s*.43,.076]],7);
      bar(brass,[s*.417,1.3,0],[s*.482,1.3,0],.134,.106,'Brass',10);
      bar(brass,[s*.416,.872,.058],[s*.41,.929,.06],.083,.072,'Brass');
      lens(aqua,[s*.141,1.334,-.456],.039,.074,.022,'Beacon');
      lens(milk,[s*.126,1.368,-.47],.017,.019,.013,'Beacon');
    }
    // Compass and a windblown scarf with an embroidered cream edge.
    bar(leather,[.218,1.04,-.161],[0,.861,-.211],.041,.044);
    bar(leather,[0,.861,-.211],[-.207,.686,-.18],.044,.041);
    bar(brass,[0,.861,-.199],[0,.861,-.243],.094,.094,'Brass',8);
    bar(ink,[0,.861,-.242],[0,.861,-.249],.071,.071);
    flare([0,.861,-.249],.029,.053,aqua);
    shell(gold,[[.742,.064,.018,-.629,.223],[.794,.11,.026,-.561,.193],[.946,.086,.051,-.44,.096],[1.101,.096,.079,-.291,.084]],7,.71);
    shell(milk,[[.797,.111,.029,-.561,.191],[.835,.104,.034,-.53,.169]],7,.71);
    // Curved stripe across the back of the hood and an enamel insignia.
    for(const s of [-1,1])bar(milk,[0,1.324,.41],[s*.153,1.433,.394],.025,.019);
    flare([0,1.421,.424],.056,.078);
  }else if(name==='Rover'){
    // Beetle survey car. A rakish bonnet, contrast wheel arch flares,
    // tread blocks, twin headlights and a gimballed periscope.
    shell(ink,[[.214,.361,.544],[.391,.453,.619],[.565,.437,.62]],12,.54);
    shell(accent,[[.37,.442,.633],[.477,.482,.667],[.637,.467,.617],[.782,.342,.441,0,.08],[.83,.25,.334,0,.125]],16,.58);
    shell(milk,[[.518,.485,.664],[.572,.482,.65]],16,.58);
    for(const s of [-1,1]){
      for(const z of [-.397,.382]){
        const x=s*.52;
        bar(ink,[.374*s,.324,z],[.66*s,.324,z],.302,.3,'Pigment',16);
        for(let j=0;j<14;j++){
          const angle=tau*j/14;
          const g=loft([[-.014,.115,.045],[.014,.106,.037]],6,.7);
          g.rotateX(angle);add(g,'#384352',[x,.31+.296*Math.cos(angle),z+.296*Math.sin(angle)]);
        }
        bar(brass,[.646*s,.324,z],[.69*s,.324,z],.19,.161,'Brass',10);
        bar(dark,[.682*s,.324,z],[.707*s,.324,z],.114,.105);
        bar(light,[.706*s,.324,z],[.731*s,.324,z],.057,.05,'Pigment',6);
      }
      lens(gold,[.262*s,.54,-.647],.083,.062,.042,'Beacon');
      lens(paint,[s*.28,.542,.627],.125,.093,.063);
      lens('#ff6752',[s*.28,.552,.683],.079,.035,.023,'Beacon');
      bar(brass,[s*.228,.731,.38],[s*.239,1.02,.382],.029,.03,'Brass');
      bar(dark,[s*.192,.414,-.663],[s*.281,.414,-.654],.037);
      bar(milk,[s*.222,.599,-.606],[s*.236,.74,-.391],.031);
      bar(brass,[s*.23,.539,.624],[s*.23,.868,.593],.026,.025,'Brass');
    }
    bar(ink,[-.195,.463,-.667],[.195,.463,-.667],.037);
    bar(milk,[-.304,.921,.473],[.304,.921,.473],.132,.132,'Pigment',14);
    for(const x of [-.226,.226])bar(leather,[x-.028,.921,.473],[x+.028,.921,.473],.14,.14);
    for(let i=-2;i<=2;i++)bar(ink,[.049*i,.442,.67],[.049*i,.563,.654],.016);
    shell(dark,[[.766,.294,.29,0,.113],[.87,.265,.246,0,.113],[.916,.177,.161,0,.114]]);
    bar(ink,[0,.87,.114],[0,1.269,-.126],.116,.098);
    bar(brass,[0,.973,.055],[0,1.18,-.072],.119,.114,'Brass');
    shell(milk,[[1.122,.266,.137,0,-.11],[1.225,.39,.209,0,-.11],[1.467,.373,.202,0,-.11],[1.53,.258,.137,0,-.11]],16,.63);
    for(const s of [-1,1]){
      bar(ink,[s*.162,1.326,-.267],[s*.162,1.326,-.363],.151,.159,'Pigment',16);
      hoop(brass,[s*.162,1.326,-.361],.133,.016,'z');
      lens(aqua,[s*.162,1.326,-.357],.081,.081,.018,'Beacon');
      lens(milk,[s*.162-.031,1.367,-.37],.024,.023,.01,'Beacon');
    }
    bar(ink,[.219,1.444,-.07],[.33,1.75,.01],.018,.009);
    flare([.33,1.746,.01],.04,.054);
    bar(accent,[0,1.327,.075],[0,1.327,.122],.135,.112,'Pigment',6);
    flare([0,1.327,.126],.058,.079);
  }else if(name==='Pine'){
    // Swept, overlapping fans of needles with a crooked leader and exposed roots.
    // Each tier consists of individual branches with a lifted terminal bud.
    const bark=r.theme==='snow'?'#574159':'#703832';
    const leaves={
      snow:['#1e4655','#427b7f','#99bfcc','#e6f7ff'],
      dusk:['#322950','#634679','#9f6697','#da91ae'],
      desert:['#2b4e4d','#46866f','#aac25f','#ebd982'],
      forest:['#13484a','#1c7252','#5f9e50','#acd65f']
    }[r.theme];
    shell(bark,[[0,.245],[.25,.155,.155,-.035],[1.18,.107,.103,.065],[2.38,.046,.039,-.018]],7);
    for(let i=0;i<5;i++)bar(bark,polar(tau*i/5,.421,.044),[0,.421,0],.042,.106,'Pigment',5);
    for(let j=0;j<6;j++){
      const count=9-j,y=.584+j*.341,w=.932-.108*j;
      for(let i=0;i<count;i++){
        const a=i*tau/count+j*1.95;
        const k=w*(1+.126*Math.sin(i*53+j*31)),drop=.122*Math.sin(19*i+7*j);
        const rows:Ring[]=[
          [0,.03,.042,0,k*.87],[.123,.302*k,.312*k,0,k*.655],
          [.355,.318*k,.38*k,0,k*.406],[.646,.078*k,.125*k,0,k*.098]
        ];
        const branch=loft(rows,5);
        const p=branch.getAttribute('position');
        for(let n=0;n<p.count;n++){
          const f=p.getZ(n)/k;
          p.setY(n,p.getY(n)+(drop-.107)*f+.47*Math.max(0,f-.68));
        }
        const shade=mix(leaves[j<2?0:1],leaves[j<3?2:3],.11+.099*j+.105*Math.cos(a*5));
        branch.rotateY(a);
        add(branch.toNonIndexed(),shade,[.058*Math.cos(j*1.4),y,0]);
        branch.dispose();
        if(r.theme==='snow'||(i+j*3)%4===0){
          const tip=loft([[.245,.206*k,.173*k,0,k*.661],[.304,.263*k,.228*k,0,k*.601],[.577,.054*k,.103*k,0,k*.256]],5);
          tip.rotateY(a);add(tip,leaves[3],[.058*Math.cos(j*1.4),y+drop*.65,0]);
        }
      }
    }
    shell(leaves[2],[[2.289,.231],[2.58,.181,.173,.048],[2.813,.082,.092,.028]],7);
    shell(leaves[3],[[2.676,.141,.142,.049],[2.829,.097,.079,.013],[3,.006,.008,-.084]],6);
  }else if(name==='Tower'){
    // A hilltop signal house. The masonry leans inward below a swept canopy
    // and the lantern is visible on approach from any direction.
    const plaster=mix(light,'#c68b6d',.34);
    shell(shadow,[[0,.717],[.157,.688],[.211,.612],[.993,.497],[1.54,.446]],8);
    shell(plaster,[[.24,.643],[.299,.662],[1.43,.472],[1.61,.479]],8);
    shell(copper,[[.214,.665],[.293,.674]],8,1,'Brass');
    shell(paint,[[1.456,.49],[1.585,.651],[1.62,.668]],8);
    shell(accent,[[1.615,.704],[1.67,.637],[1.786,.421]],8);
    shell(dark,[[1.77,.454],[1.994,.371],[2.23,.48]],8);
    shell(gold,[[1.834,.426],[2.163,.437]],8,1,'Beacon');
    for(let i=0;i<8;i++){
      const a=tau*(i+.5)/8;
      bar(leather,polar(a,.443,1.777),polar(a,.47,2.217),.043,.037,'Pigment',5);
      bar(leather,polar(a,.615,.27),polar(a,.423,1.538),.034,.041,'Pigment',5);
      const opening=loft([[.723,.088,.055,0,.543],[1.066,.077,.044,0,.485],[1.181,.012,.032,0,.461]],6,.7);
      opening.rotateY(a);add(opening,dark,[0,0,0]);
      bar(gold,polar(a,.587,.81),polar(a,.532,1.069),.031,.02,'Beacon',5);
      bar(brass,polar(a,.753,2.195),polar(a,.464,2.333),.018,.015,'Brass',5);
      bar(brass,polar(a,.464,2.333),polar(a,.103,2.737),.015,.013,'Brass',5);
    }
    shell(brass,[[2.136,.569],[2.183,.787],[2.22,.786]],8,1,'Brass');
    shell(accent,[[2.218,.792],[2.303,.522],[2.561,.245],[2.772,.09]],8);
    shell(copper,[[2.697,.143],[2.788,.078],[2.925,.024]],8,1,'Brass');
    flare([0,2.92,0],.059,.08);
    // A covered entrance, threshold and fanlight break up the lower wall.
    shell(leather,[[.02,.206,.077,0,-.641],[.528,.176,.081,0,-.569],[.694,.019,.068,0,-.548]],8,.59);
    shell(ink,[[.012,.153,.056,0,-.679],[.512,.129,.054,0,-.611],[.63,.017,.055,0,-.593]],8,.59);
    bar(gold,[0,.458,-.652],[0,.458,-.697],.068,.061,'Beacon',6);
    shell(plaster,[[0,.29,.128,0,-.758],[.074,.283,.114,0,-.758]],8,.58);
    shell(accent,[[.686,.321,.203,0,-.622],[.725,.326,.205,0,-.622],[.863,.063,.075,0,-.527]],8,.75);
    const sail=loft([[2.707,.013,.027,.24],[2.801,.22,.04,.2],[2.901,.103,.035,.114]],5,.56);
    add(sail,paint,[0,0,0]);
  }else if(name==='Crystal'||name==='Relic'){
    const relic=name==='Relic';
    shell(shadow,[[0,.348],[.062,.401],[.105,.397],[.17,.259]],10);
    hoop(brass,[0,.103,0],.368,.019);
    hoop(gold,[0,.175,0],.238,.018,'y','Beacon');
    for(let i=0;i<6;i++){
      const a=tau*i/6;
      bar(brass,polar(a,.378,.111),polar(a,.244,.205),.022,.014,'Brass',5);
    }
    // Asymmetric quartz cluster, cut into differently tinted flat facets.
    function shard(x:number,z:number,y:number,h:number,w:number,lean:number,base:string){
      const crown=loft([[0,w*.21],[h*.319,w],[h*.71,w*.86,w*.88,lean*.65],[h,.003,.003,lean,-.042]],5);
      const facets=crown.toNonIndexed();
      crown.dispose();
      const p=facets.getAttribute('position');
      for(let i=0;i<p.count;i+=3){
        const tri=new T.BufferGeometry();
        tri.setAttribute('position',new T.Float32BufferAttribute(p.array.slice(i*3,i*3+9),3));
        const color=i<30?mix(base,accent,.53):i<60?
          mix(shadow,base,.18+.76*Math.sin(i)**2):mix(base,milk,.36+.56*Math.sin(i)**2);
        add(tri,color,[x,y,z],'Beacon');
      }
      facets.dispose();
    }
    if(relic){
      hoop(accent,[0,.59,0],.373,.037,'z','Pigment');
      hoop(brass,[0,.59,0],.302,.023,'x','Brass',.62);
      hoop(gold,[0,.59,0],.32,.009,'y','Beacon',-.63);
      shard(0,0,.342,.504,.183,0,gold);
      for(const s of [-1,1])flare([s*.371,.59,0],.077,.113);
    }else{
      shard(-.051,0,.205,.795,.21,.099,gold);
      shard(.136,.017,.178,.489,.134,.158,mix(gold,light,.18));
      shard(-.128,.035,.171,.314,.114,-.145,mix(gold,accent,.42));
      for(const s of [-1,1])flare([s*.311,.712+s*.11,0],.027,.07,milk);
    }
  }else if(name==='Pad'||name==='Dock'){
    const dock=name==='Dock';
    shell(ink,[[0,.772],[.05,.845],[.143,.845],[.207,.723]],12);
    shell(dark,[[.185,.735],[.211,.704],[.219,.623]],12);
    hoop(brass,[0,.148,0],.812,.026);
    hoop(gold,[0,.224,0],.586,.022,'y','Beacon');
    shell(shadow,[[.218,.549],[.23,.501]],12);
    for(let i=0;i<8;i++){
      const a=tau*i/8;
      const key=loft([[.165,.106,.099,0,.693],[.233,.106,.098,0,.696],[.268,.064,.067,0,.683]],6,.63);
      key.rotateY(a);add(key,i%2?paint:accent,[0,0,0]);
      bar(light,polar(a,.625,.272),polar(a,.732,.272),.017,.017);
    }
    if(dock){
      for(const s of [-1,1]){
        shell(accent,[[0,.132,.222,.775*s],[.31,.151,.182,.777*s],[.758,.088,.122,.84*s],[.925,.109,.136,.851*s]],8,.69);
        shell(milk,[[.732,.113,.146,.839*s],[.79,.106,.143,.84*s]],8,.69);
        bar(gold,[.852*s,.9,0],[.852*s,1,0],.088,.079,'Beacon');
        for(const face of [-1,1]){
          bar(shadow,[.812*s,.298,.17*face],[.834*s,.651,.137*face],.045,.036);
          bar(gold,[.815*s,.322,.211*face],[.831*s,.627,.167*face],.015,.013,'Beacon');
        }
        for(const z of [-.267,0,.267])bar(gold,[s*.217,.25,z+.096],[0,.25,z-.018],.029,.029,'Beacon');
      }
    }else{
      for(let i=0;i<4;i++){
        const a=tau*i/4;
        for(const s of [-1,1])bar(gold,polar(a,.442,.25),polar(a+s*.78,.147,.25),.033,.033,'Beacon');
      }
      flare([0,.372,0],.11,.145);
    }
  }else if(name==='Target'||name==='Drone'){
    // Duel props face both the editor camera (-Z) and the shooter (+Z).
    const drone=name==='Drone';
    if(drone){
      for(const s of [-1,1]){
        const body=loft([[.478,.154,.124,.292*s],[.625,.314,.185,.358*s,.009],[.69,.198,.119,.357*s]],8);
        add(body,accent,[0,0,0]);
        hoop(shadow,[s*.658,.699,0],.236,.045);
        hoop(gold,[s*.658,.74,0],.227,.011,'y','Beacon');
        bar(brass,[s*.658,.631,0],[s*.658,.752,0],.079,.038,'Brass');
        for(let i=0;i<3;i++){
          const a=i*tau/3;
          bar(milk,[s*.658,.712,0],[s*.658+.177*Math.sin(a),.714,.177*Math.cos(a)],.027,.018);
        }
        bar(ink,[.168*s,.437,0],[.332*s,.256,-.019],.045,.028);
        bar(brass,[.332*s,.255,-.111],[.332*s,.255,.083],.037,.03,'Brass');
        bar(accent,[.134*s,.761,0],[.228*s,.979,-.025],.063,.012);
        lens(aqua,[.228*s,.979,-.025],.021,.021,.021,'Beacon');
      }
      lens(shadow,[0,.557,0],.354,.267,.311);
      for(const s of [-1,1]){
        hoop(brass,[0,.551,.236*s],.182,.031,'z');
        lens(gold,[0,.551,.273*s],.121,.125,.066,'Beacon');
        lens(milk,[-.042,.596,.33*s],.033,.033,.015,'Beacon');
      }
    }else{
      for(const s of [-1,1]){
        bar(leather,[s*.324,.033,0],[s*.181,.393,0],.032,.051);
        bar(shadow,[s*.322,0,0],[s*.322,.061,0],.061,.058);
        bar(brass,[s*.373,.537,0],[s*.501,.537,0],.066,.046,'Brass');
        const fin=loft([[.323,.019,.058,s*.372],[.503,.111,.056,s*.482],[.798,.023,.041,s*.601]],6);
        add(fin,accent,[0,0,0]);
        bar(brass,[s*.401,.293,0],[s*.579,.738,0],.018,.013,'Brass');
        bar(ink,[s*.482,.531,-.071],[s*.482,.531,.071],.059,.059,'Pigment',6);
        bar(gold,[s*.482,.531,-.074],[s*.482,.531,.074],.033,.033,'Beacon',6);
      }
      for(const [i,c] of [ink,brass,accent,milk,paint,gold].entries()){
        const d=.049+i*.013;
        bar(c,[0,.54,-d],[0,.54,d],.46-i*.074,.46-i*.074,i===5?'Beacon':'Pigment',24);
      }
      for(let i=0;i<8;i++){
        const a=tau*i/8;
        if(i%2===0)for(const side of [-1,1]){
          const marker=loft([[-.053,.034,.012],[.037,.014,.012],[.067,.004,.01]],5).rotateZ(a);
          add(marker,ink,[-.304*Math.sin(a),.54+.304*Math.cos(a),side*.078]);
        }
        bar(light,[.429*Math.cos(a),.54+.429*Math.sin(a),-.053],[.429*Math.cos(a),.54+.429*Math.sin(a),.053],.013);
      }
    }
  }else throw Error('Unknown expedition model');
  const group=new T.Group();group.name=name;
  for(const [finish,buffers] of batches){
    const geometry=new T.BufferGeometry();
    for(const [attr,values] of [['position',buffers.p],['normal',buffers.n],['color',buffers.c]] as const){
      geometry.setAttribute(attr,new T.Float32BufferAttribute(values,3));
    }
    geometry.setIndex(buffers.i);
    const material=new T.MeshStandardMaterial({vertexColors:true,roughness:finish==='Pigment'?.76:.32,
      metalness:finish==='Brass'?.41:.02,emissive:finish==='Beacon'?gold:0,emissiveIntensity:.34});
    material.name=name+' '+finish;
    const mesh=new T.Mesh(geometry,material);mesh.name=material.name;group.add(mesh);
  }
  return group;
}
