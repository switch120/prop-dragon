// Original, editable vector props. Keep the same 256px artboard and center
// pivot in native exports and the browser's independent model downloads.
import {ornaments} from './atlas-ornaments';
const jar=`<defs>
  <linearGradient id="glass"><stop stop-color="#b869ae"/><stop offset=".22" stop-color="#ffcff9"/><stop offset=".72" stop-color="#ff92cc"/><stop offset="1" stop-color="#ac629a"/></linearGradient>
  <linearGradient id="berry" x2=".3" y2="1"><stop stop-color="#ff325e"/><stop offset=".52" stop-color="#cf114c"/><stop offset="1" stop-color="#8e1452"/></linearGradient>
  <linearGradient id="brass" x2="0" y2="1"><stop stop-color="#ffefa6"/><stop offset=".45" stop-color="#ffbd45"/><stop offset="1" stop-color="#dc6e21"/></linearGradient>
</defs>
<g stroke="#4d1739" stroke-linejoin="round" stroke-width="7">
  <path fill="url(#glass)" d="M63 57h130v25c15 6 25 19 25 37v78q0 33-27 37-67 11-126 0-27-5-27-37v-78q0-24 25-37Z"/>
  <path fill="url(#berry)" d="M50 122q24-21 63-10t62-2q25-11 31 5v79q0 23-22 27-61 10-111 0-23-3-23-27Z" stroke-width="3"/>
  <g stroke="none" fill="#ff7c91">
    <circle cx="78" cy="130" r="6"/><circle cx="63" cy="139" r="3"/><circle cx="192" cy="129" r="6"/><circle cx="183" cy="201" r="4"/><circle cx="80" cy="200" r="3"/>
  </g>
  <path fill="#ffeaaa" stroke-width="4" d="M52 146q40 15 76 8t76-10v38q-31-7-75 6t-77-6Z"/>
  <circle cx="128" cy="165" r="43" fill="#ffe9b2" stroke-width="5"/>
  <circle cx="128" cy="165" r="37" fill="#87173e" stroke="#e39239" stroke-width="2"/>
  <g stroke="#711333" fill="#ff4b65" stroke-width="2">
    <circle cx="117" cy="166" r="11"/><circle cx="138" cy="166" r="11"/><circle cx="130" cy="181" r="10"/><circle cx="126" cy="162" r="9"/>
    <path d="M129 157q-23 1-24-14 16-2 22 8 2-14 21-13-3 16-19 19Z" fill="#8dde8f"/>
  </g>
  <path d="M49 44q0-21 20-22 62-8 119 0 19 3 19 22v19q-78 14-158 0Z" fill="url(#brass)"/>
  <ellipse cx="128" cy="29" rx="77" ry="14" stroke-width="4" fill="#ffe69d"/>
  <path fill="url(#brass)" d="M52 52q79 13 152 0l17 32q-9 16-25 7-10 14-25 3-12 16-28 4-16 15-31 0-15 13-28-4-15 12-26-3-13 8-23-7Z"/>
  <path d="M72 65l-6 18m26-16-3 19m21-17-1 18m36-19 1 19m19-19 2 18m21-21 6 17" fill="none" stroke-linecap="round" stroke="#ffefa7" stroke-width="6"/>
  <path d="M54 126q0-13 10-19m-8 83q1 17 9 21m118 16 10-4" fill="none" stroke="#fff8dd" stroke-linecap="round"/>
</g>`;

const hut=`<defs>
  <linearGradient id="nightwood" x2="0" y2="1"><stop stop-color="#883f38"/><stop offset="1" stop-color="#422236"/></linearGradient>
  <linearGradient id="snowcap" x2="0" y2="1"><stop stop-color="#fffef3"/><stop offset=".56" stop-color="#dcfaff"/><stop offset="1" stop-color="#79b3d5"/></linearGradient>
  <radialGradient id="hearth" cx=".5" cy=".9" r=".9"><stop stop-color="#fff7ab"/><stop offset=".5" stop-color="#ee802b"/><stop offset="1" stop-color="#5e2f49"/></radialGradient>
</defs>
<g stroke="#232342" stroke-width="6" stroke-linejoin="round" stroke-linecap="round">
  <path id="rear-wall" fill="url(#nightwood)" d="m18 194 58-126 91-14 69 127-9 31-94 13Z"/>
  <path id="warmth" fill="url(#hearth)" d="m35 199 58-123 75-9-17 66-23 85Z"/>
  <path fill="#663446" d="m129 213-30-135 72-14 66 121-5 25-87 15Z"/>
  <path fill="#f4ac59" d="M29 192l105 10-4 23-108-14Z"/>
  <g id="ribs" stroke="#985044" stroke-width="8">
    <path d="m116 90 36 123m-14-123 36 120M157 89l44 119m-23-122 43 116"/>
  </g>
  <g stroke-width="10">
    <path d="m27 208 64-148m46 158L77 58m143 143L161 44" fill="none" stroke-width="20"/>
    <path d="m27 208 64-148m46 158L77 58m143 143L161 44" fill="none" stroke="#de8152"/>
  </g>
  <path id="roof" fill="url(#snowcap)" d="M67 76q-7-20 12-25 7-16 27-10 10-14 34-9 21-13 37 2l58 103q8 20-17 17-3 18-21 14-13 15-30 8-10 25-36 14l-24-54-18-37q-7-22-22-23Z"/>
  <path d="m132 58 22 45m12 17 16 34m-17-95 38 66" stroke="#94d2e9" stroke-width="7"/>
  <path fill="url(#snowcap)" d="M82 65Q59 55 49 95q-13 3-15 29 0 10 17 11l26-47q11-12 20 19l34 79q18 23 27-8l-9-11-36-85q-12-21-31-17Z"/>
  <path d="m82 122 2 25" fill="none" stroke-width="4"/>
  <path d="m68 145 29 1-3 34-25-1Z" fill="#ffd972" stroke-width="4"/>
  <path d="m77 154 1 16" stroke="#fffde0" stroke-width="7"/>
  <path fill="url(#snowcap)" d="M14 205q20-17 38 1 9 11 36 6 35 1 51-11 12-8 35 1 20-7 39-9 19-5 31 10 6 9-4 14-68 24-134 16-112-3-92-28Z"/>
</g>`;

export type Extra='prism'|'burrow'|'corsair'|'trench'|'cinder';
export type Bonus='jam'|'shelter'|Extra;
export const bonusId=(name:Extra|'batter'|'kindle'):Bonus=>name==='batter'?'jam':name==='kindle'?'shelter':name;
export function ornament(id:Bonus){
  const art=id==='jam'?jar:id==='shelter'?hut:ornaments[id];
  return new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${art}</svg>`);
}

// Deterministic one-shot game effects, never decoded from player content.
// The shelter cue rolls a snow gust into quiet air. Jam releases two bubbles.
export type BonusSound=Bonus|'relay';

// Spring catch, then the heavier bolt seating. The metal body resonates at
// inharmonic frequencies. Both impacts use the same seeded mechanical noise.
function latch(t:number,noise:number){
  const ring=(x:number,hz:number,damping:number)=>Math.sin(2*Math.PI*hz*x)*Math.exp(-damping*x);
  const catchClick=(.36*noise+.22*ring(t,3170,35))*Math.exp(-118*t)+.27*ring(t,741,60);
  const x=t-.064;
  if(x<0)return catchClick;
  const bolt=.32*noise*Math.exp(-130*x)+.35*ring(x,263,52);
  const brass=.27*ring(x,1237,12)+.18*ring(x,2169,18)+.11*ring(x,3627,36);
  return catchClick+Math.min(1,x*1100)*(bolt+brass);
}

const duration={jam:.32,shelter:1.4,relay:.48,prism:.92,burrow:.38,corsair:.7,trench:.52,cinder:.54};
export function nightCue(id:BonusSound){
  const rate=22050,frames=Math.round(rate*duration[id]);
  const result=new Uint8Array(44+frames*2),view=new DataView(result.buffer);
  const field=(index:number,name:string)=>result.set(new TextEncoder().encode(name),index);
  field(0,'RIFF');field(8,'WAVEfmt ');field(36,'data');
  for(const [offset,value] of [[4,result.length-8],[16,16],[24,rate],[28,rate*2],[40,frames*2]])view.setUint32(offset,value,true);
  for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]])view.setUint16(offset,value,true);
  let seed=5728,air=0;
  for(let i=0;i<frames;i++){
    const t=i/rate;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    const pop=(x:number,f:number)=>x<0?0:Math.min(1,x*420)*Math.exp(-32*x)*Math.sin(6.283*x*(f+1520*x));
    air+=(.18-.16*i/frames)*(noise-air);
    const ring=(x:number,hz:number,d:number)=>x<0?0:Math.sin(2*Math.PI*hz*x)*Math.exp(-d*x);
    const signal=id==='prism'?.34*ring(t,1195,8)+.21*ring(t,2851,12)+.29*ring(t-.058,1953,6):
      id==='burrow'?.5*latch(t*1.3,noise)+.5*ring(t-.138,161,38)+.28*ring(t-.17,388,29):
      id==='corsair'?air*(.23+.65*Math.cos(t*18)**8)*Math.min(1,t*30)+.24*ring(t-.175,83,31)+.21*ring(t-.34,65,31):
      id==='trench'?.58*pop(t,93)+.64*pop(t-.152,234)+.55*pop(t-.205,122)+air*.27:
      id==='cinder'?.36*ring(t,89,34)+.4*noise*Math.exp(-54*t)+.41*ring(t-.25,114,27)+.29*ring(t-.26,488,23)+.18*air:
      id==='relay'?latch(t,noise):
      id==='jam'?pop(t,385)+.7*pop(t-.109,218)+noise*Math.exp(-47*t)*.27:
      air*Math.min(1,t*20)*Math.exp(-1.7*t)*(1+.28*Math.sin(15*t));
    view.setInt16(44+i*2,Math.round(26500*signal*Math.min(1,(frames-i)/400)),true);
  }
  return result;
}
