// Pure first-part checks, shared verbatim by the browser and the pilot Lambda.
// No executable formats, archive extraction, remote dependencies or MIME trust.
export function assetFormats(){
  const types={
    glb:['model','model/gltf-binary'],
    wav:['sound','audio/wav'],mp3:['sound','audio/mpeg'],ogg:['sound','audio/ogg'],
    flac:['sound','audio/flac'],m4a:['sound','audio/mp4'],
    mp4:['animation','video/mp4'],mov:['animation','video/quicktime'],webm:['animation','video/webm'],
    png:['rig','image/png'],jpeg:['rig','image/jpeg'],jpg:['rig','image/jpeg'],webp:['rig','image/webp'],
    pdrig:['rig'],pdanimation:['animation'],pdsound:['sound']
  };
  const ext=name=>typeof name==='string'?name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase():'';
  const type=name=>types[ext(name)];
  const kind=name=>type(name)?.[0];
  const mime=name=>type(name)?.[1];
  const limit=name=>!kind(name)?0:!mime(name)||['animation','model'].includes(kind(name))?64*2**20:20*2**20;
  function check(name,b,size){
    if(!Number.isSafeInteger(size)||size<20||size>limit(name)||b.length<20)return false;
    const tag=(i,s)=>[...s].every((c,n)=>b[i+n]===c.charCodeAt(0));
    const view=new DataView(b.buffer,b.byteOffset,b.length);
    switch(ext(name)){
      case 'glb':return tag(0,'glTF')&&view.getUint32(4,true)===2&&view.getUint32(8,true)===size;
      case 'wav':return tag(0,'RIFF')&&tag(8,'WAVE');
      case 'mp3':return tag(0,'ID3')||(b[0]===255&&(b[1]&224)===224);
      case 'ogg':return tag(0,'OggS');
      case 'flac':return tag(0,'fLaC');
      case 'm4a':case 'mp4':case 'mov':return tag(4,'ftyp');
      case 'webm':return view.getUint32(0)===0x1a45dfa3;
      case 'png':return tag(0,'\x89PNG\r\n\x1a\n');
      case 'jpeg':case 'jpg':return tag(0,'\xff\xd8\xff');
      case 'webp':return tag(0,'RIFF')&&tag(8,'WEBP');
      default:{
        if(!tag(0,'PDS1'))return false;
        const end=8+view.getUint32(4,true);
        if(end>2**21||end>b.length||end>size)return false;
        try{
          const d=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(8,end)));
          if(d.kind!==kind(name)||typeof d.title!=='string'||!d.title.trim()||d.title.length>256||
            typeof d.notes!=='string'||!d.meta||typeof d.meta!=='object'||Array.isArray(d.meta))return false;
          if(d.kind==='rig'&&!Array.isArray(d.meta.joints))return false;
          if(d.kind==='animation'&&!Array.isArray(d.meta.tracks))return false;
          if(size===end)return d.kind!=='sound'&&!d.filename;
          return typeof d.filename==='string'&&!/[\/\\\x00-\x1f]/.test(d.filename)&&
            !!mime(d.filename)&&kind(d.filename)===d.kind&&check(d.filename,b.subarray(end),size-end);
        }catch{return false;}
      }
    }
  }
  return {kind,mime,limit,check,extensions:Object.keys(types)};
}
