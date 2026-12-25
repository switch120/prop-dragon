export type WaveFormat={rate:number; channels:number; bits:number; pcm:boolean};

// Inspect original bytes. AudioContext resamples on decode.
export function waveFormat(data:Uint8Array):WaveFormat|undefined{
  const v=new DataView(data.buffer,data.byteOffset,data.byteLength);
  if(v.byteLength<36||v.getUint32(0)!==0x52494646||v.getUint32(8)!==0x57415645)return;
  for(let i=12;i+8<=v.byteLength;){
    const size=v.getUint32(i+4,true);
    if(v.getUint32(i)===0x666d7420){
      if(size<16||i+24>v.byteLength)return;
      const channels=v.getUint16(i+10,true),rate=v.getUint32(i+12,true),bits=v.getUint16(i+22,true);
      if(channels&&rate&&bits)return {channels,rate,bits,pcm:v.getUint16(i+8,true)===1};
      return;
    }
    i+=8+size+(size&1);
  }
}
export function formatName(w:WaveFormat){
  return (w.rate/1000)+' kHz · '+(w.channels===1?'Mono':w.channels===2?'Stereo':w.channels+' channels')+
    ' · '+w.bits+'-bit'+(w.pcm?' PCM':'');
}

// Use original frame counts and amplitudes for both rendering and A/B display.
// Walk RIFF chunks so optional metadata and padding never become samples.
export function pcm16(source:Uint8Array){
  const f=waveFormat(source);
  const view=new DataView(source.buffer,source.byteOffset,source.byteLength);
  if(f?.pcm&&f.bits===16&&f.channels<=2&&view.getUint32(4,true)+8===source.length){
    for(let i=12;i+8<=source.length;){
      const size=view.getUint32(i+4,true);
      if(i+8+size>source.length)break;
      if(view.getUint32(i)===0x64617461&&size&&size%(2*f.channels)===0)
        return {f,start:i+8,frames:size/(2*f.channels)};
      i+=8+size+(size&1);
    }
  }
  throw Error('Expected a mono or stereo PCM16 WAV.');
}
