// The silhouettes are editable 256-square layers. The origin (128,128)
// is shared by the game sprites and the independently downloadable SVGs.
const trim=`<defs>
<linearGradient id="metal" x2=".2" y2="1"><stop stop-color="#fffacc"/><stop offset=".28" stop-color="#ffca51"/><stop offset=".76" stop-color="#b7632c"/><stop offset="1" stop-color="#833b42"/></linearGradient>
<linearGradient id="glaze" x2=".45" y2="1"><stop stop-color="#e9fff1"/><stop offset=".32" stop-color="#3ef9eb"/><stop offset="1" stop-color="#125488"/></linearGradient>
<linearGradient id="wood" x2="0" y2="1"><stop stop-color="#ffd283"/><stop offset=".56" stop-color="#ca764c"/><stop offset="1" stop-color="#834051"/></linearGradient>
</defs>`;
const prism=`<g id="splitter" stroke="#211740" stroke-width="7" stroke-linejoin="round">
 <path fill="url(#metal)" d="M128 8 231 145 242 191 151 239 128 223 105 239 14 191 25 145Z"/>
 <path fill="#833448" d="M14 191 128 192 242 191 151 239 128 223 105 239Z"/>
 <path fill="#fff9ce" d="M128 8 231 145 128 35 25 145Z" stroke="none"/>
 <path fill="#702d9a" d="M128 32 214 146 225 182 128 216 31 182 42 146Z"/>
 <g stroke="none">
  <path fill="url(#glaze)" d="M128 38 46 148 128 135Z"/>
  <path fill="#c28dfa" d="M128 38 210 148 128 135Z"/>
  <path fill="#c2ffff" d="M128 38 46 148 74 135Z"/>
  <path fill="#f15cc9" d="M210 148 220 180 128 210 128 135Z"/>
  <path fill="#307de8" d="M46 148 36 180 128 210 128 135Z"/>
  <path fill="#772abe" d="M36 180 128 210 220 180 128 191Z"/>
  <path fill="#fff9ff" d="M128 72 140 122 206 147 142 141 128 189 114 141 50 147 116 122Z"/>
  <path fill="#fff" d="M170 78 176 94 193 100 176 106 170 122 164 106 147 100 164 94Z"/>
 </g>
 <path fill="url(#metal)" d="M82 230 128 173 174 230 155 242 128 214 101 242Z"/>
 <path fill="#fffad3" stroke="none" d="M93 227 128 181 163 227 128 197Z"/>
</g>`;
const burrow=`<g stroke="#432338" stroke-width="6" stroke-linejoin="round">
 <g id="hazel"><path fill="url(#wood)" d="M35 202V69l25-25 24 25v133Zm54 0V54l27-27 25 27v148Zm57 0V66l26-25 25 25v136Z"/>
 <path fill="none" stroke="#964531" d="m61 69-3 36 8 42-3 36m55-125-5 62 8 39-4 26m57-118-7 75 6 35"/>
 <path fill="url(#metal)" d="M27 77h199v25H27Zm0 90h199v25H27Z"/>
 </g><g id="hinge"><path fill="url(#glaze)" d="M17 60h26l12 13v131l-9 19H16V72Z"/>
 <path fill="#ffc453" d="M9 71h48v31H9Zm0 90h48v31H9Z"/>
 </g><g id="latch"><path fill="#24635c" d="M199 123h43v26h-43Z"/>
 <circle fill="#723e77" cx="211" cy="128" r="20"/><circle cx="205" cy="123" r="6" fill="#ffd4e9" stroke="none"/>
 <ellipse cx="128" cy="133" rx="55" ry="52" fill="#735342"/><ellipse cx="128" cy="131" rx="48" ry="45" fill="#235951" stroke="#ffd27c" stroke-width="4"/>
 <path fill="#9bfa83" d="M102 154q-15-48 52-53 8 65-52 53Z"/>
 <path fill="none" stroke="#1f514e" d="m93 163 49-46"/>
 </g></g>`;
const corsair=`<g stroke="#251c41" stroke-width="6" stroke-linejoin="round">
 <g id="mast"><path fill="url(#metal)" d="m116 176 2-151h15l8 151Z"/>
 <path fill="#ef4a76" d="m115 24 1 31-77 11 24-24-17-19Z"/>
 </g><g id="sail"><path fill="url(#glaze)" d="M132 36q63 18 87 94l-80 26Z"/>
 <path fill="#fffde4" d="M112 62q-57 9-70 76l66 15Z"/>
 <path fill="#efab42" d="m93 93-12 18 8 22-26-6 7-18Z"/>
 <path fill="#ffefa4" stroke-width="4" d="m165 66 7 23 21 7-17 12-3 22-11-18-18-6 13-13Z"/>
 </g><g id="dock"><path fill="url(#wood)" d="M12 156q81 14 129 2l104-18-34 54-72 27-88-20Z"/>
 <path fill="#674453" d="M49 182q77 33 157-4l-33 45-55 16-47-14Z"/>
 <path fill="url(#metal)" d="M17 148q98 21 216-14l7 17Q108 196 17 165Z"/>
 <path fill="#97fff8" d="m115 181 26-1-9 41h-14Z"/>
 </g></g>`;
const trench=`<g stroke="#101934" stroke-width="7" stroke-linejoin="round">
 <g id="vent"><path fill="#35568a" d="M19 201l19-53 31-8 7-38 79-6 12 51 31-13 42 66-34 31-124 9Z"/>
 <path fill="#19274d" d="m39 198 38-67 13 73 16-65 47-5-15 77 36-46 49 41-28 18-104 5Z"/>
 <path fill="url(#glaze)" d="M72 112q60-37 88-7l-7 26-66 20Z"/>
 <path fill="#185c78" d="M34 139 117 165 209 138 225 160 117 195 27 161Z"/>
 <path fill="#a7e7d3" d="M48 143 117 168 197 142 200 153 117 181 44 155Z" stroke="none"/>
 <path fill="#9cfff8" d="m34 143 28-15 16 21-33 16Zm146-5 26-15 18 17-32 17Z"/>
 </g><g id="bubbles" fill="url(#glaze)">
 <circle cx="148" cy="55" r="40"/><circle cx="76" cy="60" r="23"/><circle cx="192" cy="106" r="17"/>
 <path d="M125 50q5-14 18-15M67 58q3-7 9-7" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>
 </g><path fill="#fca6ff" d="M93 195q14 4 23 21l5-43 17-9-3 33 17-13 12 10-35 34-35-14Z"/>
</g>`;
const cinder=`<g stroke="#1b1b32" stroke-width="7" stroke-linejoin="round">
 <g id="frame"><path fill="url(#metal)" d="M18 228V61l27-24h165l28 23v168h-39V90H58v138Z"/>
 <path fill="#544155" d="M9 209h57v28H9Zm181 0h57v28h-57Z"/>
 <path fill="#2a2236" d="m22 122 32-20v18l-32 20Zm0 40 32-20v18l-32 20Zm179-44 32-20v18l-32 20Zm0 40 32-20v18l-32 20Z"/>
 <path fill="#fff3b1" d="M19 61h218v26H19Z"/>
 <path fill="#de7830" stroke-width="4" d="M19 62 45 39 71 39 42 62ZM187 39 211 39 237 62 213 62Z"/>
 <path fill="#fff9cb" stroke="none" d="M21 92h7v101h-7Zm181 0h7v101h-7Z"/>
 <path fill="#995336" d="M18 178h39v30H18Zm181 0h39v30h-39Z"/>
 <path stroke="#d8e1e2" stroke-width="5" d="M20 215h37m141 0h37"/>
 </g><g id="hose"><path fill="none" stroke="#18cdd7" stroke-width="11" d="M204 94q-39 15-23 74t-24 45l-5-44"/>
 <rect x="134" y="137" width="34" height="44" rx="6" fill="#347ba5"/>
 </g><g id="wrench"><path fill="#34354b" d="M77 19h105l12 17-8 63-58 26-61-26-4-63Z"/>
 <path fill="#fff4a2" stroke="none" d="M97 80 133 52Q132 30 159 28L151 43 160 52 174 42Q173 69 151 68L115 100Q103 110 93 96Q87 87 97 80Z"/>
 <circle cx="105" cy="91" r="6" stroke="none" fill="#34354b"/>
 </g></g>`;
export const ornaments={prism:trim+prism,burrow:trim+burrow,corsair:trim+corsair,trench:trim+trench,cinder:trim+cinder};
