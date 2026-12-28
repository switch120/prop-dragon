// Share the same vector artwork between the Studio canvas, Godot and downloads.
const repeat=(n:number,make:(i:number)=>string)=>Array.from({length:n},(_,i)=>make(i)).join('');
const svg=(w:number,h:number,body:string)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const shade=(name:string,a:string,b:string)=>`<linearGradient id="${name}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
function wheel(x:number,y:number,size:number,ink:string){
  return `<g transform="translate(${x} ${y}) scale(${size/100})" fill="${ink}">
    ${repeat(16,i=>`<path transform="rotate(${i*22.5})" d="M-10 -69l4 -22h12l4 22Z"/>`)}
    <g fill="none" stroke="${ink}"><circle r="69" stroke-width="14"/><circle r="50" stroke-width="3"/>
    <path stroke-width="11" d="M-68 0H68M0 -68V68M-48 -48L48 48M48 -48L-48 48"/></g><circle r="20"/></g>`;
}

export function iceOrGear(clock:boolean){
  return svg(256,256,clock?`<defs>${shade('cu','#ffdf85','#ac4d21')}</defs>
    <g stroke="#28172c" stroke-width="6" stroke-linejoin="round" fill="url(#cu)">
    <path d="M39 30H217V192L185 230L156 193L128 230L99 193L70 230L39 192Z"/>
    <path d="M29 38H227V64H29ZM29 157H227V181H29Z"/><circle cx="128" cy="109" r="86" fill="#273344"/>
    ${wheel(128,109,75,'#ffba60')}<circle cx="128" cy="109" r="36"/><path fill="#9df6cf" d="M128 78L145 119H111Z"/></g>
    ${repeat(4,i=>`<circle cx="${45+166*(i%2)}" cy="${51+117*(i>>1)}" r="6" fill="#613037"/>`)}`:
    `<defs>${shade('ice','#e4fffc','#3382d2')}</defs>
    <path d="M7 86L26 66 94 62 114 70 133 57 226 68 249 84 239 134 218 142 208 170 191 143 151 155 138 193 124 144 67 155 42 182 29 135 12 126Z" fill="url(#ice)" stroke="#192646" stroke-width="7"/>
    <path d="M7 86L26 66 94 62 114 70 133 57 226 68 249 84 231 104 130 94 77 104 20 99Z" fill="#f2ffff"/>
    <path d="M26 112L50 153 87 114 130 100 121 130 143 183 162 118 222 111 194 131 158 141 138 191 123 142 67 154 43 177Z" fill="#3172b6"/>
    <path d="M114 70L148 87 119 113 141 132 128 153M119 113L85 122 70 139" stroke="#25518a" stroke-width="6" fill="none"/>`);
}

export function passage(clock:boolean,width:number,seed:number,tint?:string){
  const roll=(n:number)=>((seed=Math.imul(1664525,seed)+1013904223>>>0)%n);
  const sky=clock?['#142436','#b17952','#ffe49c']:['#131432','#404188','#9eeada'];
  const ink=clock?'#192932':'#121e41', mid=clock?'#355149':'#25447a',lit=clock?'#ffd270':'#acf8ec';
  const far=repeat(Math.ceil(width/100)+1,i=>{
    const x=i*100,h=115+roll(150);
    return clock?`<path d="M${x} 445v-${h}l28 -46 30 46v${h}" fill="#493743"/>
      ${repeat(6,j=>`<path d="M${x+9+17*(j%3)} ${461-h+22*(j>>1)}v14h7v-14Z" fill="#ffdfa2"/>`)}`:
      `<path d="M${x-156} 409l156 -${h} 148 ${h}" fill="#545897"/><path d="M${x-50} ${409-h*.68}l50 -${h*.32} 51 ${h*.34} -42 -22 -18 15 -9 -15Z" fill="#9daee5"/>`;
  });
  // Small landmarks break up the repeated shelves and give players a visual
  // reference for finding a missed pair on the way back.
  const landmarks=repeat(Math.ceil(width/480),i=>{
    const x=120+i*474+roll(96), y=320+roll(71);
    if(clock)return `<g transform="translate(${x} ${y})">
      <path d="M-126 96Q0 20 121 33V185H-126Z" fill="#223c42"/>
      <path d="M14 25H83V5H14ZM29 -18H67V4H29Z" fill="#7d4c39" stroke="#452537" stroke-width="4"/>
      <path d="M-40 152L-27 -15H12L27 143Z" fill="#422f32"/>
      <path d="M-30 57L-20 -7L-12 21L-4 1V64Z" fill="#815043"/>
      ${wheel(-7,-33,56,'#633833')}<circle cx="-7" cy="-33" r="8" fill="#eba744"/>
      ${repeat(4,j=>`<path fill="none" stroke="#8f543e" stroke-width="6" d="M${j*13+30} 112V${32+j*5}"/>`)}
      <path d="M-58 96L-34 0L-25 81L-4 64L-8 123Z" fill="#29393a"/></g>`;
    return `<g transform="translate(${x} ${y})">
      <path fill="#313e76" d="M-240 86Q-61 24 63 37T351 15V179H-240Z"/>
      <path d="M-194 72Q-71 26 66 36T248 13Q142 72 48 51T-194 72Z" fill="#79a7db"/>
      ${repeat(10,j=>`<g transform="translate(${24*j-190} ${39+roll(25)}) scale(${(48+roll(56))/100})"><path d="M0 -130L-24 -76H-14L-33 -39H-24L-47 1H46L24 -39H33L14 -76H24Z" fill="#253263"/>
        <path d="M0 -130L-24 -76L-10 -83L0 -79L7 -85L16 -80L6 -104ZM-21 -61L-33 -39L-12 -47L-3 -39L18 -46L26 -42L9 -54L-5 -48Z" fill="#6da6ca"/></g>`)}
      <g transform="translate(${60+roll(40)} 16) scale(${i%2?1:.7})">
        <path fill="#192449" d="M-55 36V-31L-13 -63H30L53 -28V36Z"/>
        <path fill="#492d57" d="M-53 36V-28L-14 -61L13 -27V36Z"/>
        <path d="M-67 -20L-14 -71L32 -66L67 -18L13 -20L-14 -52Z" fill="#addde8"/>
        <path d="M-39 6V-18H-15V6ZM25 10V-13H40V10Z" fill="#ffbc63"/>
        <path d="M-27 9V-18M-39 -6H-10" stroke="#442854" stroke-width="4"/></g>
    </g>`;
  });
  const skyline=repeat(Math.ceil(width/480)+1,i=>{
    const x=i*480,y=42+roll(60);
    return clock?`<path fill="none" stroke="#263137" stroke-width="6" d="M${x} 27q250 202 480 0"/>
      ${repeat(7,j=>`<path d="M${x+j*60} ${28+Math.round(100*Math.sin(j*.393))}v39" stroke="#292634" stroke-width="3"/><circle cx="${x+j*60}" cy="${67+Math.round(100*Math.sin(j*.393))}" r="6" fill="#ffd177"/>`)}
      <path d="M${x-83} 490q141 -195 32 -490h122q-81 328 57 490Z" fill="${ink}"/>
      ${wheel(x+67,y+112,121,'#402f2f')}${wheel(x-86,y+47,72,'#83543a')}

      <g transform="translate(${x-29} ${y+94})"><path fill="#532f2d" d="M-64 10V-60H69V10Z"/><path fill="#232634" d="M-90 -57Q-18 -87 0 -126Q9 -83 90 -57ZM-89 7H96V19H-89Z"/>
      ${repeat(5,j=>`<path d="M${j*25-57} -8v-25a8 8 0 0 1 16 0v25Z" fill="#ea9657"/>`)}</g>
      ${repeat(13,j=>`<ellipse cx="${x-215+38*j}" cy="${roll(44)}" rx="68" ry="${34+roll(35)}" fill="${j%2?mid:ink}"/>`)}`:
      `<path d="M${x-120} 24Q${x} 245 ${x+200} 92T${x+510} 69" fill="none" stroke="#4fc8b9" stroke-width="30" opacity=".19"/>
      ${repeat(21,j=>`<path d="M${x+24*j} 0v${roll(119)+37}l-40 -165Z" fill="${j%3?ink:mid}"/>`)}
      <path d="M${x} 0h201l-83 40 -31 59 -31 -26Z" fill="${ink}"/>`;
  });
  return svg(width,540,`<defs>${shade('sky',sky[0],sky[1])}${shade('glow',sky[1],sky[2])}${shade('deep',mid,ink)}</defs>
    <path fill="url(#sky)" d="M0 0H${width}V230H0Z"/><path fill="url(#glow)" d="M0 229H${width}V540H0Z"/>
    ${repeat(4,i=>`<circle cx="${650+927*i}" cy="145" r="54" fill="${sky[2]}"/><circle cx="${650+927*i}" cy="145" r="71" fill="none" stroke="${sky[2]}" opacity=".45"/>`)}
    <g opacity=".6">${far}</g>${skyline}
    <path d="M0 401H${width}V540H0Z" fill="url(#deep)"/>
    ${repeat(Math.ceil(width/52),i=>{
      const x=i*52;
      return clock?`<path d="M${x-22} 491q-3 -${roll(122)} 42 -${50+roll(90)}l-7 67q16 -67 58 -70l-24 92Z" fill="${mid}"/>`:
        `<path d="M${x} 485l-13 -${54+roll(101)} 32 -21 21 110 34 23Z" fill="${mid}"/><path d="M${x+1} 460l13 -68 24 67Z" fill="#4064a0"/>`;
    })}
    ${landmarks}
    <path d="M0 285H${width}V486H0Z" fill="${ink}" opacity=".18"/>
    ${repeat(Math.ceil(width/5),()=>`<circle cx="${roll(width)}" cy="${roll(470)}" r="${roll(2)+1}" opacity=".65" fill="${lit}"/>`)}
    ${tint?`<rect width="${width}" height="486" fill="${tint}" opacity=".24"/>`:''}
    <path d="M0 486H${width}V540H0Z" fill="${ink}"/>
    ${repeat(Math.ceil(width/78),i=>`<g transform="translate(${78*i} 486)"><path d="M0 2H76V21L66 32H12L0 24Z" fill="${mid}"/><path d="M0 0H75L69 8H3Z" fill="${lit}"/><path fill="${ink}" d="M6 10H26L17 19Z"/></g>`)}`);
}
