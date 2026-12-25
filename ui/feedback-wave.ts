import {pcm16,formatName} from '../api/wav';

const bins=640;
const db=(value:number)=>value?(20*Math.log10(value/32768)).toFixed(1)+' dBFS':'Silent';

// Summarize the extremes across channels. A downmix would hide opposite-phase
// samples. Both lanes share a single scale, including for a very quiet edit.
function measure(bytes:ArrayBuffer){
  const {f,start,frames}=pcm16(new Uint8Array(bytes)),data=new DataView(bytes);
  const high=new Int32Array(bins),low=new Int32Array(bins);
  let energy=0,peak=0,peakFrame=0;
  for(let frame=0;frame<frames;frame++){
    const i=Math.floor(frame*bins/frames);
    for(let c=0;c<f.channels;c++){
      const sample=data.getInt16(start+2*(frame*f.channels+c),true);
      high[i]=Math.max(high[i],sample);
      low[i]=Math.min(low[i],sample);
      if(Math.abs(sample)>peak){peak=Math.abs(sample);peakFrame=frame;}
      energy+=sample*sample;
    }
  }
  function path(scale:number){
    const y=(value:number)=>Math.round(500-460*value/scale);
    return Array.from(high,(v,i)=>'M'+i+' '+y(v)+'V'+y(low[i])).join('');
  }
  return {frames,rate:f.rate,format:formatName(f),peak,path,
    rms:db(Math.sqrt(energy/(frames*f.channels))),peakLevel:db(peak),peakMs:Math.round(1000*peakFrame/f.rate)};
}
export function compareWaves(original:ArrayBuffer,candidate:ArrayBuffer){
  const a=measure(original),b=measure(candidate);
  if(a.frames!==b.frames||a.format!==b.format)throw Error('Incompatible waveforms');
  const max=Math.max(1,a.peak,b.peak);
  return {duration:a.frames/a.rate,format:a.format,lanes:[a,b].map((v,i)=>({
    label:i?'B':'A',title:i?'AI copy':'Original',path:v.path(max),rms:v.rms,peak:v.peakLevel,peakMs:v.peakMs
  }))};
}
