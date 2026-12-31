import * as T from 'three';
import {RoomEnvironment} from 'three/examples/jsm/environments/RoomEnvironment.js';
import {buildSculpture,dispose,exportMesh} from '../sculpture';

const swatches=[['Copper','F19856'],['Berry','D3444C'],['Sunflower','F8D058'],['Lagoon','31AB96'],['Ocean','447ACE'],['Iris','AE8BDD']];
const freshView=()=>({yaw:.43,pitch:.22,zoom:1,small:false,outline:false,spread:false});
const labels=['A','B'];
const names={astra:'Astra',sol:'Sol',luna:'Luna',terra:'Terra',A:'A',B:'B'};
function preferred(spec){
  const measure=s=>{
    const lengths=s.sections.map(row=>row['xyz'.indexOf(s.axis)]);
    const area=Math.max(...s.sections.map(row=>row[3]*row[4]));
    return area*(Math.max(...lengths)-Math.min(...lengths));
  };
  return spec.surfaces.reduce((best,s,i)=>measure(s)>measure(spec.surfaces[best])?i:best,0);
}
function makeStage(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(renderer),environment=pmrem.fromScene(room,.04);
  room.dispose();pmrem.dispose();
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  renderer.setClearColor(0x000000,0);
  renderer.autoClear=false;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,200);
  scene.environment=environment.texture;scene.environmentIntensity=.55;
  const key=new T.DirectionalLight(0xffecd7,1.55),rim=new T.DirectionalLight(0xaedcff,1.75);
  key.position.set(3,5,4);rim.position.set(-4,3,-3);
  scene.add(new T.HemisphereLight(0xfff9ee,0xb1bfdf,.69),key,rim);
  const ink=new T.MeshBasicMaterial({color:0xffdfbc,toneMapped:false,side:T.DoubleSide});
  let items=[];
  function clear(){
    for(const {root} of items)dispose(root);
    items=[];
  }
  function set(designs){
    clear();
    for(const {current} of designs){
      const root=buildSculpture(current,false,'joined');
      const box=new T.Box3().setFromObject(root);
      const size=box.getSize(new T.Vector3()),span=Math.max(size.x,size.y,size.z);
      root.position.sub(box.getCenter(new T.Vector3()));
      // Keep projected eyes and line details with the part that generated them.
      const offsets=[];
      let index=0;
      for(const [number,s] of current.surfaces.entries()){
        const host=root.children[index];
        if(!host||host.name!==s.name)break;
        const shift=new T.Box3().setFromObject(host).getCenter(new T.Vector3()).add(root.position);
        shift.multiplyScalar(.95);
        const count=1+(s.lines?.length||0)+(s.eyes?.length||0);
        for(const mesh of root.children.slice(index,index+count)){
          offsets.push({mesh,shift,original:mesh.position.clone(),number});
        }
        index+=count;
      }
      items.push({root,span,offsets});
    }
  }
  function draw(view){
    const width=canvas.clientWidth,height=canvas.clientHeight;
    if(width<1||height<1||!items.length)return;
    const ratio=renderer.getPixelRatio();
    if(canvas.width!==Math.floor(width*ratio)||canvas.height!==Math.floor(height*ratio))renderer.setSize(width,height,false);
    const w=width/items.length;
    renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
    scene.overrideMaterial=view.outline?ink:null;
    for(const [i,{root,span,offsets}] of items.entries()){
      for(const {mesh,shift,original} of offsets)mesh.position.copy(original).addScaledVector(shift,view.spread?1:0);
      const pixels=view.small?80:Math.min(w,height)*.80*view.zoom/(view.spread?1.9:1);
      const unit=span/pixels;
      camera.left=-w*unit/2;camera.right=w*unit/2;camera.top=height*unit/2;camera.bottom=-height*unit/2;
      const f=Math.cos(view.pitch);
      camera.position.set(f*Math.sin(view.yaw),Math.sin(view.pitch),f*Math.cos(view.yaw)).multiplyScalar(35);
      camera.lookAt(0,0,0);camera.updateProjectionMatrix();
      renderer.setViewport(i*w,0,w,height);renderer.setScissor(i*w,0,w,height);
      scene.add(root);renderer.render(scene,camera);scene.remove(root);
    }
  }
  function pick(x,y){
    if(items.length!==1)return;
    const ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2*x-1,1-2*y),camera);
    const hit=ray.intersectObject(items[0].root)[0];
    if(!hit)return;
    const mesh=hit.object;
    return items[0].offsets.find(o=>o.mesh===mesh)?.number;
  }
  return {clear,set,draw,pick,close(){
    clear();ink.dispose();environment.dispose();renderer.dispose();renderer.forceContextLoss();
  }};
}

export function mount(scope,data){
  const $=q=>scope.querySelector(q),all=q=>[...scope.querySelectorAll(q)];
  const shell=$('#shell'),canvas=$('#canvas'),examples=JSON.parse(data);
  for(const ex of examples){
    ex.pick=0;
    for(const d of ex.designs){d.current=structuredClone(d.spec);d.part=preferred(d.spec);}
  }
  let example=examples[0],step=1,view=freshView(),stage=null,no3d=false,ended=false;
  const design=()=>example.designs[example.pick];
  const changed=d=>d.current.surfaces.some((s,i)=>s.color!==d.spec.surfaces[i].color);
  const parts=()=>design().current.surfaces;
  const showPartInfo=()=>{
    $('#spread').hidden=no3d;
    $('#spread').setAttribute('aria-pressed',view.spread);
    $('#spread span').textContent=view.spread?'Reassemble':'Show parts';
    $('#exportHelp').hidden=view.spread;
    $('#partsHelp').hidden=!view.spread;
    if(view.spread)$('#partsHelp').textContent='The selected part has '+parts()[design().part].sections.length+' cross sections. The downloaded model stays assembled.';
  };
  const info=(text='',err=false)=>{$('#notice').textContent=text;$('#notice').classList.toggle('err',err)};
  const camera=(extra={})=>{
    Object.assign(view,extra);
    if('spread' in extra)showPartInfo();
    $('#game').setAttribute('aria-pressed',view.small);
    $('#shape').setAttribute('aria-pressed',view.outline);
    $('#zoomOut').disabled=view.small||view.zoom<=.6;
    $('#zoomIn').disabled=view.small||view.zoom>=2.5;
    $('.viewport').classList.toggle('small',view.small);
    stage?.draw(view);
  };
  const observer=new ResizeObserver(()=>{if(!ended&&step>1)stage?.draw(view)});
  observer.observe(canvas);
  function rebuild(){
    const shown=step===2?example.designs:[design()];
    if(!no3d){
      try{
        if(!stage){
          if(!canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true}))throw Error('WebGL unavailable');
          stage=makeStage(canvas);
        }
        stage.set(shown);camera();return;
      }catch{
        stage?.close();stage=null;no3d=true;
      }
    }
    $('#canvas').hidden=$('#painting').hidden=$('#hints').hidden=$('.tools').hidden=$('#tags').hidden=$('#spread').hidden=true;
    $('#exportHelp').textContent='Use the 3D model in Godot or Blender. In a browser with WebGL 2, you can also change the paint and save a recipe.';
    $('#offline3d').hidden=$('#sheets').hidden=false;
    $('#sheets').replaceChildren(...shown.map(d=>{
      const img=document.createElement('img');img.src=d.preview||example.art;img.alt='Saved views of '+d.spec.title;
      img.style.width=(100/shown.length)+'%';return img;
    }));
  }
  function choose(i){
    example.pick=i;
    all('[data-version]').forEach((b,index)=>b.setAttribute('aria-pressed',index===i));
    all('#tags span').forEach((s,index)=>s.classList.toggle('picked',index===i));
    $('#keep').textContent='Customize '+labels[i];
  }
  function palette(){
    const d=design(),color=d.current.surfaces[d.part].color.toUpperCase();
    let matched=false;
    all('[data-paint]').forEach(b=>{
      const active=b.dataset.paint===color;matched ||= active;b.setAttribute('aria-pressed',active);
    });
    $('#paint').value='#'+color;
    $('.colorpick').classList.toggle('active',!matched);
    $('.colorpick').style.setProperty('--paint','#'+color);
    $('#restore').disabled=!changed(d);
    $('#part').value=d.part;
    showPartInfo();
    info();
  }
  function stepTo(n,move=true){
    step=n;shell.dataset.step=n;view.spread=false;
    const heading=['#idea','#compare','#custom'][n-1];
    all('.step').forEach(s=>s.hidden=s!==$(heading));
    all('nav button').forEach(b=>{
      if(+b.dataset.go===n)b.setAttribute('aria-current','step');
      else b.removeAttribute('aria-current');
    });
    $('#art').hidden=n!==1;$('#viewer').hidden=n===1;
    $('#tags').hidden=n!==2||no3d;
    if(n===1)stage?.clear();
    else{
      if(n===3){
        const d=design();
        $('#version').textContent='Model '+labels[example.pick]+' · '+d.spec.surfaces.length+' parts';
        $('#part').replaceChildren(...parts().map((s,i)=>new Option((i+1)+'. '+s.name,String(i))));
        palette();
        view.small=false;view.outline=false;
      }
      rebuild();
    }
    if(move){
      $(heading+' h2').focus({preventScroll:true});
      $('nav').scrollIntoView({block:'nearest'});
    }
  }
  function setExample(i){
    example=examples[i];view=freshView();
    all('#examples button').forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
    $('#name').textContent=example.name;
    $('#phrase').textContent='“'+example.idea+'”';
    $('#tip').textContent=example.tip;
    for(const img of all('#photo,.reference img,#concept img')){
      img.src=example.art;img.alt=img.id==='photo'?example.name+' concept art':'';
    }
    $('#concept p').textContent=example.tip;
    choose(example.pick);stepTo(1,false);
  }
  $('#examples').hidden=examples.length===1;
  for(const [i,ex] of examples.entries()){
    const b=document.createElement('button'),img=document.createElement('img');
    b.type='button';img.alt='';img.src=ex.art;b.append(img,ex.name);
    b.onclick=()=>setExample(i);$('#examples').append(b);
  }
  $('#credits').textContent=examples.map(ex=>ex.name+' · '+ex.designs.map((d,i)=>labels[i]+' — '+(names[d.id.split('-')[1]]||d.id)).join(', ')).join('  /  ');
  for(const b of all('[data-go]'))b.onclick=()=>stepTo(+b.dataset.go);
  for(const b of all('[data-version]'))b.onclick=()=>choose(+b.dataset.version);
  $('.reference').onclick=()=>$('#concept').showModal();
  $('#info').onclick=()=>$('#about').showModal();
  for(const b of all('.close'))b.onclick=()=>b.closest('dialog').close();
  $('#game').onclick=()=>camera({small:!view.small,spread:false});
  $('#spread').onclick=()=>camera({spread:!view.spread,small:false,outline:false,zoom:1});
  $('#shape').onclick=()=>camera({outline:!view.outline});
  $('#reset').onclick=()=>camera(freshView());
  $('#front').onclick=()=>camera({yaw:0,pitch:0});
  $('#side').onclick=()=>camera({yaw:Math.PI/2,pitch:0});
  $('#back').onclick=()=>camera({yaw:Math.PI,pitch:0});
  const zoom=delta=>{if(!view.small)camera({zoom:Math.max(.6,Math.min(2.5,view.zoom+delta))})};
  $('#zoomOut').onclick=()=>zoom(-.2);$('#zoomIn').onclick=()=>zoom(.2);
  const rotate=(x,y)=>camera({yaw:view.yaw-x,pitch:Math.max(-1.47,Math.min(1.47,view.pitch+y))});
  let drag=null,start=null;
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,e.pointerId];start=drag;
  };
  canvas.onpointermove=e=>{
    if(drag?.[2]!==e.pointerId)return;
    if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])<4)return;
    start=null;rotate((e.clientX-drag[0])*.014,(e.clientY-drag[1])*.014);
    drag=[e.clientX,e.clientY,e.pointerId];
  };
  canvas.onpointerup=e=>{
    if(start?.[2]!==e.pointerId||step!==3||!stage)return;
    const r=canvas.getBoundingClientRect();
    const idx=stage.pick((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height);
    if(idx>=0){design().part=idx;palette();}
    else info('Choose a named part from the list.');
  };
  canvas.onlostpointercapture=()=>{drag=null;start=null};
  canvas.onkeydown=e=>{
    const next={ArrowLeft:()=>rotate(-.22,0),ArrowRight:()=>rotate(.22,0),ArrowUp:()=>rotate(0,-.2),ArrowDown:()=>rotate(0,.2),'+':()=>zoom(.2),'=':()=>zoom(.2),'-':()=>zoom(-.2),Home:()=>camera(freshView())};
    if(Object.hasOwn(next,e.key)){e.preventDefault();next[e.key]();}
  };
  function paint(hex){
    const index=design().part;
    parts()[index].color=hex.replace('#','').toUpperCase();
    if(view.outline)view.outline=false;
    palette();rebuild();
  }
  for(const [name,hex] of swatches){
    const b=document.createElement('button');
    b.type='button';b.dataset.paint=hex;b.setAttribute('aria-label','Paint '+name);b.title=name;
    b.style.setProperty('--paint','#'+hex);b.onclick=()=>paint(hex);
    $('.palette').insertBefore(b,$('.colorpick'));
  }
  $('#paint').onchange=e=>paint(e.target.value);
  $('#part').onchange=e=>{design().part=Number(e.target.value);palette()};
  $('#restore').onclick=()=>{const d=design();d.current=structuredClone(d.spec);palette();rebuild()};
  $('#load').onclick=()=>$('#source').click();
  $('#source').onchange=async e=>{
    const f=e.target.files?.[0];if(!f)return;
    e.target.value='';
    const d=design();
    try{
      if(f.size>512000)throw Error();
      const data=JSON.parse(await f.text());
      if(ended||d!==design())return;
      const original=structuredClone(d.spec);
      if(!Array.isArray(data.surfaces)||data.surfaces.length!==original.surfaces.length)throw Error();
      // Only import validated colors into the original local geometry.
      const colors=data.surfaces.map((s,i)=>{
        const color=s.color;
        if(typeof color!=='string'||!/^([0-9a-f]{6})$/i.test(color))throw Error();
        s.color=original.surfaces[i].color;return color;
      });
      if(JSON.stringify(data)!==JSON.stringify(original))throw Error();
      colors.forEach((c,i)=>original.surfaces[i].color=c);
      d.current=original;palette();view.outline=false;rebuild();info('Saved colors restored.');
    }catch{info('Choose a recipe saved for this example and model.',true)}
  };
  const files=new Set();
  async function save(type){
    const d=design(),spec=structuredClone(d.current),edited=changed(d);
    const name=d.id+(edited?'-painted':'')+'.'+type;
    const btn=$('#'+type);btn.disabled=true;
    try{
      let blob;
      if(type==='json')blob=new Blob([JSON.stringify(spec,null,2)],{type:'application/json'});
      else if(!edited&&d.glb)blob=new Blob([Uint8Array.from(atob(d.glb),c=>c.charCodeAt(0))],{type:'model/gltf-binary'});
      else blob=await exportMesh(spec,false,'joined');
      if(ended)return;
      const link=document.createElement('a');
      const url=URL.createObjectURL(blob);files.add(url);link.href=url;link.download=name;
      shell.append(link);link.click();link.remove();
      setTimeout(()=>{files.delete(url);URL.revokeObjectURL(url)},60000);
      if(d===design())info(type==='json'?'Recipe download requested.':'Model download requested.');
    }catch{info('The file could not be prepared. Try again.',true)}
    finally{btn.disabled=false}
  }
  $('#glb').onclick=()=>save('glb');$('#json').onclick=()=>save('json');
  setExample(0);
  return ()=>{
    ended=true;observer.disconnect();stage?.close();stage=null;
    for(const url of files)URL.revokeObjectURL(url);
    files.clear();
  };
}
