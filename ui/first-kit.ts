import type {Part,Ornament} from './action-plan';
import type {Recipe} from './foundation';

// Art directions use metres relative to the level, the traveling pilot,
// its wake, or the camera. All coordinates are shared by Studio and Godot.
type Layer='set'|'wake'|'driver'|'tool'|'pulse';
type Piece=Ornament<Layer>;
export function firstKit(r:Recipe){
  const game=r.scenario!,pieces:Piece[]=[];
  const ink='1e223b',brass='c47432',milk='#fff2c3',aqua='#65fff6',fire='#ffb63b';
  const sides=[-1,1];
  function add(layer:Layer,shape:Part[1],x:number,y:number,z:number,w:number,h:number,d:number,tint:string,
               rz=0,ry=0,rx=0,alpha=1){
    pieces.push([layer,shape,x,y,z,w,h,d,tint,rz,ry,rx,alpha]);
  }
  function ring(layer:Layer,x:number,y:number,z:number,r:number,d:number,tint:string,alpha=1){
    add(layer,'ring',x,y,z,r,r,d,tint,0,0,-Math.PI/2,alpha);
  }
  // Tapered splashes and dust puffs originate behind the moving actor.
  function spray(color:string,base:number,length:number,y:number,spread:number,size:number){
    for(const s of sides)for(let i=0;i<6;i++){
      const t=i/6,b=size*(1-t);
      add('wake','bead',s*(base+spread*t),y+b*(i%2)*.23,length*(.26+t),b,b*.48,b*1.5,color,0,s*.28,0,.84-t*.6);
    }
  }
  const over=r.mode==='rpg'||r.mode==='sim';
  if(over){
    const lotus=game==='lotus',boat=game==='harbor',wisp=game==='spirit';
    const water=boat||lotus||wisp;
    // A porcelain compass rose under the player separates their silhouette
    // from the chart. Don't reuse the circular gold objective marker.
    const scale=boat?2.6:2;
    const paint=water?'#92fff3':game==='post'?'#ffefac':'#8dffff';
    add('driver','bead',0,.057,0,scale*1.62,.1,scale*1.62,'#151831',0,0,0,.38);
    for(const s of sides){
      add('driver','jewel',s*scale*.88,.13,0,.68,.16,.45,ink);
      add('driver','jewel',s*scale*.88,.19,0,.48,.14,.26,paint);
      add('driver','box',s*scale*.64,.12,-scale*.55,.85,.09,.12,paint,0,-s*.78);
    }
    if(boat){
      spray('#f1fffe',1.04,5.08,.16,1.61,.86);
      // Only the gaps between piers get rocks. Leave all four docks clear.
      for(const s of sides)for(const [offset,z] of [[.3,-15],[0,-1.5],[1.3,-.6],[.4,13]]){
        const x=s*(25.2+offset);
        add('set','bead',x,.03,z,2.65,.17,1.62,'#8bffff',0,.56*s,0,.65);
        add('set','jewel',x,.18,z,1.83,1.11,1.24,'61848b',0,.53*s);
        add('set','jewel',x-.66,.13,z+.39,.92,.75,.81,'3e7b8a');
      }
      for(let i=0;i<7;i++)for(const s of sides)
        add('set','bead',s*(2.4+i*.27),.07,-3-i*1.8,.34,.09,.74,'#b2fff9',0,s*.14,0,.68);
    }else if(lotus||wisp){
      if(lotus){
        ring('wake',0,.06,1.9,1.42,.058,'#aafcf2',.84);
        ring('wake',0,.08,3.1,.92,.054,'#aafcf2',.56);
      }else{
        for(let i=0;i<8;i++)add('wake','jewel',(i%2?1:-1)*(.34+.11*i),1.2-i*.1,.81+.52*i,.52-i*.04,.9-i*.08,.44-i*.035,i%3?aqua:'#ffb4ff');
      }
      // Water lanterns at the shrine or pearl-tipped petals round the lotus.
      for(const s of sides)for(let i=0;i<(wisp?4:3);i++){
        // The flower clusters leave the dotted trails to the tadpoles visible.
        const x=s*(wisp?4.45+1.16*i:[4.55,6.48,5.88][i]);
        const z=wisp?-2.6+i*1.81:[.12,-.48,1.35][i];
        if(wisp){
          add('set','box',x,.15,z,.95,.23,.95,ink,0,.68);
          add('set','bead',x,.66,z,.72,.99,.72,i%2?'#ff94bb':'#ffd28a');
          for(const y of [.23,1.11])add('set','box',x,y,z,.59,.13,.59,brass,0,.68);
        }else{
          add('set','bead',x,.11,z,1.18,.16,1.62,'23665b',0,s*.82);
          for(const a of [-1,0,1])add('set','bead',x+.21*a,.39,z,.32,.68,.32,'#ffa9d3',-.85*a);
          add('set','bead',x,.69,z,.28,.23,.28,fire);
        }
      }
    }else{
      spray('#ffc977',.63,3,.16,.5,.55);
      if(game==='post'){
        // Leave the roads out of the sorting house clear on both sides.
        for(const s of sides){
          const x=s*5.24;
          add('set','box',x,.54,.54,1.94,.23,.16,'f8d8a3');
          for(const t of [-1,0,1]){
            const a=x+t*.83;
            add('set','box',a,.51,.54,.25,.96,.28,'d69965');
            add('set','jewel',a,1.08,.54,.45,.41,.46,milk);
            add('set','bead',a,.45,1.28,.98,.84,1,'496442');
            add('set','bead',a,.94,1.28,.4,.35,.4,t?'#f67543':'#ffcf4b');
          }
        }
      }else{
        // Campsite panels sit off the red dirt approach paths.
        for(const s of sides)for(const i of [0,1]){
          const x=s*(7.7+i*2.63),z=-6.54;
          if(!i){
            add('set','box',x,.7,z+2.1,1.67,1.4,1.33,'814027');
            add('set','box',x,1.39,z+2.1,1.86,.27,1.48,'e49934');
            add('set','box',x,1.55,z+2.1,1.31,.11,.76,ink);
            for(const shift of [-.36,0,.36])add('set','box',x+shift,1.64,z+2.1,.15,.13,.45,aqua);
          }
          add('set','box',x,.49,z,.3,1,.3,brass);
          add('set','box',x,1,z,2.45,.18,3.04,'293048',0,0,.32);
          for(let j=-1;j<=1;j++)for(const k of sides)
            add('set','box',x+.57*k,1.13-j*.29,z+.85*j,1.06,.06,.8,j===1?'336993':'447faa',0,0,.32);
          for(const edge of sides)add('set','box',x+1.18*edge,1.1,z,.11,.19,3.1,'e49934',0,0,.32);
        }
      }
    }
  }else if(game==='rally'||game==='trail'){
    const trail=game==='trail',z=trail?30:-5.9;
    spray(trail?'#ffc170':'#ffe596',.62,1.84,.19,.27,.38);
    for(const s of sides){
      const x=s*(trail?2.64:3.6);
      // The canyon start and the ferry landing each have a distinct standard.
      add('set','box',x,1.51,z,.17,3.15,.17,trail?'603840':ink);
      add('set','jewel',x,3.19,z,.4,.69,.4,fire);
      add('set','box',x+s*.62,2.89,z,1.48,.11,.13,brass);
      if(trail){
        add('set','box',x+s*.64,1.88,z,1.03,1.94,.07,'12606b');
        for(const edge of sides)add('set','box',x+s*.64+edge*.47,1.88,z+.04,.032,1.81,.03,'#40c4c8');
        for(const i of [1.02,2.73])add('set','box',x+s*.64,i,z+.05,1,.09,.05,fire);
        add('set','jewel',x+s*.64,1.94,z+.06,.72,1.2,.09,milk);
        add('set','jewel',x+s*.64,1.94,z+.12,.4,.78,.08,'#d77a29');
        add('set','bead',x+s*.64,1.94,z+.19,.17,.4,.08,milk);
      }else{
        for(let j=0;j<5;j++)for(let i=0;i<3;i++)
          add('set','box',x+s*(.3+i*.35),2.67-j*.35,z,.353,.353,.06,(j+i)%2?ink:milk);
        add('set','box',x+s*.65,.82,z,1.05,.18,.08,'c14425');
        for(let i=0;i<6;i++)add('set','box',s*2.13,.025,-2-i*.72,.17,.04,.41,i%2?milk:'ac331d');
      }
    }
    if(trail){
      // Pendulum lamp on the explorer's mast.
      add('driver','box',.51,1.35,.48,.038,.83,.038,ink);
      add('driver','box',.64,1.77,.48,.32,.055,.055,brass);
      for(const y of [1.28,1.67])add('driver','box',.76,y,.48,.28,.078,.29,ink);
      add('driver','bead',.76,1.47,.48,.23,.42,.23,'#ffdc73');
    }
  }else if(game==='airmail'){
    for(const s of sides){
      // Wingtip streamers and silk signal balloons.
      for(let i=0;i<6;i++)add('wake','bead',s*(2.03+.032*i),1.43-i*.018,.26+i*.34,.12-i*.012,.064,.62,'#faffff',0,0,0,.8-i*.11);
      const x=s===1?6.1:-7.85,z=s===1?-11:-13;
      add('set','bead',x,8,z,2.1,2.57,2.1,s===1?'c2462d':'257477');
      for(const h of [-.32,.32])ring('set',x,8+h,z,1.0,.094,milk);
      add('set','box',x,5.97,z,.67,.58,.63,'a86a46');
      for(const edge of sides)add('set','box',x+.25*edge,6.51,z,.05,.73,.05,ink);
    }
  }else{
    // Near-field instruments in first person give the player visible agency.
    // They ride with the camera, leaving both the aim line and floor clear.
    const garden=game==='swarm',orbital=game==='umbra';
    const body=garden?'337a58':orbital?'e7ddcb':'29395f',lit=garden?'#ffe05b':orbital?'#ff7629':aqua;
    add('tool','bead',0,0,-.025,.11,.117,.183,body);
    // A gauntlet under the wrist instrument anchors it to the lower edge.
    add('tool','bead',0,-.09,.038,.11,.17,.12,ink);
    add('tool','bead',-.029,-.102,.047,.071,.16,.111,body);
    for(let i=0;i<3;i++)
      add('tool','bead',-.039,-.042-i*.015,-.004,.041,.025,.08,i===1?brass:ink);
    // Luminescent ribs, a stepped casing and a sapphire-edged rear dial.
    add('tool','bead',0,.045,-.017,.061,.049,.14,ink);
    for(let i=0;i<5;i++)
      add('tool','box',0,.068,-.05+i*.015,.032,.004,.008,i%2?lit:milk);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      add('tool','bead',Math.sin(a)*.042,Math.cos(a)*.042,.066,.008,.008,.008,i%3?ink:milk);
    }
    for(const s of sides){
      add('tool','bead',s*.042,-.002,-.022,.039,.083,.139,ink);
      for(let i=0;i<3;i++)add('tool','box',s*.053,.034,-.044+i*.021,.015,.009,.009,lit,-s*.62);
    }
    for(const z of [-.076,.019]){
      add('tool','ring',0,0,z,.055,.055,.008,ink);
      add('tool','ring',0,0,z+.006,.062,.062,.0027,lit);
    }
    add('tool','ring',0,0,.055,.05,.05,.009,brass);
    add('tool','bead',0,0,.059,.093,.093,.032,ink);
    add('tool','ring',0,0,.076,.03,.03,.0027,lit);
    for(const s of sides)add('tool','bead',s*.018,0,.08,.006,.006,.007,milk);
    add('tool','jewel',0,0,.082,.029,.044,.009,lit);
    if(garden)for(let i=0;i<9;i++){
      const a=i*2*Math.PI/9;
      add('tool','bead',.061*Math.sin(a),.061*Math.cos(a),-.058,.028,.062,.02,i%2?'ffc133':'f07a28',-a);
    }
    if(orbital)for(const s of sides)add('tool','box',s*.027,.054,.014,.019,.034,.088,body,-s*.41);
    add('pulse','bead',0,0,-.145,.077,.075,.211,milk);
    for(const s of sides)for(const t of sides)
      add('pulse','jewel',s*.05,t*.05,-.208,.026,.028,.157,lit,0,-s*.50,t*.4);
  }
  return {game,pieces};
}
