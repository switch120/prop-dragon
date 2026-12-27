import {extent,type Recipe} from './foundation';

// Draw each scene at its actual game dimensions. No external references, fonts,
// filters or browser-only compositing tricks in the SVGs imported by Godot.
const ink={
  snow:['#446eb1','#ffdfba','#fff7df','#bfdbef','#9cbedb','#7296bf','#577fa9','#253e65','#e8fcff','#99defb'],
  forest:['#5bb8d6','#f9edb1','#fff7d0','#bbd9bd','#80bc9a','#428a7b','#236263','#153945','#cbe96e','#6ca338'],
  dusk:['#39306e','#ffb0a6','#ffd7b9','#d38ca5','#976794','#694e80','#413665','#262541','#ff9ca4','#bd589e'],
  desert:['#328db8','#ffde9a','#ffefba','#f3b47b','#d88059','#ae5742','#7d3742','#462a43','#ffd984','#d88845']
};
function svg(w:number,h:number,body:string){
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}
function path(fill:string,d:string){
  return `<path fill="${fill}" d="${d}"/>`;
}
function dot(c:string,x:number,y:number,r:number){
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
}
function group(x:number,y:number,s:number,inside:string){
  return `<g transform="translate(${x} ${y}) scale(${s})">${inside}</g>`;
}
function pine(color:string,tip:string){
  return path(color,'M-3 0 L-2 -20 -24 -16 -14 -27 -18 -27 -6 -39 -15 -36 -7 -47 -11 -46 0 -70 10 -48 6 -49 16 -32 10 -33 20 -21 13 -22 22 -14 4 -19 4 0Z')+
    path(tip,'M0 -70 L8 -52 1 -57 -2 -53 -8 -52Z M-6 -46 L-9 -41 -2 -45 8 -41 1 -49Z');
}
// Separate outlines and light planes keep a ridge from reading as a row of
// cones. All contours continue below the treeline on both sides of the valley.
const peaks=[
  ['M-225 302L-152 141 -104 119 -72 55 -41 48 -15 7 0 0 31 42 56 56 81 90 120 99 201 262V340H-225Z',
   'M0 0L31 42 56 56 81 90 120 99 201 262V340H69L25 222 67 174 3 105 19 91 -9 36Z',
   'M-81 74L-72 55 -41 48 -15 7 0 0 31 42 56 56 69 73 30 52 24 64 -3 24 -10 51 -19 44 -48 76 -45 61Z'],
  ['M-236 287L-165 185 -96 145 -51 51 -34 56 -16 31 -9 6 0 0 19 28 25 74 53 86 66 121 114 158 226 290V340H-236Z',
   'M0 0L19 28 25 74 53 86 66 121 114 158 226 290V340H-78L-48 175 13 108 -5 78 4 47Z',
   'M-69 89L-51 51 -34 56 -16 31 -9 6 0 0 19 28 25 74 53 86 59 103 17 83 6 50 -3 74 -7 61 -37 92 -27 71 -51 64Z'],
  ['M-231 266L-175 147 -101 97 -82 91 -67 39 -43 33 -35 14 0 0 29 11 51 62 92 52 106 88 152 138 241 279V340H-231Z',
   'M0 0L29 11 51 62 92 52 106 88 152 138 241 279V340H118L52 153 38 167 6 94 15 79 -8 35Z',
   'M-82 91L-67 39 -43 33 -35 14 0 0 29 11 51 62 92 52 99 70 74 66 47 87 24 36 8 29 10 40 -17 25 -32 57 -42 46 -57 53Z'],
  ['M-184 313L-113 119 -96 65 -63 61 -53 16 2 0 46 11 72 88 115 111 212 284V340H-184Z',
   'M2 0L46 11 72 88 115 111 212 284V340H-12L-21 91 -8 74Z',
   'M-53 16L2 0 46 11 51 24 -6 13 -55 27Z'],
  ['M-202 301L-145 124 -91 102 -86 59 -41 50 -34 12 -14 0 19 3 29 18 34 96 81 106 102 160 210 271V340H-202Z',
   'M-14 0L19 3 29 18 34 96 81 106 102 160 210 271V340H29L54 182 1 151 -3 89Z',
   'M-34 12L-14 0 19 3 29 18 25 26 16 11 -13 9 -34 19Z'],
  ['M-205 267L-146 147 -103 142 -94 31 -66 6 -37 3 -21 13 -15 66 11 67 27 9 58 0 79 12 93 123 165 166 212 295V340H-205Z',
   'M-37 3L-21 13 -15 66 11 67 3 98 -34 89Z M58 0L79 12 93 123 165 166 212 295V340H44L26 141 49 121Z',
   'M-94 31L-66 6 -37 3 -21 13 -22 22 -37 13 -68 16Z M27 9L58 0 79 12 80 21 56 11 24 19Z']
];
function cabin(){
  return path('#55425a','M-40 -6V-37L-11 -62 38 -38V-2Z M16 -44V-66H25V-41Z')+
    path('#ac6654','M-38 -4V-36L-13 -57 10 -36V-4Z')+
    path('#7c4852','M-50 -32L-15 -68 20 -66 49 -30 14 -29 -13 -54 -44 -25Z')+
    path('#f3faff','M-54 -33L-19 -69Q-13 -72 1 -70L20 -69 50 -34 35 -36Q21 -31 9 -38L-14 -61 -40 -34Z M12 -65H28V-70H12Z')+
    path('#ffd79a','M-30 -31H-20V-18H-30Z M-9 -31H0V-18H-9Z M18 -26H25V-16H18Z M28 -26H34V-16H28Z')+
    path('#4d3f54','M-26 -31H-24V-18H-26Z M-6 -31H-4V-18H-6Z M-16 -24H-11V-1H-16Z')+
    path('#d5e7f7','M-61 4Q-42 -8 -13 -5Q13 -14 47 -6L63 4Z')+
    '<g opacity=".42">'+path('#f4fcff','M18 -71Q7 -80 24 -87Q46 -95 26 -109Q60 -90 28 -83Q15 -78 23 -71Z')+'</g>';
}
export function horizon(r:Recipe){
  const [top,edge,lit,mist,ridge,crag,wood,shade,cap,under]=ink[r.theme];
  const w=extent(r).width,snow=r.theme==='snow',mesa=r.theme==='desert';
  let state=r.seed;
  const rand=(limit:number)=>Math.floor((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296*limit);
  let body=`<defs><linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%"><stop stop-color="${top}"/><stop offset=".58" stop-color="${edge}"/></linearGradient></defs><rect width="${w}" height="540" fill="url(#sky)"/>`;
  body+=`<g opacity=".17">${dot(lit,695,120,93)}${dot(lit,695,120,72)}</g>`+dot(lit,695,120,50);
  for(let i=0;i<21;i++){
    body+=group(rand(w),55+rand(125),.4+rand(80)*.01,`<g opacity=".66">${path(lit,'M-62 4 Q-53 -6 -37 -6 Q-32 -20 -16 -15 C-5 -42 22 -32 28 -13 Q41 -15 48 -4 Q73 -3 79 3 L28 3 7 7Z M-80 12 H-8 L-45 16Z')}</g>`);
  }
  for(let i=0;i<2;i++){
    let shape=rand(3);
    for(let x=-80;x<w+140;x+=140+rand(93)){
      shape=(shape+1+rand(2))%3;
      const [silhouette,face,crest]=peaks[mesa?shape+3:shape];
      const y=92+i*99+rand(104),width=(.88+rand(53)*.01)*(rand(2)?1:-1),height=1+rand(38)*.01;
      body+=`<g transform="translate(${x} ${y}) scale(${width} ${height})">`+
        path(i?ridge:mist,silhouette)+path(i?crag:ridge,face)+path(snow?'#f1fbff':mist,crest)+'</g>';
    }
  }
  body+=path(crag,`M0 395 Q380 316 650 398 T1300 394 T${w} 378V540H0Z`);
  for(let i=0;i<2;i++){
    let bank='M0 540 ';
    const tint=i?wood:crag;
    for(let x=-24;x<w+42;x+=(mesa?29:12)+rand(31)){
      const y=Math.round(370+i*68+42*Math.sin(x*.008+i)+11*Math.cos(x*.019));
      bank+=`L${x} ${y-4} `;
      body+=group(x,y,.3+rand(58)*.01,mesa?
        path(tint,'M-4 0V-22Q-18 -20 -18 -34V-45H-13V-32Q-12 -28 -4 -30V-63Q0 -68 4 -63V-42Q13 -40 12 -49V-56H18V-45Q18 -33 4 -35V0Z'):
        pine(tint,snow?(i?ridge:mist):tint));
    }
    body+=path(tint,bank+`L${w} 540Z`);
  }
  if(snow){
    body+=path('#7498c1','M0 472Q230 451 434 467T857 448T1335 449T1920 453V540H0Z');
    body+=group(352,455,.81,cabin())+group(1465,460,.53,cabin());
    for(const origin of [266,402]){
      body+=group(origin,457,1,path('#617999','M0 0L0 -11H3V-8H17V-12H20V-8H34V-11H37V2H34V-5H20V2H17V-5H3V2Z'));
    }
    body+=path('#99bcdf','M0 482Q148 477 319 454Q416 445 530 480Q905 435 1170 470T1520 448T1920 473V540H0Z');
  }
  if(!mesa)for(let x=174;x<w;x+=267+rand(190)){
    if(snow&&(Math.abs(x-352)<75||Math.abs(x-1465)<70))continue;
    body+=group(x,490,.7+rand(52)*.01,pine(snow?wood:shade,snow?mist:wood))+
      group(x+25,489,.42+rand(37)*.01,pine(snow?crag:shade,snow?ridge:wood));
  }
  body+=path(shade,`M0 486H${w}V540H0Z`);
  for(let x=-6;x<w;){
    const span=76+rand(116),h=15+rand(24);
    body+=group(x,486,1,path(wood,`M0 12H${span}L${span-19} ${h+4} ${span-34} ${h} ${span-47} 52 8 ${h+5}Z`));
    body+=group(x,486,1,path(crag,`M0 10H${span-10}L${span-38} 23 21 ${h}Z`));
    x+=span;
  }
  for(let x=-4;x<w;){
    const span=65+rand(92),h=8+rand(9);
    if(snow&&rand(3)!==0){
      const at=rand(span-38)+9,long=22+rand(18);
      body+=group(x+at,486,1,path(under,`M0 4L4 ${13+rand(12)} 9 9 12 ${long} 18 8 22 19 26 4Z`)+
        path(cap,`M9 9L12 ${long-5} 12 10Z`));
    }
    body+=group(x,486,1,path(under,`M0 0H${span+2}V13Q${span-10} 10 ${span-32} ${h+5}T0 13Z`)+
      path(cap,`M0 0H${span+2}V8Q${span-15} 6 ${span-29} ${h}T0 8Z`));
    x+=span;
  }
  body+=path(cap,`M0 486H${w}V491H0Z`);
  return svg(w,540,body);
}

export function illustration(r:Recipe,name:string){
  const [,,lit,,stone,crag,wood,shade,cap,under]=ink[r.theme];
  const white='#fff6db',dark='#281e35',gold='#ffc637';
  if(name==='Stone'||name==='Moss'){
    const ledge=name==='Moss'?'#84de72':cap;
    return svg(108,20,path(shade,'M0 3L4 0H104L108 3 106 13 98 16 94 19 76 19 71 17 57 20 43 20 34 17 30 19 11 18 3 14Z')+
      path(wood,'M3 6H104L99 12 86 16 76 14 67 11 55 17 42 16 36 11 26 15 8 13Z')+
      path(crag,'M5 5H29L19 12 10 10Z M46 6H67L50 13Z M79 6H99L88 11Z')+
      path(stone,'M18 5H29L22 8Z M60 6H71L62 9Z M85 5H96L88 8Z')+
      path(under,'M0 3H108L106 8 96 6 91 9 76 6 56 7 52 10 48 7 27 6 22 10 20 7 4 8Z')+
      path(ledge,'M0 3L4 0H104L108 3Q106 6 97 5T76 5T47 5T24 5T0 6Z')+
      path(white,'M4 0H104V2H4Z'));
  }
  if(name==='Fox'){
    return svg(36,44,`<g stroke="${dark}" stroke-width="1.7" stroke-linejoin="round">
    <path fill="#c94d28" d="M18 37 Q1 44 1 21 Q6 28 15 26Z"/>
    <path fill="#fb7327" d="M11 36 Q8 26 17 19 L14 2 22 9 27 9 33 3 32 17 35 20 27 25 Q33 30 27 37L31 41 21 42 19 38 15 43 8 42Z"/></g>`+
      path(white,'M2 24 Q5 28 10 27L7 31 10 32 6 35Z M18 18L25 20 30 17 35 20 26 25 27 32 21 29Z M16 5L21 11 17 13Z M29 10L32 6 31 13Z')+
      dot(dark,24,15,2.2)+dot(white,24.7,14.4,.8)+dot(dark,34,19,1.65)+
      path(dark,'M9 41L15 40 15 43H8Z M21 40H29L31 43H21Z')+
      path('#04727a','M11 21L26 25 25 28 12 25 2 18 10 19Z')+dot(gold,23,26,1.7));
  }
  if(name==='Runner'){
    return svg(36,44,path(dark,'M7 12Q11 1 24 1L33 8 35 18 30 25 27 26 32 36 35 41 25 43 19 36 10 44 3 40 8 34 4 32 3 22 10 20Z')+
      path('#f2713c','M9 15 Q9 0 26 4L33 12Z M12 24H26V33H10Z M5 23H10V30H5Z')+
      path('#156278','M10 13L32 10 33 17 29 21 12 22Z')+
      path(lit,'M14 13L26 11 16 16Z M27 29L32 30 30 34 26 33Z M6 39H12V41H6Z M25 38H32V40H25Z')+
      dot(gold,10,17,4)+path(gold,'M4 18L27 24 28 27 9 24Z'));
  }
  if(name==='Star')return svg(32,32,`<path stroke="${dark}" stroke-width="2" fill="${gold}" stroke-linejoin="round" d="M16 1L21 10 31 12 24 20 25 30 16 25 6 30 8 20 1 12 11 10Z"/>`+
     path('#ed702a','M16 15L29 13 23 19 24 28 16 23 8 28 10 20Z')+path(white,'M16 4L18 12 5 13 12 11Z M12 15L16 11 17 15 21 16 17 18 16 22 14 18 10 17Z'));
  if(name==='Gem')return svg(32,32,path(dark,'M0 12L7 3 25 3 32 12 16 31Z')+path('#17cbc0','M3 12L8 5 24 5 29 12 16 28Z')+
    path('#057aab','M3 12H29L17 27 21 13 10 13 15 26Z')+path('#b9fff7','M3 11L9 5 14 5 10 11Z M13 11L16 5 21 11Z M22 5L28 11 24 11Z')+dot(white,9,8,2.6));
  throw Error('Unknown platform asset');
}
