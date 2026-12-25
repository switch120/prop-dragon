const assert=require('node:assert/strict');
// PNG encoders can finish in different orders. Resolve each buffer view
// through the glTF index before comparing the actual mesh and image pixels.
async function compareMaterials(a,b,exact=false){
  const unpack=bytes=>{
    const end=20+bytes.readUInt32LE(12);
    const scene=JSON.parse(bytes.toString('utf8',20,end));
    const view=i=>{
      const v=scene.bufferViews[i],start=end+8+(v.byteOffset||0);
      return bytes.subarray(start,start+v.byteLength);
    };
    return {scene,view};
  };
  const x=unpack(a),y=unpack(b);
  for(const key of ['accessors','nodes','meshes','materials','textures','samplers'])assert.deepEqual(x.scene[key],y.scene[key]);
  for(const key of ['scenes','scene','asset'])assert.deepEqual(x.scene[key],y.scene[key]);
  for(const item of x.scene.accessors)assert.ok(x.view(item.bufferView).equals(y.view(item.bufferView)));
  assert.equal(x.scene.images.length,y.scene.images.length);
  const sharp=require('sharp');
  for(let i=0;i<x.scene.images.length;i++){
    const pixels=source=>sharp(source.view(source.scene.images[i].bufferView)).raw().toBuffer();
    const [l,r]=await Promise.all([pixels(x),pixels(y)]);
    assert.equal(l.length,r.length);
    let peak=0,changed=0;
    for(let p=0;p<l.length;p++)if(l[p]!==r[p]){peak=Math.max(peak,Math.abs(l[p]-r[p]));changed++;}
    if(exact)assert.equal(changed,0,'Restored texture '+i+' changed');
    assert.ok(peak<=1&&changed<l.length*.01,'Texture '+i+' changed '+changed+' channels by up to '+peak);
  }
}
module.exports={compareMaterials};
