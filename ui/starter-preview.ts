import * as T from 'three';
import {starterFile,loadModel,model,sprite,dispose} from './foundation-art';
import {catalog,illustrated,kitAssets,featured,starterAssets,type Theme,type Recipe} from './foundation';
import {stock} from './stock.generated';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {effects} from './foundation-world';
import {cues,type Cue} from './reuse';

// Recreate the saved cast locally, without retaining project images.
export async function savedImages(recipe:Recipe,binding:import('./game-pieces').Binding={}){
  const assets=catalog(recipe).map(slot=>({...slot,recipe}));
  const images=await draw(assets.filter(a=>!recipe.swaps?.[a.role]),false);
  for(const slot of assets){
    const piece=binding[slot.role];
    if(!piece||piece.hash!==recipe.swaps?.[slot.role])continue;
    if(piece.preview)images[slot.id]=piece.preview;
    else{
      const {prepareFits}=await import('./piece-fit');
      const single={...recipe,swaps:{[slot.role]:piece.hash}};
      const fit=(await prepareFits(single,binding))[slot.role]!;
      const model=await draw([{...slot,path:fit.path}],false,fit.bytes);
      Object.assign(images,model);
    }
  }
  // Show the saved 8-bit style on the welcome card. Downsample a
  // display copy only, leaving the original artwork and export intact.
  if(recipe.pixel)await Promise.all(Object.entries(images).map(async([id,url])=>{
    const img=new Image();
    img.src=url;
    try{await img.decode();}catch{return;}
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,48/Math.max(img.naturalWidth,img.naturalHeight));
    canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
    canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    images[id]=canvas.toDataURL();
  }));
  return images;
}

// The comparison uses only bundled starter assets, never private models or
// the entire Community library. Draw both choices in a single context.
export function comparisonImages(r:Recipe){
  const recipes=illustrated(r.mode)?[r]:[{...r,fits:0},{...r,fits:7}];
  return draw(recipes.flatMap(recipe=>catalog(recipe).map(slot=>({...slot,recipe}))),false);
}

// A single short-lived drawing context for the entire palette. Sprites and
// downloads remain available without WebGL.
export async function thumbnails(theme:Theme,version:Recipe['v'],kit?:Recipe){
  return draw(kit?kitAssets(kit):starterAssets(theme,version),!kit);
}
async function draw(assets:ReturnType<typeof kitAssets>,includeStock:boolean,privateModel?:Uint8Array){
  const images:Record<string,string>={};
  const scene=new T.Scene();
  const light=new T.DirectionalLight(0xfff2d9,2.2);
  light.position.set(-3,5,-4);
  scene.add(light,new T.HemisphereLight(0xe6f5ff,0xd5b5a7,1.9));
  let renderer:T.WebGLRenderer|undefined;
  try{
    const canvas=document.createElement('canvas');
    if(assets.some(a=>a.path.endsWith('.glb'))&&canvas.getContext('webgl2',{alpha:true,antialias:true})){
      renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
      renderer.setSize(320,208,false);
    }
    function snapshot(id:string,root:T.Group,front=false){
      if(!renderer)return;
      try{
        scene.add(root);
        const box=new T.Box3().setFromObject(root),center=box.getCenter(new T.Vector3());
        const span=box.getSize(new T.Vector3());
        const h=.68*Math.max(span.y,span.x*.78,span.z*.78);
        const camera=new T.OrthographicCamera(-h*320/208,h*320/208,h,-h,.01,50);
        camera.position.copy(center).add(new T.Vector3(-4,2.4,front||id.startsWith('pd-v1-prop-')?9:-9));
        camera.lookAt(center);
        renderer.render(scene,camera);
        images[id]=canvas.toDataURL('image/png');
      }finally{scene.remove(root);dispose(root);}
    }
    for(const {recipe,model:name,id,fitted,path,role} of assets){
      if(privateModel){
        if(renderer)snapshot(id,await loadModel(privateModel));
      }else if(path==='assets/bonus.svg'||path==='assets/detail.svg'){
        images[id]='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new TextDecoder().decode(await starterFile(recipe,path)));
      }else if(path.endsWith('.png')){
        let binary='';
        for(const byte of await starterFile(recipe,path))binary+=String.fromCharCode(byte);
        images[id]='data:image/png;base64,'+btoa(binary);
      }else if(recipe.mode==='platform')images[id]='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(sprite(recipe,name));
      else if(renderer&&(path==='assets/bonus.glb'||featured(recipe)||recipe.scenario==='trail'&&role==='scenery')&&!fitted)snapshot(id,await loadModel(await starterFile(recipe,path)),role!=='pilot');
      else if(renderer)snapshot(id,model(recipe,name));
    }
    if(renderer&&includeStock){
      const loader=new GLTFLoader();
      for(const {id,base64} of stock){
        const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
        snapshot(id,(await loader.parseAsync(bytes.buffer,'')).scene);
      }
    }
  }finally{renderer?.dispose();renderer?.forceContextLoss();}
  return images;
}
export function soundFile(key:Cue){
  if(!Object.hasOwn(cues,key))throw Error('Unknown cue.');
  return new Blob([new Uint8Array(effects[key])],{type:'audio/wav'});
}
