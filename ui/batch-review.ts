import type {Pair} from '../api/review-set';
import type {Decision} from './comparison-decisions';

export type Check = {ok:true; bytes:number; optimized:number} | {ok:false; reason:string};
export type Checks = Record<string,Check|undefined>;

// Count each stored primitive once, as the prepared-folder generator does.
// Scene instances and the camera's current draw count are different measures.
export function storedTriangles(data:ArrayBuffer):number {
  const view=new DataView(data);
  const word=(at:number)=>view.getUint32(at,true);
  const end=20+word(12);
  if(word(0)!==0x46546c67||word(4)!==2||word(8)!==data.byteLength||word(16)!==0x4e4f534a||
     end%4||end+8>data.byteLength||word(end+4)!==0x004e4942||end+8+word(end)!==data.byteLength)
    throw Error('Invalid GLB');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,end-20)));
  if(doc.asset?.version!=='2.0'||doc.buffers?.length!==1||doc.buffers[0].uri||
     !(doc.buffers[0].byteLength>0&&doc.buffers[0].byteLength<=word(end))||
     doc.images?.some((x:{uri?:string})=>x.uri&&!x.uri.startsWith('data:')))throw Error('Expected an embedded model');
  let triangles=0;
  for(const mesh of doc.meshes){
    for(const primitive of mesh.primitives){
      const position=doc.accessors[primitive.attributes.POSITION];
      const indices=primitive.indices==null?undefined:doc.accessors[primitive.indices];
      const count=(primitive.indices==null?position:indices)?.count;
      if((primitive.mode??4)!==4||position?.type!=='VEC3'||(indices&&indices.type!=='SCALAR')||
         !Number.isSafeInteger(count)||count<=0||count%3)throw Error('Invalid triangle count');
      triangles+=count/3;
    }
  }
  if(!Number.isSafeInteger(triangles)||!triangles)throw Error('No triangles');
  return triangles;
}

export async function checkModel(pair:Pair,side:'a'|'b',file:Blob,hash:(data:ArrayBuffer)=>Promise<string>){
  const original=side==='a';
  const expected=original?pair.packed??pair.source:pair.digest;
  const label=original?'Original A':'Candidate B';
  // A packed snapshot includes textures external to the source GLB. Its hash,
  // geometry and actual size can be checked. The unpacked byte count cannot.
  if(file.size>268435456||(!(original&&pair.packed)&&file.size!==(original?pair.bytes:pair.optimized)))
    throw Error(label+' size differs from the index.');
  const data=await file.arrayBuffer();
  if(await hash(data)!==expected)throw Error(label+' contents changed.');
  let count;
  try{count=storedTriangles(data);}
  catch{throw Error(label+' is not a readable embedded triangle GLB.');}
  if(count!==(original?pair.originalTriangles:pair.triangles))throw Error(label+' triangle count differs from the index.');
}

export function reviewStatus(value?:Decision){
  return !value||value.choice==='Needs attention'?'Unreviewed':value.choice;
}

export function handoff(workspace:string,game:string,all:Pair[],selected:Pair[],checks:Checks,
                        choices:Record<string,Decision>,includeNotes:boolean){
  if(!selected.length)throw Error('Choose at least one row.');
  const items=selected.map(p=>{
    const check=checks[p.digest];
    if(!check?.ok)throw Error('Check the selected files before exporting.');
    const decision=choices[p.digest];
    // Allowlist the public fields. An arbitrary index property must never
    // smuggle a note into a handoff, even if it has the same name.
    return {name:p.name,file:p.file,source:p.source,digest:p.digest,packed:p.packed,
      dependencies:p.dependencies,bytes:check.bytes,optimized:check.optimized,
      originalTriangles:p.originalTriangles,triangles:p.triangles,
      choice:reviewStatus(decision),...(includeNotes&&decision?.note?{note:decision.note}:{})};
  });
  return {workspace,game,scope:selected.length===all.length?'Full batch':'Visible rows',
    total:all.length,notesIncluded:items.filter(i=>i.note).length,items};
}
