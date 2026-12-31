import {parse} from './glb';
import {decodeRaster} from './thumbnail-image';

type Status='pass'|'hold'|'unavailable';
type Model=ReturnType<typeof parse>;
type Ref={index:number;texCoord?:number;extensions?:unknown};
type Material={
  name?:string;alphaMode?:string;alphaCutoff?:number;normalTexture?:Ref&{scale?:number};
  pbrMetallicRoughness?:{baseColorFactor?:number[];baseColorTexture?:Ref;roughnessFactor?:number;metallicFactor?:number};
};
type Field=string|number|boolean|null;
type Change={material:string;field:string;from:Field;to:Field};
export type MaterialReport={
  status:Status;reason:string;compared:number;changes:Change[];omitted:number;
};
export type LightReport={
  status:Status;reason:string;maps:number;worst?:{material:string;changed:number;meanError:number;relief:number[];reversedAxes:string[]};
};
function ensure(ok:unknown):asserts ok {
  if(!ok)throw Error('Unsupported material comparison');
}

// Only compare materials used by primitives. Index changes with updated bindings
// are harmless. Never pair two different materials by their array positions.
function used(model:Model) {
  const table=new Map<number,Material>(),bindings:number[]=[];
  for(const mesh of model.meshes)for(const p of mesh.primitives as {material?:number}[]){
    const id=p.material??-1;
    table.set(id,id<0?{}:model.materials[id]);
    bindings.push(id);
    ensure(table.size<=64&&bindings.length<=16384);
  }
  const keyed=new Map<string,Material>(),keys=new Map<number,string>();
  for(const [id,m] of table){
    const key=table.size===1?'single':id===-1?'default':typeof m.name==='string'&&m.name.trim()?'named/'+m.name:'';
    ensure(key&&!keyed.has(key));
    keyed.set(key,m);keys.set(id,key);
  }
  return {keyed,bindings:bindings.map(i=>keys.get(i))};
}

function image(model:Model,ref?:Ref){
  if(!ref)return;
  const textures=model.doc.textures as {source:number}[],images=model.doc.images as {bufferView:number;uri?:string}[];
  const img=images[textures[ref.index].source];
  ensure(!ref.extensions&&(ref.texCoord??0)===0&&img.uri===undefined);
  const v=model.views[img.bufferView],offset=Number(v.byteOffset??0);
  return model.bin.subarray(offset,offset+Number(v.byteLength));
}
function describe(model:Model,m:Material){
  const p=m.pbrMetallicRoughness,mode=m.alphaMode??'OPAQUE',scale=m.normalTexture?.scale??1;
  ensure(m.normalTexture?.scale!==null&&m.alphaCutoff!==null&&m.alphaMode!==null);
  const cutoff=m.alphaCutoff??.5;
  ensure(['OPAQUE','MASK','BLEND'].includes(mode)&&Number.isFinite(scale)&&Math.abs(scale)<=1000);
  ensure(Number.isFinite(cutoff)&&cutoff>=0);
  const normal=image(model,m.normalTexture),base=image(model,p?.baseColorTexture);
  return {normal,fields:{
    alphaMode:mode,alphaFactor:p?.baseColorFactor?.[3]??1,maskCutoff:mode==='MASK'?cutoff:null,
    normalScale:normal?scale:null,normalUsesBaseColorImage:normal?!!base&&normal.equals(base):null,
    roughness:p?.roughnessFactor??1,metallic:p?.metallicFactor??1
  }};
}

// Relight decoded tangent-space samples, not compressed bytes. Use a common
// strength so an intentional strength edit cannot hide a damaged map. Opposite
// light directions expose flipped channels even on nearly flat surfaces.
async function relight(a:Buffer,b:Buffer,material:string){
  const [left,right]=await Promise.all([decodeRaster(a),decodeRaster(b)]);
  ensure(left&&right);
  const w=Math.min(left.width,right.width),h=Math.min(left.height,right.height);
  const sample=(tex:typeof left,x:number,y:number)=>{
    const i=4*(Math.floor((y+.5)*tex.height/h)*tex.width+Math.floor((x+.5)*tex.width/w));
    const u=tex.data[i]-127.5,v=tex.data[i+1]-127.5,z=tex.data[i+2]-127.5;
    const mag=Math.sqrt(u*u+v*v+z*z);
    return [u/mag,v/mag,z/mag];
  };
  let changed=0,total=0,src=0,dst=0;
  // A subtle map can reverse highlights without crossing the absolute
  // thresholds. Compare signed responses of opposing lights, discarding
  // near-constant axes where quantization dominates the correlation.
  const axes=['X','Y'].map(name=>({name,a:0,b:0,aa:0,bb:0,ab:0}));
  const light=(x:number,z:number)=>Math.max(0,.96*x+.28*z)*255;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const l=sample(left,x,y),r=sample(right,x,y);
    let peak=0;
    for(let i=0;i<2;i++){
      const lp=light(l[i],l[2]),ln=light(-l[i],l[2]);
      const rp=light(r[i],r[2]),rn=light(-r[i],r[2]);
      peak=Math.max(peak,Math.abs(lp-rp),Math.abs(ln-rn));
      const u=lp-ln,v=rp-rn,axis=axes[i];
      axis.a+=u;axis.b+=v;axis.aa+=u*u;axis.bb+=v*v;axis.ab+=u*v;
      src+=l[i]**2;dst+=r[i]**2;
    }
    total+=peak;
    if(peak>=32)changed++;
  }
  const n=w*h,round=(x:number)=>Math.round(x*100)/100;
  const reversedAxes=axes.filter(({a,b,aa,bb,ab})=>{
    const va=aa-a*a/n,vb=bb-b*b/n;
    return va>=n*9&&vb>=n*9&&(ab-a*b/n)/Math.sqrt(va*vb)<=-.9;
  }).map(axis=>axis.name);
  return {material,reversedAxes,changed:round(100*changed/n),meanError:round(total/n),
    relief:[src,dst].map(sum=>round(100*Math.sqrt(sum/n)))};
}

export async function compareMaterials(source:Buffer,candidate:Buffer){
  const materials:MaterialReport={status:'unavailable',reason:'Material correspondence is incomplete.',compared:0,changes:[],omitted:0};
  const lighting:LightReport={status:'unavailable',reason:'Normal maps could not be verified.',maps:0};
  try{
    const a=parse(source),b=parse(candidate),before=used(a),after=used(b);
    ensure(before.keyed.size===after.keyed.size&&before.bindings.length===after.bindings.length);
    ensure(before.bindings.every((name,i)=>name===after.bindings[i]));
    const issues=new Set<string>();
    const maps:{a:Buffer;b:Buffer;name:string}[]=[];
    for(const [key,m] of before.keyed){
      const next=after.keyed.get(key);
      ensure(next);
      const name=typeof m.name==='string'&&m.name.trim()?m.name.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,48):'Material '+(materials.compared+1);
      const l=describe(a,m),r=describe(b,next),old=l.fields,now=r.fields;
      materials.compared++;
      for(const field of Object.keys(old) as (keyof typeof old)[]){
        if(old[field]===now[field]||field==='alphaFactor'&&old.alphaMode==='OPAQUE'&&now.alphaMode==='OPAQUE')continue;
        if(materials.changes.length<10)materials.changes.push({material:name,field,from:old[field],to:now[field]});
        else materials.omitted++;
      }
      if(old.alphaMode!==now.alphaMode)issues.add('Alpha mode changed.');
      const hidden=(v:typeof old)=>v.alphaMode==='MASK'?v.alphaFactor<(v.maskCutoff??.5):v.alphaMode==='BLEND'&&v.alphaFactor===0;
      if(!hidden(old)&&hidden(now))issues.add('A material became invisible.');
      if(old.normalScale!==null&&old.normalScale!==0){
        if(now.normalScale===null||now.normalScale===0)issues.add('Normal detail disabled.');
        else if(Math.sign(old.normalScale)!==Math.sign(now.normalScale))issues.add('Normal strength reversed.');
      }
      if(now.normalUsesBaseColorImage&&!old.normalUsesBaseColorImage)issues.add('Normal slot now uses the base color image.');
      if(l.normal&&r.normal)maps.push({a:l.normal,b:r.normal,name});
    }
    materials.status=issues.size?'hold':'pass';
    materials.reason=issues.size?Array.from(issues).join(' '):materials.changes.length?
      'Material settings changed. Confirm the intended values.':'No change in the compared settings.';
    let hold=false,peak=-1;
    ensure(maps.length<=16);
    for(const map of maps){
      const sample=await relight(map.a,map.b,map.name);
      const [src,dst]=sample.relief;
      const lost=src>=2&&dst<src*.15;
      const score=Math.max(sample.changed/8,sample.meanError/12,lost||sample.reversedAxes.length?1:0);
      if(score>peak){lighting.worst=sample;peak=score;}
      if(score>=1)hold=true;
      lighting.maps++;
    }
    lighting.status=hold?'hold':'pass';
    lighting.reason=lighting.worst?.reversedAxes.length?
      'Reversed '+lighting.worst.reversedAxes.join(' and ')+' response under opposing tangent-space lights. Check normal-map orientation.':
      !maps.length?'No paired normal maps.':hold?
      'Normal map changed under unit-strength raking light. Inspect shading.':'No large change under unit-strength tangent-space raking light.';
  }catch{
    // Unknown matches and unreadable maps cannot clear a candidate. Keep
    // independently established material holds even if lighting is incomplete.
  }
  return {materials,lighting};
}
