const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const bundle=buildSync({stdin:{contents:`
  export * from './ui/sculpture';
  export * from './ui/organic-loft';
  export * from './ui/surface-paint';`,resolveDir:process.cwd()},
  target:'node22',bundle:true,platform:'node',write:false,format:'cjs'});
const lib={};
new Function('module',bundle.outputFiles[0].text)(lib);
const {tessellate,fibers,organicCurve,coverage,buildSculpture,dispose}=lib.exports;

test('organic loft keeps uneven sections monotone with a welded UV seam on each axis',()=>{
  for(const axis of ['x','y','z']){
    const dir='xyz'.indexOf(axis);
    const sections=[0,.006,.9,1].map((h,i)=>{
      const p=[0,0,0,[.001,.06,.4,.001][i],.1,0];
      p[dir]=h;
      return p;
    });
    const s={name:'tip',axis,color:'aaddff',metal:0,rough:.5,profile:2,finish:'smooth',sections};
    const sample=organicCurve(s);
    for(let i=0;i<sections.length-1;i++){
      let previous=sections[i][dir];
      for(let j=1;j<=32;j++){
        const p=sample(i,j/32);
        assert(p[dir]>previous&&p[dir]<=sections[i+1][dir]+1e-10);
        assert(p[3]>0&&p[4]>0);
        previous=p[dir];
      }
    }
    const root=buildSculpture({title:'Curve',surfaces:[s]});
    const {position,normal,uv}=root.children[0].geometry.attributes;
    const {ring,rows}=tessellate(s);
    for(let i=0;i<rows.length;i++){
      const a=i*(ring+1),b=a+ring;
      for(const attr of [position,normal]){
        assert.deepEqual(attr.array.slice(a*3,a*3+3),attr.array.slice(b*3,b*3+3));
      }
      assert.equal(uv.getX(a),0);assert.equal(uv.getX(b),1);
      assert.equal(uv.getY(a),position.getComponent(a,dir));
    }
    dispose(root);
  }
});

test('paint wraps around the seam and bands cover the entire circumference',()=>{
  const mark={kind:'patch',u:.98,v:.5,width:.25,height:.12,softness:.2};
  assert.equal(coverage(mark,0,.5),coverage(mark,1,.5));
  assert.equal(coverage(mark,.01,.5),1);
  assert.equal(coverage(mark,.5,.5),0);
  for(let i=0;i<=64;i++){
    const band={...mark,kind:'band'};
    assert.equal(coverage(band,i/64,.5),1);
    assert.equal(coverage(band,i/64,.65),0);
  }
});

test('adaptive sampling keeps control rings, uses more detail for bends and reduces straight runs',()=>{
  const make=(bend,radius)=>({axis:'y',finish:'fur',sections:Array.from({length:7},(_,i)=>[bend*(i%2),i/4,0,radius,radius,0])});
  const straight=tessellate(make(0,.25)),bent=tessellate(make(.15,.25)),tiny=tessellate(make(0,.04));
  assert.ok(tiny.ring<straight.ring);
  assert.ok(straight.rows.length<bent.rows.length);
  assert.ok(bent.rows.length<=49);
  for(const p of make(.15,.25).sections)assert.ok(bent.rows.some(row=>row.every((n,i)=>n===p[i])));
  assert.ok(2*straight.ring*straight.rows.length<72*49);
});
test('fiber strokes repeat exactly for the same part and vary with the seed',()=>{
  const a=fibers(128,45);
  assert.deepEqual(a,fibers(128,45));
  assert.notDeepEqual(a,fibers(128,46));
  assert.ok(a.every(n=>Number.isFinite(n)&&Math.abs(n)<1));
  assert.ok(a.some(n=>n>.2)&&a.some(n=>n<-.2));
});

test('sculpt brushes affect only their support and keep duplicated vertices together',()=>{
  const p=[0,0,0,.5,0,0,1,0,0,0,0,0];
  lib.exports.sculptSkin(p,[[0,0,0,1,1,1,.2,0,-.1]]);
  assert.deepEqual(p.slice(0,3),[.2,0,-.1]);
  assert.deepEqual(p.slice(0,3),p.slice(-3));
  assert.ok(p[3]>.5&&p[3]<.7);
  assert.deepEqual(p.slice(6,9),[1,0,0]);
});

test('facial features follow deformed skin and invalid projections stay off the mesh',()=>{
  const eye={x:0,y:0,rx:.1,ry:.12,iris:'652e10',gazeX:.1,gazeY:0,tilt:8};
  const host={name:'Mask',axis:'y',color:'aa8866',metal:0,rough:.5,profile:2,finish:'smooth',
    sections:[[0,-.5,0,.5,.5,0],[0,.5,0,.5,.5,0]],
    eyes:[eye,{...eye,x:2}],lines:[{color:'331100',points:[[-.2,-.2,.005],[0,-.25,.02],[.2,-.2,.005]]}]};
  const make=brushes=>buildSculpture({title:'Test',surfaces:[{...host,brushes}]});
  const plain=make([]),raised=make([[0,0,.5,.4,.4,.4,0,0,.1]]);
  try{
    assert.equal(raised.children.length,3);
    const [skin,iris,mouth]=raised.children;
    assert.equal(iris.geometry.groups.length,2);
    assert.ok(iris.material[0].map.isDataTexture);
    assert.ok(iris.geometry.attributes.position.getZ(0)>plain.children[1].geometry.attributes.position.getZ(0)+.09);
    for(const m of [skin,iris,mouth]){
      for(const attr of Object.values(m.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
    }
  }finally{dispose(plain);dispose(raised);}
});

test('curved lofts follow the tangent on all axes with periodic bounded contour strokes',()=>{
 const {ringFrame,contourScale}=lib.exports;
 for(let axis=0;axis<3;axis++){
  const rows=[[0,0,0],[1,2,3],[2,4,6]];
  const frame=ringFrame(rows,1,axis,1);
  const offset=[1,1,1];offset[axis]=0;
  const v=frame.rotate(offset);
  assert.ok(Math.abs(v.reduce((a,x,i)=>a+x*frame.n[i],0))<1e-10);
  assert.ok(Math.abs(Math.hypot(...v)-Math.SQRT2)<1e-10);
 }
 const strokes=[[.98,.5,.1,.1,.4]];
 assert.equal(contourScale(strokes,0,.5),contourScale(strokes,1,.5));
 assert.equal(contourScale(strokes,.98,.5),1.4);
 assert.equal(contourScale(strokes,.48,.5),1);
 assert.ok(contourScale(Array(12).fill([0,0,.1,.1,-.45]),0,0)>.29);
});

test('body join has one continuous closed skin, material seams and a reversible original',()=>{
 const part=(name,x,r)=>({name,axis:'y',finish:'smooth',color:'aa6622',metal:0,rough:.6,profile:2,
   sections:Array.from({length:14},(_,i)=>{
     const t=Math.PI*i/13,w=Math.max(.002,r*Math.sin(t));
     return [x,-r*Math.cos(t),0,w,w,0];
   }),contours:[[.3,.5,.18,.35,.08]],follow:.4});
 const source={title:'Test',surfaces:[part('Torso',0,.48),part('Near haunch',.46,.36),part('Ear',.12,.13)]};
 const saved=structuredClone(source);
 const full=buildSculpture(source,false,'original'),low=buildSculpture(source,false,'optimized'),joined=buildSculpture(source);
 try{
   assert.deepEqual(source,saved);
   assert.equal(full.children.length,3);assert.equal(low.children.length,3);
   const count=root=>root.children.reduce((n,m)=>n+m.geometry.index.count,0);
   assert(count(low)<count(full));
   assert.equal(joined.userData.joined,2);
   assert.equal(joined.children.length,2);
   const skin=joined.children.find(m=>m.name==='Joined body').geometry;
   assert.deepEqual(skin.groups.map(g=>g.materialIndex),[0,1]);
   for(const attr of Object.values(skin.attributes))assert.ok(attr.array.every(Number.isFinite));
   const p=skin.attributes.position,n=skin.attributes.normal;
   const ids=new Map(),sides=new Map();
   function id(i){
     const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
     if(!ids.has(key))ids.set(key,i);
     const first=ids.get(key);
     assert.deepEqual(n.array.slice(3*i,3*i+3),n.array.slice(3*first,3*first+3));
     return first;
   }
   for(let i=0;i<skin.index.count;i+=3){
     const tri=Array.from(skin.index.array.slice(i,i+3),id);
     assert.equal(new Set(tri).size,3);
     for(let k=0;k<3;k++){
       const a=tri[k],b=tri[(k+1)%3],key=a+':'+b;
       assert(!sides.has(key));sides.set(key,b+':'+a);
     }
   }
   for(const reverse of sides.values())assert(sides.has(reverse));
 }finally{dispose(full);dispose(low);dispose(joined);}
});
test('disjoint shapes, hardware and delicate facial attachments are never fused',()=>{
 const part=(name,x,finish='smooth')=>({name,axis:'y',finish,color:'aa6622',metal:0,rough:.6,profile:2,
   sections:[[x,0,0,.1,.1,0],[x,.5,0,.21,.21,0],[x,1,0,.1,.1,0]]});
 for(const other of [part('Leg',1),part('Shoulder pad',.11),part('Body trim',.1,'hard'),part('Head',.1)]){
   const root=buildSculpture({title:'Keep separate',surfaces:[part('Body',0),other]});
   assert.equal(root.children.length,2);assert.equal(root.userData.joined,undefined);dispose(root);
 }
});
