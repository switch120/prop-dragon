import type {Recipe} from './foundation';

// Clockwork Canopy. Keep the same physical dimensions for the browser canvas
// and imported Godot textures. All paths use local coordinates and solid inks.
const outline='#272039',cream='#fff7cb',brass='#ffbb33',copper='#b25932';
const tones={
  forest:{sky:'#70beae',far:'#deb788',leaf:'#437f71',shade:'#204955',wing:'#13b7a7',petal:'#ff7951'},
  snow:{sky:'#89bdde',far:'#c2b6ab',leaf:'#598fa0',shade:'#2d435f',wing:'#50c9ff',petal:'#fcc8ac'},
  desert:{sky:'#f09a7e',far:'#dc9e74',leaf:'#7d8e67',shade:'#49384c',wing:'#47dcbe',petal:'#ffb62f'},
  dusk:{sky:'#9982c0',far:'#c59292',leaf:'#606895',shade:'#3b3158',wing:'#af9aff',petal:'#ff95a1'}
};
const svg=(w:number,h:number,body:string)=>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const path=(color:string,d:string)=>`<path fill="${color}" d="${d}"/>`;
const circle=(color:string,x:number,y:number,r:number)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const group=(transform:string,body:string)=>`<g transform="${transform}">${body}</g>`;
const at=(x:number,y:number,scale:number,body:string)=>group(`translate(${x} ${y}) scale(${scale})`,body);
const repeat=(count:number,draw:(i:number)=>string)=>Array.from({length:count},(_,i)=>draw(i)).join('');

export function scenarioSprite(r:Recipe,name:string):string|undefined{
  const {wing,shade}=tones[r.theme];
  if(name==='Finch'){
    // A key above the shoulder, two enamel feathers and a little red crest.
    return svg(36,44,
      path(outline,'M9 21L6 12 9 10 14 20Z')+
      circle(outline,4.5,11,4.4)+circle(outline,10,8,4.4)+
      circle(brass,4.5,11,2.8)+circle(brass,10,8,2.8)+circle(copper,4.5,11,1.2)+circle(copper,10,8,1.2)+
      path(outline,'M8 26L1 22Q-1 29 6 33L2 35 11 37 14 39 11 44H18L19 40H23L24 44H31L27 38Q33 35 32 24L36 21 31 17Q29 9 23 9L24 3 19 6 14 2Q12 8 16 12Q11 14 8 26Z')+
      path('#ed4226','M4 26L12 30 9 34Z M11 25Q11 17 19 13L16 7 20 10 22 7 21 11Q30 12 30 21L27 29Z')+
      path('#ff942e','M12 21Q16 12 23 14L27 16 22 20 14 31Z')+
      path(cream,'M17 22Q25 10 29 19L29 24Q32 36 21 38L14 35Z')+
      path(brass,'M28 22L30 19 34 21Z M15 38L27 34 24 38Z')+
      circle(outline,24,20,3.3)+circle('#ffffff',25,19,1.25)+
      path(outline,'M22 29Q17 19 6 25L9 28 4 30Q12 39 22 32Z')+
      path(wing,'M20 30Q17 24 10 26L13 29 8 31Q15 35 20 30Z')+
      circle(shade,18,29,3.1)+circle(brass,18,29,1.9)+circle(cream,17.5,28.4,.9));
  }
  if(name==='Spring'){
    return svg(108,20,path(outline,'M0 3L4 0H104L108 3V10L99 14H87V18L82 20H26L21 18V14H8L0 10Z')+
      path(copper,'M2 5H106V9L98 12H10L2 9Z M24 15H84V18H24Z')+
      path(brass,'M2 4L5 2H103L106 4V7H2Z M6 8H23L19 11H11Z M85 8H102L97 11H89Z')+
      path(cream,'M5 1H103V3H5Z')+
      path(shade,'M23 7H85V15H23Z')+
      repeat(6,i=>at(24+10*i,8,1,path(wing,'M0 0H4L9 7H5Z')+path(cream,'M0 0H4L6 3H2Z')))+
      path(outline,'M42 4H66L69 10 63 19H45L39 10Z')+
      path(brass,'M43 11L54 5 65 11 62 15 54 10 46 15Z')+
      path(cream,'M43 11L54 5 65 11 54 8Z'));
  }
  if(name==='Gear'){
    const teeth=(color:string,shape:string)=>repeat(8,i=>group(`rotate(${i*45})`,path(color,shape)));
    return svg(32,32,at(16,16,1,
      circle(outline,0,0,12.9)+teeth(outline,'M-4 -10L-3.6 -16H3.6L4 -10Z')+
      circle(brass,0,0,10.9)+teeth(brass,'M-2.4 -9L-2 -14.2H2L2.4 -9Z')+
      path('#ffec75','M-10 4Q-14 -8 -2 -11L7 -8Z')+
      path(copper,'M-9 6Q0 12 10 3Q4 16 -9 6Z')+
      circle(outline,0,0,6.6)+circle(shade,0,0,4.9)+circle(wing,0,-1,3.8)+
      path(cream,'M-6 -11L-5 -7 -1 -6 -5 -5 -6 -1 -7 -5 -11 -6 -7 -7Z')+circle('#ffffff',1,-2,1.6)));
  }
  return undefined;
}

function clock(){
  // A translucent dial in the high glass. The hands mark ten past six.
  const frame='#966242',rim='#d8964b';
  let body=circle(frame,0,0,151)+circle(rim,0,0,146)+circle('#ffdc8c',0,0,138)+
    circle(frame,0,0,134)+circle('#ffe8ae',0,0,130)+circle('#fff4c9',0,0,102);
  body+=repeat(60,i=>group(`rotate(${6*i})`,i%5?
    path(rim,'M-1 -126H1V-117H-1Z'):
    path(frame,'M-5 -126H5L3 -107 0 -100 -3 -107Z')+circle(cream,0,-142,2.5)));
  body+=repeat(12,i=>group(`rotate(${30*i})`,path('#f6d999','M-2 -99Q-3 -72 -26 -59Q-6 -60 0 -78Q6 -60 26 -59Q3 -72 2 -99Z')));
  return body+path(frame,'M-11 10L78 -51 96 -54 83 -40 -9 14Z M-6 -7L2 -9 6 64 -3 83 -11 64Z')+
    circle(frame,0,0,17)+circle(rim,0,0,12)+circle('#ffdf79',0,0,7)+circle(cream,-2,-2,3);
}
function wheel(){
  const metal='#926044';
  return repeat(20,i=>group(`rotate(${i*18})`,path(metal,'M-7 -94L-6 -108H6L7 -94Z')))+
    '<circle r="88" fill="none" stroke="#926044" stroke-width="17"/>'+
    repeat(6,i=>group(`rotate(${i*60})`,path(metal,'M-13 -13L-5 -83H5L13 -13Z')))+
    circle(metal,0,0,28)+circle('#db9752',0,0,19)+circle(metal,0,0,9);
}
function spray(dark:string,light:string){
  return path(dark,'M0 0Q-20 -52 -65 -58Q-26 -64 -8 -30Q-33 -101 10 -125Q1 -96 7 -47Q23 -91 56 -81Q20 -68 11 -22Q33 -48 71 -36Q38 -35 20 0Z')+
    path(light,'M-9 -36Q-23 -94 5 -117Q-11 -82 -9 -36Z M12 -39Q21 -80 50 -81Q21 -67 12 -39Z M-49 -58Q-29 -57 -17 -39Z');
}
function vine(leaf:string,shade:string,petal:string){
  const foliage=path(leaf,'M0 0Q27 -8 32 25Q7 25 0 0Z')+path(shade,'M0 0L32 25Q7 25 0 0Z');
  return path(shade,'M-3 0C30 45 -28 73 4 133C-19 98 15 39 -8 0Z')+
    repeat(6,i=>group(`translate(${[4,8,4,-2,-7,-6][i]} ${8+18*i}) scale(${i%2?-1:1} 1)`,foliage))+
    circle(cream,5,153,4)+path(petal,'M-11 150Q-4 114 8 129Q17 135 19 150L9 147 4 153 -2 146Z')+
    path(cream,'M-7 144Q-2 127 5 131Q0 132 -7 144Z');
}

export function scenarioBackdrop(r:Recipe):string{
  const {sky,far,leaf,shade,petal}=tones[r.theme];
  let body=`<defs><linearGradient id="dawn" x1="0%" y1="0%" x2="0%" y2="100%">
    <stop stop-color="${sky}"/><stop offset=".45" stop-color="#ffe3a5"/>
    <stop offset="1" stop-color="#ffad83"/></linearGradient></defs>
    <rect width="1920" height="540" fill="url(#dawn)"/>`;
  body+='<g opacity=".24">'+circle(cream,682,168,147)+circle(cream,682,168,110)+circle(cream,682,168,84)+'</g>'+
    circle('#fffce4',682,168,61);
  const cloud=path(cream,'M-146 4Q-113 -5 -80 -6Q-64 -21 -46 -16Q-6 -73 29 -23Q56 -31 74 -9L143 3 19 9Z M0 16L108 12 76 19Z');
  body+='<g opacity=".56">'+at(465,184,1,cloud)+at(814,221,1.25,cloud)+at(1260,132,.77,cloud)+
    at(1450,190,1.24,cloud)+at(79,252,.71,cloud)+at(1850,218,1,cloud)+'</g>';

  // Silhouettes beyond the conservatory, softened below the windows.
  const tower=path(far,'M-32 0V-104H-41V-110H-35Q-35 -137 -4 -152L0 -184 4 -152Q35 -137 35 -110H41V-104H32V0Z')+
    path('#ffdfad','M-21 -87Q-16 -106 -11 -87V-55H-21Z M-5 -87Q0 -106 5 -87V-55H-5Z M11 -87Q16 -106 21 -87V-55H11Z');
  body+='<g opacity=".65">'+path(far,'M0 333Q204 299 377 347T816 328T1275 354T1680 321L1920 301V540H0Z')+
    repeat(15,i=>at(i*136,378+(i%3)*17,[.9,.46,.27,.65,.38][i%5],tower))+'</g>';
  // Glass ribs radiate from the same brass piers as the hanging plants.
  const pier=path('#a47550','M-12 486V175H-23V161H-15V0H15V161H23V175H12V486Z')+
    path('#ffd887','M-10 486V0H-5V486Z M-23 162H23V166H-23Z');
  body+='<g opacity=".43">'+repeat(5,i=>at(i*480,0,1,pier))+
    repeat(4,i=>at(i*480,0,1,path('#a47550','M10 164Q240 -98 470 164V179Q240 -81 10 179Z M117 486V75H121V486Z M238 486V33H242V486Z M359 486V75H363V486Z M0 170H480V175H0Z')))+
    '</g>';
  body+='<g opacity=".16">'+path('#fffbe0','M606 0H744L399 486H162Z M770 0H824L538 486H443Z M1512 0H1754L1420 486H1040Z M1802 0H1840L1570 486H1518Z')+'</g>';
  body+='<g opacity=".74">'+at(230,113,.93,clock())+at(408,6,.64,wheel())+at(954,-13,1.37,wheel())+
    at(1130,43,.47,wheel())+at(1490,-16,1.1,wheel())+at(1672,106,.76,clock())+at(1861,40,.84,wheel())+'</g>';
  const sprig=spray(leaf,'#88b67d');
  body+='<g opacity=".48">'+path(leaf,'M0 420Q260 335 480 421T960 412T1440 418T1920 386V491H0Z')+
    repeat(24,i=>at(i*83,486,[1.22,.82,1.08,.74,.89][i%5],sprig))+'</g>';
  // Near foliage lives at the margins. Leave the jump lane open.
  const flower=vine(leaf,shade,petal);
  body+=repeat(5,i=>at(i*480,0,1,at(-42,-32,.76,flower)+at(0,-7,i%2?.73:1.11,flower)+at(35,-36,.65,flower)));
  const buds=path(shade,'M0 0Q7 -24 -12 -39Q0 -32 2 -21Q5 -39 12 -48Q2 -26 3 0Z')+
    path(petal,'M-10 -36Q-23 -36 -24 -49L-17 -45 -16 -52Q-7 -45 -10 -36Z M11 -46Q7 -55 16 -67L18 -60 27 -64Q23 -48 11 -46Z')+
    path(cream,'M11 -46Q13 -55 23 -61Q18 -52 11 -46Z M-10 -36L-21 -46Q-14 -44 -10 -36Z');
  body+=path(leaf,'M0 440Q160 474 397 451T803 469T1244 451T1612 464T1920 433V488H0Z')+
    repeat(27,i=>at(i*74,490,[.4,.21,.52,.24,.31][i%5],sprig))+
    repeat(9,i=>at(80+217*i,486,[.66,.38,.82,.45][i%4],buds))+
    repeat(5,i=>at(i*480,492,[1.14,.7,1,.61,1.3][i],spray(shade,leaf)));
  // The top edge is the actual collision plane.
  body+=path(shade,'M0 486H1920V540H0Z')+path('#ffc76d','M0 486H1920V495H0Z M0 502H1920V505H0Z')+
    path(cream,'M0 486H1920V490H0Z');
  body+=repeat(16,i=>at(i*120,504,1,
    path('#bf7c44','M0 0H120V8Q76 8 66 36H54Q44 8 0 8Z')+
    path('#ffca70','M0 0H120V3Q78 2 60 29Q42 2 0 3Z')+
    path(shade,'M60 3L67 10 60 19 53 10Z')+circle(cream,60,10,2.5)+
    path(leaf,'M0 10Q28 13 38 32Q11 32 0 10Z M120 10Q92 13 82 32Q109 32 120 10Z')));
  return svg(1920,540,body);
}
