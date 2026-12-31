import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Document} from '@gltf-transform/core';
import {simplifyPrimitive} from '@gltf-transform/functions';
import {MeshoptSimplifier as meshopt} from 'meshoptimizer';
import {simplifySafely} from './simplify.mjs';

// A 4×4 checkerboard. Neighboring tiles touch in space but sample opposite
// quarters of an atlas. No triangle should interpolate across the middle.
function board(){
 const doc=new Document(),buffer=doc.createBuffer(),primitive=doc.createPrimitive();
 const accessor=(type,array)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array);
 const positions=[],normals=[],uv=[],indices=[];
 for(let row=0;row<4;row++)for(let col=0;col<4;col++){
   const startU=(row+col)%2*.75;
   for(let y=0;y<=4;y++)for(let x=0;x<=4;x++){
     const i=positions.length/3;
     positions.push(col+x/4,row+y/4,0);
     normals.push(0,0,1);
     uv.push(startU+x/16,y/4);
     if(x&&y)indices.push(i-6,i-5,i,i-6,i,i-1);
   }
 }
 primitive.setAttribute('POSITION',accessor('VEC3',new Float32Array(positions)))
   .setAttribute('NORMAL',accessor('VEC3',new Float32Array(normals)))
   .setAttribute('TEXCOORD_0',accessor('VEC2',new Float32Array(uv)))
   .setIndices(accessor('SCALAR',new Uint32Array(indices)));
 return {doc,primitive,accessor};
}

function measure(primitive){
 const indices=primitive.getIndices().getArray(),uv=primitive.getAttribute('TEXCOORD_0').getArray();
 const p=primitive.getAttribute('POSITION').getArray();
 let bridges=0,area=0;
 for(let i=0;i<indices.length;i+=3){
   const a=indices[i],b=indices[i+1],c=indices[i+2];
   const left=uv[2*a]<.5;
   if(left!==(uv[2*b]<.5)||left!==(uv[2*c]<.5))bridges++;
   area+=((p[3*b]-p[3*a])*(p[3*c+1]-p[3*a+1])-(p[3*c]-p[3*a])*(p[3*b+1]-p[3*a+1]))/2;
 }
 return {bridges,area,triangles:indices.length/3};
}

test('heavy reduction keeps the entire surface and never bridges separated UV islands',async()=>{
 const {primitive}=board(),before=measure(primitive);
 assert.deepEqual(before,{bridges:0,area:16,triangles:512});
 await simplifySafely(primitive,.11);
 const after=measure(primitive);
 assert.equal(after.bridges,0);
 assert.equal(after.area,before.area);
 assert.ok(after.triangles>0&&after.triangles<before.triangles/4);

 // Negative control using the old position-only, permissive reduction.
 const {primitive:legacy}=board();
 simplifyPrimitive(legacy,{ratio:.11,error:.035,simplifier:{
   simplify:(indices,positions,stride,target,error)=>
     meshopt.simplify(indices,positions,stride,target,error,['Permissive'])
 }});
 assert.ok(measure(legacy).bridges>0,'fixture must reproduce the original seam failure');
});

for(const kind of ['skinned','morph']){
 test(kind+' geometry is rejected before any reduction',async()=>{
   const {doc,primitive,accessor}=board();
   const count=primitive.getAttribute('POSITION').getCount();
   if(kind==='skinned'){
     primitive.setAttribute('JOINTS_0',accessor('VEC4',new Uint16Array(count*4)));
     const weights=new Float32Array(count*4);
     for(let i=0;i<count;i++)weights[i*4]=1;
     primitive.setAttribute('WEIGHTS_0',accessor('VEC4',weights));
   }else{
     primitive.addTarget(doc.createPrimitiveTarget().setAttribute('POSITION',accessor('VEC3',new Float32Array(count*3))));
   }
   const before=measure(primitive);
   await assert.rejects(simplifySafely(primitive,.11),/rig or morph/);
   assert.deepEqual(measure(primitive),before);
 });
}
