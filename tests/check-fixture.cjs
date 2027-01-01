'use strict';
const {createHash}=require('node:crypto');
const {serialize}=require('../dist/api/glb');
const hash=b=>createHash('sha256').update(b).digest('hex');

function fixture(triangles,padding=0){
  const header=Buffer.alloc(20);header.write('glTF');header.writeUInt32LE(2,4);header.write('JSON',16);
  const bin=Buffer.alloc(36+6*triangles+padding);
  bin.writeFloatLE(1,12);bin.writeFloatLE(1,28);
  // One visible triangle and cheap degenerate faces to cross the density rule.
  bin.writeUInt16LE(1,38);bin.writeUInt16LE(2,40);
  return serialize(header,{asset:{version:'2.0'},buffers:[{byteLength:bin.length}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:bin.length-36}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',max:[1,1,0],min:[0,0,0]},
      {bufferView:1,componentType:5123,count:3*triangles,type:'SCALAR'}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]},{primitives:[{attributes:{POSITION:0}}]}],
    nodes:[{name:'Panel',mesh:0},{name:'Latch',mesh:1,translation:[1,0,0]}],scenes:[{nodes:[0,1]}],scene:0},[bin]);
}

module.exports={fixture,hash};

const {join}=require('node:path');
const fs=require('node:fs');
// Deliberately identical project names, asset paths and original model bytes.
module.exports.game=function game(root,profile,label){
  const file='assets/door.glb',original=fixture(110000),candidate=fixture(2000);
  fs.mkdirSync(join(root,'assets'),{recursive:true});
  fs.writeFileSync(join(root,'project.godot'),'config_version=5\n[application]\nconfig/name="Workshop"\n');
  fs.writeFileSync(join(root,file),original);
  const pair={file,name:'Door',source:hash(original),digest:hash(candidate),dependencies:{},bytes:original.length,
    optimized:candidate.length,originalTriangles:110001,triangles:2001,caution:label+'. Separate latch from panel.',clips:[],joints:0};
  const dir=join(profile,'optimizations',hash(root).slice(0,16)),index=join(dir,'index.json');
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(join(dir,pair.digest+'.glb'),candidate);
  fs.writeFileSync(index,JSON.stringify({game:'Workshop',items:[{...pair,note:'private-canary-note',preference:'private-canary-choice'}]}));
  return {root,dir,file,index,pair,original,candidate};
};
