// The silhouettes are editable 256-square layers. The origin (128,128)
// is shared by the game sprites and the independently downloadable SVGs.
const trim=`<defs>
<linearGradient id="metal" x2=".2" y2="1"><stop stop-color="#fffacc"/><stop offset=".28" stop-color="#ffca51"/><stop offset=".76" stop-color="#b7632c"/><stop offset="1" stop-color="#833b42"/></linearGradient>
<linearGradient id="glaze" x2=".45" y2="1"><stop stop-color="#e9fff1"/><stop offset=".32" stop-color="#3ef9eb"/><stop offset="1" stop-color="#125488"/></linearGradient>
<linearGradient id="wood" x2="0" y2="1"><stop stop-color="#ffd283"/><stop offset=".56" stop-color="#ca764c"/><stop offset="1" stop-color="#834051"/></linearGradient>
</defs>`;
const prism=`<g id="splitter" stroke="#14133c" stroke-width="7" stroke-linejoin="round">
 <path fill="url(#metal)" d="m128 11 116 177-116 56L12 188Z"/>
 <path fill="#562899" d="m128 34-99 148 99 45 99-45Z"/>
 <path fill="url(#glaze)" d="M128 34 29 182l103-34Z"/>
 <path fill="#bd8cff" d="m128 34 99 148-95-34Z"/>
 <path fill="#389de4" d="m29 182 103-34-4 79Z"/>
 <path fill="#e84bcf" d="m132 148 95 34-99 45Z"/>
 <path fill="none" stroke="#fffaf7" stroke-width="4" d="m58 120 71 4 15 27 11 20 24 21m-50-68 68 13"/>
 <path fill="#fffab4" stroke="#fff" stroke-width="4" d="m126 83 11 31 27 9-27 9-10 30-10-30-31-10 31-8Z"/>
 <path fill="#fff3cb" d="M128 7 150 32 128 54 106 32Z"/>
 <path fill="url(#metal)" d="m30 155 21 32-16 18L9 189Zm196 0-21 32 16 18 26-16Z"/>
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
 <path fill="#a7fff3" d="M19 61h218v26H19Z"/>
 </g><g id="hose"><path fill="none" stroke="#18cdd7" stroke-width="11" d="M204 94q-39 15-23 74t-24 45l-5-44"/>
 <rect x="134" y="137" width="34" height="44" rx="6" fill="#347ba5"/>
 </g><g id="wrench"><path fill="#34354b" d="M77 19h105l12 17-8 63-58 26-61-26-4-63Z"/>
 <path fill="#ffda65" d="m120 84 22-22-1-21 21-11 1 21-10 22-27 29-24-6-9-26 16-8Z"/>
 </g></g>`;
export const ornaments={prism:trim+prism,burrow:trim+burrow,corsair:trim+corsair,trench:trim+trench,cinder:trim+cinder};
