'use strict';
const {createHash}=require('node:crypto');

// Stored alongside the member's own immutable source. This is an inventory
// record, never a grant or a registrar SOURCE record. Even a text-only brief
// can contain project context. Client renders have their own file digests.
function renderReceipt(type,result,providerModel){
 if(!['image','mesh','design'].includes(type))return;
 const bytes=type==='image'?Buffer.from(result,'base64'):Buffer.from(JSON.stringify(result));
 return {format:'pd-render/1',content:type==='image'?'jpeg':type==='mesh'?'sculpture':'parts',
   sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,
   providerModel,visibility:'private'};
}
module.exports={renderReceipt};
