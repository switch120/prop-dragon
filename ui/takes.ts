/** Pure mono editing tools. Trim regions are half-open sample intervals. */
export const takeRate = 48000;
export type Region = {start: number; end: number};
export type Edit = Region & {clean: boolean; normalize: boolean; pitch: number};
export const presets = ['Wood step', 'Gravel step', 'Soft impact', 'Pickup', 'Button', 'Laser', 'Whoosh'] as const;
export type Preset = typeof presets[number];
const valid = (x: number) => Number.isFinite(x) ? x : 0;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, valid(x)));

export function untouched(source: Float32Array): Edit {
  return {start:0, end:source.length, clean:false, normalize:false, pitch:0};
}

export function envelope(samples: Float32Array, bins = 48) {
  let max = 0;
  const bars = Array<number>(bins).fill(0);
  for (let i=0; i<samples.length; i++) {
    const index = Math.floor(i * bins / samples.length);
    bars[index] = Math.max(bars[index], Math.abs(valid(samples[i])));
    max = Math.max(max, bars[index]);
  }
  return bars.map(x => max ? x/max : 0);
}

function playback(length:number,edit:Edit) {
  const first = Math.floor(clamp(edit.start, 0, length));
  const end = Math.floor(clamp(edit.end, first, length));
  const speed = 2 ** (clamp(edit.pitch, -6, 6) / 12);
  return {first,end,speed,frames:Math.round((end-first)/speed)};
}

// Predict the export length without rendering audio for every take in the list.
export function takeFrames(length:number,edit:Edit,rate=takeRate) {
  const {frames}=playback(length,edit);
  return rate===takeRate?frames:Math.max(1,Math.round(frames*rate/takeRate));
}

export function editTake(source: Float32Array, edit: Edit): Float32Array {
  const {first,end,speed,frames}=playback(source.length,edit);
  const output = new Float32Array(frames);
  const fade = Math.min(Math.floor(output.length/3), Math.round(0.003*takeRate));
  const pole = Math.exp(-2*Math.PI*75/takeRate);
  let last = 0, peak = 0;
  for (let i=0; i<output.length; i++) {
    const index = first+i*speed, n = Math.floor(index);
    const a = valid(source[n]), b = valid(source[Math.min(n+1, end-1)]);
    let value = a + (b-a)*(index-n);
    if (edit.clean) {
      last = pole*last + (1-pole)*value;
      value -= last;
    }
    if (fade) value *= Math.min(1, i/fade, (output.length-1-i)/fade);
    output[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  // Leave silence silent. Never amplify already-quiet room tone by more than 24 dB.
  const gain = peak && edit.normalize ? Math.min(10**(24/20), 10**(-3/20)/peak) : 1;
  for (let i=0; i<output.length; i++) output[i] = clamp(output[i]*gain, -1, 1);
  return output;
}

/** Estimate separate steps from short-time energy, with a 90 ms quiet gap.
 * A heel strike and its toe usually belong to a single take. */
export function findSteps(samples: Float32Array): Region[] {
  const hop = takeRate/100;
  const rms: number[] = [];
  for (let i=0; i<samples.length; i+=hop) {
    let power = 0;
    const end = Math.min(i+hop, samples.length);
    for (let k=i; k<end; k++) power += valid(samples[k])**2;
    rms.push(Math.sqrt(power/(end-i)));
  }
  if (!rms.length) return [];
  const levels = rms.slice().sort((a,b)=>a-b);
  const threshold = Math.max(0.002, levels[Math.floor(0.12*levels.length)]*3.5, levels.at(-1)!*0.115);
  const regions: Region[] = [];
  let start = -1, last = -1;
  for (let i=0; i<rms.length+9; i++) {
    if (rms[i] >= threshold) {
      if (start < 0) start = i;
      last = i;
    }
    if (start >= 0 && i-last >= 9) {
      if (last > start) regions.push({
        start:Math.max(0, (start-3)*hop),
        end:Math.min(samples.length, (last+7)*hop),
      });
      start = -1;
    }
  }
  return regions;
}

/** A new seed changes the transients. A given recipe can be recreated exactly. */
export function synthesize(preset: Preset, seed: number, pitch: number, seconds: number): Float32Array {
  const length = clamp(seconds, 0.12, 2);
  const output = new Float32Array(Math.round(length*takeRate));
  const tone = 2 ** (clamp(pitch, -12, 12)/12);
  let state = seed >>> 0;
  const random = () => {
    state = (Math.imul(1664525, state)+1013904223) >>> 0;
    return state / 4294967296;
  };
  const base = tone*(0.96+random()*0.08);
  function partial(offset: number, hz: number, gain: number, decay: number, drop=0) {
    const start = Math.round(offset*output.length);
    for(let i=start; i<output.length; i++){
      const t=(i-start)/takeRate, phase=hz*t+drop*0.032*(1-Math.exp(-t/0.032));
      output[i] += gain*Math.sin(2*Math.PI*base*phase)*Math.min(1,t*510)*Math.exp(-t/(length*decay));
    }
  }
  function noise(offset:number, cutoff:number, gain:number, decay:number, rise=0.005) {
    const start = Math.round(offset*output.length);
    const blend = 1-Math.exp(-2*Math.PI*cutoff*base/takeRate);
    let low = 0;
    for(let i=start; i<output.length; i++) {
      const t=(i-start)/output.length;
      low += ((random()*2-1)-low)*blend;
      output[i] += low*gain*Math.min(1,t/rise)*Math.exp(-t/decay);
    }
  }
  switch(preset) {
    case 'Wood step':
    case 'Gravel step':
      partial(0,91,0.55,0.095,86);
      noise(0,520,2.7,0.15);
      noise(0.16,3800,1.1,0.073,0.025);
      if(preset==='Wood step') {
        partial(0,192,0.33,0.19); partial(0,518,0.14,0.094); noise(0,2100,1.8,0.038);
      } else {
        for(let i=0;i<24;i++) noise(random()*0.56,2900+random()*3900,0.65+random(),0.014);
      }
      break;
    case 'Soft impact':
      partial(0,59,1,0.21,180); noise(0,740,1.6,0.12); noise(0,5400,0.56,0.04); break;
    case 'Pickup':
      [440, 659.25, 880].forEach((hz,i)=>{ partial(i*0.16,hz,0.65,0.18); partial(i*0.16,hz*2.01,0.12,0.098); });
      break;
    case 'Button':
      partial(0,712,0.77,0.083,180); partial(0.061,1090,0.35,0.113); noise(0,4800,0.25,0.019); break;
    case 'Laser':
      partial(0,83,0.77,0.17,2300); partial(0.072,173,0.29,0.19,1820); noise(0,5100,1,0.06); break;
    case 'Whoosh':
      noise(0,970,2,0.25,0.39); noise(0.19,4700,0.44,0.15,0.256); break;
  }
  return editTake(output, {...untouched(output), normalize:true});
}

/** RIFF PCM, one 16-bit little-endian sample per frame. */
export function waveFile(pcm: Float32Array, rate=takeRate): ArrayBuffer {
  if(!Number.isInteger(rate)||rate<8000||rate>96000)throw Error('Unsupported WAV sample rate.');
  const buffer = new ArrayBuffer(44 + pcm.length*2);
  const view = new DataView(buffer);
  const text = (offset:number, s:string) => {
    for(let i=0;i<s.length;i++) view.setUint8(offset+i,s.charCodeAt(i));
  };
  const u16 = (offset:number,v:number)=>view.setUint16(offset,v,true);
  const u32 = (offset:number,v:number)=>view.setUint32(offset,v,true);
  text(0,'RIFF');u32(4,buffer.byteLength-8);text(8,'WAVEfmt ');
  u32(16,16);u16(20,1);u16(22,1);u32(24,rate);u32(28,rate*2);
  u16(32,2);u16(34,16);text(36,'data');u32(40,pcm.length*2);
  for(let i=0;i<pcm.length;i++){
    const value=clamp(pcm[i],-1,1);
    view.setInt16(44+i*2,Math.round(value*(value<0?32768:32767)),true);
  }
  return buffer;
}
