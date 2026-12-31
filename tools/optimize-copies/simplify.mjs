import {simplifyPrimitive} from '@gltf-transform/functions';
import {MeshoptSimplifier as meshopt} from 'meshoptimizer';

// glTF Transform supplies positions only. Read the corresponding attributes
// after it has compacted the primitive, so the streams share the same indices.
export async function simplifySafely(primitive,ratio){
 if(primitive.getIndices().getCount()<=24)return;
 if(primitive.listTargets().length||primitive.getAttribute('JOINTS_0'))
   throw Error('needs a rig or morph aware reduction');
 await meshopt.ready;
 const simplifier={simplify(indices,positions,stride,target){
   target=Math.min(indices.length,Math.max(12,target));
   const attributes=[],weights=[];
   for(const [semantic,importance] of [['NORMAL',.25],['TEXCOORD_0',1]]){
     const stream=primitive.getAttribute(semantic);
     if(!stream)continue;
     const width=semantic==='NORMAL'?3:2;
     if(stream.getCount()!==positions.length/stride||stream.getElementSize()!==width)
       throw Error('inconsistent vertex streams');
     attributes.push({stream,offset:weights.length});
     for(let j=0;j<width;j++)weights.push(importance);
   }
   // Keep the normal topology/seam constraints even if the target is missed.
   // A size budget never justifies welding UV islands or dropping attributes.
   if(!weights.length)return meshopt.simplify(indices,positions,stride,target,.035);
   const count=positions.length/stride,values=new Float32Array(count*weights.length);
   for(const {stream,offset} of attributes){
     const element=[];
     for(let i=0;i<count;i++)values.set(stream.getElement(i,element),i*weights.length+offset);
   }
   if(!values.every(Number.isFinite))throw Error('non-finite vertex attribute');
   return meshopt.simplifyWithAttributes(indices,positions,stride,values,weights.length,weights,null,target,.035);
 }};
 simplifyPrimitive(primitive,{simplifier,ratio,error:.035});
}
