// One SVG source for both engines and the detachable bonus props. Keep paths
// self-contained so they render in Godot's SVG importer without CSS or fonts.
const repeat=(n:number,make:(i:number)=>string)=>Array.from({length:n},(_,i)=>make(i)).join('');
const svg=(w:number,h:number,body:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const shade=(name:string,...colors:string[])=>`<linearGradient id="${name}" x2="0" y2="1">`+
  colors.map((c,i)=>`<stop offset="${Math.round(i*100/(colors.length-1))}%" stop-color="${c}"/>`).join('')+'</linearGradient>';
const path=(color:string,d:string)=>`<path fill="${color}" d="${d}"/>`;
const disk=(x:number,y:number,r:number,c:string)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const at=(x:number,y:number,s:number,body:string)=>`<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const group=(opacity:number,body:string)=>`<g opacity="${opacity}">${body}</g>`;
const tile=(width:number,span:number,make:(i:number)=>string)=>repeat(Math.ceil(width/span),make);
type Roll=(limit:number)=>number;

// Three enamel teeth retain the old tips. A solid plate and inset chevrons
// distinguish the shutter from the round brass gears the player collects.
function press(){
  const rim='#131529',light='#ffedbc';
  const cheek=path(rim,'M29 39L51 19H91V57L74 87V153H30V127L38 116V89L29 74Z')+
    path('url(#edge)','M36 43L54 26H83V52L66 84V146H37V130L45 119V85L36 72Z')+
    path('#a5bdc2','M37 43L55 26H81V31H57L37 52Z M46 84L52 79V119L46 124Z')+
    disk(56,55,13,rim)+disk(56,55,8,'#81919e')+path('#e7cfac','M49 54L55 48H62L56 54Z');
  return `<defs>${shade('edge','#6b8895','#30475c','#161d37')}${shade('copper','#ffba70','#ce5534','#812538')}</defs>`+
    path(rim,'M78 33V9H178V33H217V165H39V33Z')+
    path('url(#edge)','M85 42V17H171V42H208V157H47V42Z')+
    cheek+`<g transform="translate(256 0) scale(-1 1)">${cheek}</g>`+
    path(rim,'M62 70L88 30H168L194 70V149H62Z')+
    path('url(#edge)','M69 71L92 37H164L187 71V142H69Z')+
    path('#28304a','M78 75L96 46H160L178 75V137H78Z')+
    path('#192239','M88 83L128 106L168 83V96L128 122L88 96Z M93 102L128 125L163 102V116L128 139L93 116Z')+
    path('#e78957','M128 50L151 86H105Z')+path(rim,'M128 64L137 79H119Z')+
    path(rim,'M29 135H227V183H219V194L185 230L156 193L128 230L99 193L70 230L37 194V183H29Z')+
    path('url(#copper)','M36 143H220V176H36Z')+
    path('#ffb061','M36 143H220V148H36Z M45 169H211V174H45Z')+
    repeat(6,i=>at(63+i*24,149,1,path(rim,'M0 0H14L4 18H-10Z')))+
    repeat(3,i=>at([70,128,185][i],183,1,path('#ff6e42','M-24 0H24L0 35Z')+
      path(light,'M-24 0H-2L0 35Z M-2 0H24L20 6H-1Z')))+
    disk(46,158,5,rim)+disk(210,158,5,rim);
}

// The drawn 156 × 102 rectangle starts 30 pixels above the landing plane.
// Lift the outer tips slightly and leave real air below the fractured crown.
function shelf(){
  return `<defs>${shade('ice','#c4ffff','#57e8ff','#428de9','#4041a0')}${shade('lip','#ffffff','#e3feff','#8bddec')}</defs>`+
    path('#111745','M1 79L13 61L63 71L96 69L131 75L173 70L239 61L255 78L242 133L221 148L205 199L190 149L172 156L165 183L158 167L131 112L97 198L87 174L83 151L65 158L49 197L33 149L10 126Z')+
    path('url(#ice)','M9 85L243 84L235 128L215 143L205 177L190 137L167 149L163 171L156 159L132 101L99 181L93 168L87 140L60 152L49 176L37 142L17 122Z')+
    path('#2c58bb','M14 101L48 125L63 105L49 176L36 140L17 121Z M62 106L93 125L104 180L91 165L86 140Z M148 114L173 121L163 170L157 157Z M194 140L241 105L235 128L214 144L205 177Z')+
    path('#aeffff','M19 99L32 105L36 137Z M49 176L62 108L76 118Z M115 113L103 172L95 150Z M153 150L162 140L162 168Z M166 149L185 98L196 112Z M200 143L211 134L205 173Z')+
    path('url(#lip)','M7 81L17 68L66 77L102 76L131 82L173 77L236 67L248 81L234 101L204 105L193 116L186 103L142 111L104 104L68 109L42 98L16 100Z')+
    path('#ffffff','M12 83L18 69L109 78L72 88Z M161 87L180 76L234 68L226 80Z M24 97L38 94L45 102L29 115Z')+
    path('#172b67','M100 70L150 86L129 108L142 121L154 158L128 118L94 179L113 122L88 129L105 105L122 90Z')+
    path('#ffffff','M130 106L153 85L138 107L146 119Z M201 94L206 87L217 87L212 94Z');
}

export function iceOrGear(clock:boolean){
  return svg(256,256,clock?press():shelf());
}

// Northern lights over a valley seen through the mouth of an ice cave.
// Broad surfaces stay quiet behind the star pairs. The lightest accents
// are the near snow and the reflected edges of the overhang.
function cavern(width:number,roll:Roll){
  const pine=path('#122857','M0 -80L-14 -48L-6 -52L-21 -28L-10 -33L-28 1L-5 -4V9H4V-5L25 2L11 -30L19 -26L8 -53L13 -48Z')+
    path('#4b86ab','M0 -80L-14 -48L-5 -54L1 -51L4 -54L10 -50L1 -65Z M-10 -45L-21 -28L-8 -34L-5 -31L2 -36L11 -31L0 -41Z');
  const lodge=path('#142450','M-55 0V-40L-17 -78H35L55 -43V0Z M15 -61V-91H29V-61Z')+
    path('#593977','M-55 0V-38L-17 -76L12 -38V0Z')+
    path('#538bb5','M-65 -33L-20 -88H34L68 -38H11L-17 -63Z M11 -95H33V-89H11Z')+
    path('#b3ccf9','M-65 -33L-20 -88H34L44 -73L18 -79L7 -74L-17 -81Z')+
    path('#ffb572','M-41 -34H-23V-17H-41Z M-15 -34H-1V0H-15Z M20 -25H28V-14H20Z M36 -25H44V-14H36Z')+
    path('#302953','M-34 -34H-31V-17H-34Z M-41 -28H-23V-25H-41Z')+
    group(.36,path('#c0defc','M18 -95Q8 -114 28 -126Q55 -148 18 -163Q77 -144 37 -117Q17 -112 24 -95Z'));
  const peak=path('url(#ridge)','M-362 251L-166 122L-84 79L-58 43L-42 42L-8 4L7 0L58 68L80 76L127 125L256 195L266 302H-362Z')+
    path('#424481','M7 0L58 68L80 76L127 125L256 195L173 191L40 138L82 154L-10 97L16 87L-4 45Z')+
    path('#92b4db','M-112 95L-84 79L-58 43L-42 42L-8 4L7 0L58 68L80 76L42 68L22 48L18 65L5 26L-17 48L-18 34L-64 81L-57 65Z')+
    path('#d2c2f4','M-84 78L-58 43L-42 42L-8 4L7 0L-3 10L-36 53L-53 49Z');
  let body=`<defs>${shade('sky','#0e1743','#29317b','#4c5b9e','#cd91bc','#feaf8e')}
    ${shade('aurora','#1b708e','#51e4d4','#a0ffcf')}${shade('ridge','#6360a0','#466195','#2b4482')}
    ${shade('fell','#394d8f','#1b2962','#11204b')}</defs>`+
    path('url(#sky)',`M0 0H${width}V540H0Z`);
  body+=tile(width,980,i=>at(i*980,0,1,
    group(.36,path('url(#aurora)','M0 7Q140 140 349 65T750 13L980 7V114Q814 48 686 85T368 142Q180 205 0 114Z'))+
    group(.58,path('#70dbcf','M0 102Q145 184 357 124T694 74Q836 35 980 102V114Q814 48 686 85T368 142Q180 205 0 114Z'))+
    group(.25,path('#a0eedd','M0 139Q170 207 379 153T712 99Q483 111 381 159Q172 211 0 139Z'))+
    group(.16,repeat(44,j=>{
      const x=j*22,y=Math.round(122+46*Math.sin((x-42)*.0065));
      return path('#98fdeb',`M${x} ${y}l-2 -${roll(47)+24}l${roll(16)+4} -22Z`);
    }))+
    group(.13,disk(524,126,91,'#73eefc')+disk(524,126,75,'#aaffee'))+
    disk(524,126,55,'#b9f9ed')+
    group(.42,path('#67bcd9','M473 119Q535 129 546 78Q600 137 538 177Q477 174 473 119Z'))+
    group(.7,path('#616eaf','M384 145L448 140Q458 128 487 139Q506 135 530 146L493 150Z M511 157L580 150Q598 142 618 151L658 159Z'))));
  body+=group(.65,repeat(Math.ceil(width/12),()=>disk(roll(width),23+roll(218),roll(3)===1?1.6:.8,'#cefef8')));
  body+=tile(width,298,i=>at(i*298+roll(110),162+roll(75),.91+roll(38)/100,peak));
  body+=group(.31,tile(width,572,i=>at(i*572+183,248+roll(52),1,
    path('#c1aef2','M-200 0L-107 -6Q-91 -14 -54 -11Q-24 -35 21 -14Q42 -17 56 -8L171 -2L49 2Z M-53 9L261 4L83 11Z'))));
  body+=path('url(#fell)',`M0 285${tile(width,630,()=>`q110 54 250 24t380 -24`)}v290H0Z`);
  body+=tile(width,569,i=>at(i*569,395+roll(23),1,
    path('#243b7e','M-45 29L15 -11L165 -26L211 -42L316 -27L419 -61L585 -65L641 120H-45Z')+
    path('#4769a1','M-11 28L15 -11L165 -26L211 -42L316 -27L238 -26L172 -13L51 -5Z')+
    repeat(12,j=>at(j*44+5,16+roll(20),.32+roll(62)/100,pine))+
    (i%2?at(261,15,.55,lodge)+at(322,11,.41,lodge):at(i?465:104,15,.76,lodge))+
    path('#1b3065','M-33 13Q70 -2 192 11T401 4L628 -15V120H-33Z')+
    path('#345387','M-37 14Q70 -3 192 11T401 4L627 -15Q489 -6 435 11T212 22Q35 5 -37 14Z')+
    at(33,53,1.4,pine)+at(477,43,.92,pine)));
  body+=path('#132955',`M0 460${tile(width,496,()=>'q92 -22 235 -10t261 10')}V540H0Z`)+
    tile(width,280,i=>at(i*280,0,1,
    path('#111937','M-5 0H282V22L231 46L195 34L165 61L121 46L89 20L45 53L9 30L-5 44Z')+
    repeat(4,j=>at(4+j*61+roll(53),-9,.36+roll(59)/100,
      path('#12244c','M-34 0L-15 70L-6 61L19 143L26 58L56 15V0Z')+
      path('#23588b','M-15 70L-6 61L12 41L19 143L21 69L25 54L11 16Z')+
      path('#38749b','M-14 69L11 16L15 27Z M17 88L19 141L13 111Z')))));
  // The playable ledge is a continuous bright band at y=486.
  return body+path('#101b46',`M0 486H${width}V540H0Z`)+tile(width,141,i=>at(i*141,486,1,
    path('#264389','M0 7H142L122 43L97 39L85 68L34 37L21 50Z')+
    path('#4a83c2','M0 3H142L115 19L99 39L82 21L50 29L22 16L11 28Z')+
    path('#8bd8e8','M0 0H142V18L131 12L117 15L104 10L96 28L91 15L66 22L48 14L19 19L0 11Z')+
    path('#dcffff','M0 0H142V8L119 10L93 7L79 12L44 9L23 12L0 6Z M35 10L46 11L41 32Z')));
}

// A treetop town strung between old clock towers. Set back the clock
// faces, windows and brasswork so the collectible cams own the gold.
function hollow(width:number,roll:Roll){
  const tower=path('#90515e','M-46 0V-116H-54V-123L-41 -127V-147L-52 -155L-34 -161Q-9 -173 0 -217Q9 -173 34 -161L52 -155L41 -147V-127L54 -123V-116H46V0Z')+
    path('#6d485e','M0 -208Q9 -173 37 -160L52 -154L41 -148V-128L53 -124V-116H46V0H0Z')+
    path('#ffbf80','M-49 -154L-20 -169L-36 -154Z M-43 -122H39V-118H-43Z')+
    repeat(5,j=>at(15*j-30,-117,1,path('#e39871','M-4 34V12Q0 1 4 12V34Z M-4 61V49Q0 38 4 49V61Z')));
  const leaf=path('#1a484b','M0 0Q-11 -72 51 -82Q64 -9 0 0Z')+path('#397061','M0 0Q40 -12 51 -82Q21 -61 0 0Z')+
    path('#65905d','M0 0L27 -59L28 -41L49 -59L26 -35L24 -22L6 -6Z');
  const canopy=path('#153840','M-87 3Q-69 -49 -24 -36Q66 -75 108 -13Q138 15 74 46Q12 46 -20 18Q-86 42 -87 3Z')+
    repeat(6,j=>`<g transform="rotate(${j*42+20}) scale(${.5+(j%3)*.15})">${leaf}</g>`);
  const pillar=path('url(#wood)','M-79 -18H91Q34 80 47 210T178 462H-162Q-6 269 -79 -18Z')+
    path('#193437','M-41 15L-50 55Q18 189 -62 422L-23 363L-38 472H29L14 162L19 111L11 166Z M56 319L127 423L90 362L135 466L62 411Z')+
    path('#87624b','M-42 397Q16 328 -23 85L-16 335Z M29 8Q11 150 38 243L28 121L53 0Z')+
    path('#4e353c','M-39 272Q-115 233 -125 76Q-88 223 -17 225Z M0 187Q107 150 138 26Q139 181 0 229Z')+
    at(135,37,1.12,canopy)+at(-115,81,.84,canopy);
  const depot=path('#273440','M-95 0V-14H-79V-67H-94L-66 -78L-53 -95Q-3 -93 0 -129Q3 -93 56 -95L67 -78L94 -68H79V-14H95V0L63 5L26 45H-26L-61 4Z')+
    path('#904442','M-71 -69H71V-17H-71Z M-70 -76L-54 -90Q-1 -88 0 -121Q1 -88 54 -90L70 -76Z')+
    path('#bb7752','M-90 -12H90V-7H-90Z M-84 -71H84L69 -66H-69Z M-63 0H-32V33Z M63 0H32V33Z')+
    repeat(7,j=>at(19*j-57,-23,1,path('#412c3b','M-8 3V-21Q0 -46 8 -21V3Z')+path('#f6ae61','M-5 0V-21Q0 -37 5 -21V0Z')+
      path('#c36338','M-6 -18H6V-15H-6Z')))+
    path('#55383b','M-11 -97L0 -157L11 -97Z M0 -150L29 -144L1 -138Z');
  const dial=disk(0,0,64,'#282735')+disk(0,0,59,'#bd7850')+disk(0,0,54,'#532f3f')+
    disk(0,0,50,'#eaab6b')+disk(0,0,44,'#ffc97b')+
    repeat(12,i=>`<path transform="rotate(${i*30})" d="M-2 -47H2L0 -36Z" fill="#633140"/>`)+
    path('#633140','M-2 -36L3 -34L3 -6L28 9L25 15L-3 3Z')+disk(0,0,6,'#633140');
  let body=`<defs>${shade('sky','#392653','#b25754','#fa9261','#ffcf8a','#955857')}
    ${shade('wood','#152d38','#683945','#18353a')}${shade('mist','#335056','#122839')}</defs>`+
    path('url(#sky)',`M0 0H${width}V540H0Z`);
  body+=tile(width,1210,i=>at(i*1210+188,146,1,
    group(.16,disk(0,0,145,'#ffebac')+disk(0,0,115,'#ffebac'))+disk(0,0,74,'#ffdb94')+
    path('#ffb069','M-140 -12L-77 -16Q-28 -46 -8 -22L14 -12Z M-30 31L29 26Q54 8 95 23L150 27Z')+
    group(.77,repeat(5,j=>at(141+j*28,-14-roll(42),.54+roll(48)/100,
      path('#733a46','M0 0Q-4 -10 -18 -11Q-3 -15 0 -6Q10 -14 21 -8Q6 -9 0 0Z'))))));
  body+=group(.46,tile(width,132,i=>at(45+i*132,381+roll(42),.52+roll(80)/100,tower)));
  body+=group(.52,tile(width,246,i=>at(79+i*246,457,1,
    path('#70425b','M-131 -158Q-9 -89 124 -158V0H-131Z')+
    path('#f39f61','M-131 -158Q-9 -89 124 -158V-151Q-9 -82 -131 -151Z')+
    at(0,0,.61+roll(36)/100,tower))));
  body+=group(.23,path('#573457',`M0 240Q105 288 341 269T${width} 278V487H0Z`));
  body+=tile(width+520,584,i=>at(i*584-29,0,1,
    path('#302634','M0 39Q278 190 584 32V39Q278 198 0 46Z')+
    repeat(8,j=>{
      const x=83+j*54,y=Math.round(48+.53*x*(1-x/584)-x/80);
      return at(x,y,.8,path('#392a31','M-1 -5H1V25L9 34L3 50H-3L-9 34L-1 25Z')+path('#ffca79','M0 29L6 35L0 47L-6 35Z'));
    })+pillar+at(0,145,1.24,depot)+
    (i%2?at(-5,151,.66,dial):at(8,217,.72,depot))));
  body+=path('url(#mist)',`M0 358${tile(width,408,()=>`q90 -48 201 0t207 0`)}V540H0Z`);
  // Organic silhouettes along the top and ground, leaving the bounce
  // corridor free of bright ground-level decorations.
  body+=tile(width+120,182,i=>at(i*182,-30+roll(18),1.05+roll(24)/100,canopy));
  body+=tile(width+120,173,i=>at(i*173+roll(82),489,1,
    repeat(4,j=>`<g transform="rotate(${30*j-90}) scale(${.46+roll(70)/100})">${leaf}</g>`)+
    group(.52,path('#0a2636','M-48 0Q-9 -25 -41 -111Q-21 -102 10 -43L5 -62L40 -26Q46 -74 65 -72Q49 -17 85 -2Z'))));
  body+=path('#142f3b',`M0 445${tile(width,327,()=>'q68 22 144 14t183 -14')}V540H0Z`);
  body+=group(.65,repeat(Math.ceil(width/16),()=>disk(roll(width),roll(405),roll(3)===1?1.6:1,'#ffd987')));
  return body+path('#122633',`M0 486H${width}V540H0Z`)+tile(width,122,i=>at(i*122,486,1,
    path('#974635','M0 0H122V17L98 27H35L4 20Z M0 27H122V31H0Z')+
    path('#f9a354','M0 0H121V10H0Z M5 18H117L109 22H16Z M0 26H122V28H0Z')+
    path('#ffe797','M0 0H121V4H0Z M0 11H10L5 16Z M113 11H121L118 16Z')+
    path('#37555a','M0 31H122V38Q77 37 69 58H53Q32 35 0 38Z')+
    path('#c36a34','M39 31H77L61 48Z')+disk(60,36,4,'#f7c060')));
}

export function passage(clock:boolean,width:number,seed:number,tint?:string){
  const roll=(n:number)=>(seed=Math.imul(1664525,seed)+1013904223>>>0)%n;
  const scene=clock?hollow(width,roll):cavern(width,roll);
  return svg(width,540,scene+(tint?`<rect width="${width}" height="486" fill="${tint}" opacity=".24"/>`:''));
}
