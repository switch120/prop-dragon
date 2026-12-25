import {Matrix4, Vector3, Euler} from 'three';

export type Shape={
  kind:string;
  size?:number[];
  radius?:number;
  height?:number;
  top_radius?:number;
  bottom_radius?:number;
  color?:number[];
  transform?:number[];
  buffer?:number;
};
type Block={name:string; type:string; parent:string; instance:string; values:Map<string,string>};
type Row={name:string;type:string;depth:number};
type Placement={world:Matrix4;shape?:Shape;resource?:string};
const meshes=new Set(['BoxMesh','PlaneMesh','QuadMesh','CylinderMesh','SphereMesh','CapsuleMesh','PrismMesh','TorusMesh']);
const valid=(n:number)=>Number.isFinite(n)&&Math.abs(n)<=100000;
function vector(raw:string|undefined,type:string,width:number){
  if(!raw?.startsWith(type+'(')||!raw.endsWith(')')||raw.length>400)return;
  const numbers=raw.slice(type.length+1,-1).split(',').map(s=>s.trim()?Number(s):NaN);
  return numbers.length===width&&numbers.every(valid)?numbers:undefined;
}
function primitive(kind:string,values:Map<string,string>):Shape|undefined{
  if(!meshes.has(kind))return;
  const shape:Shape={kind};
  const size=vector(values.get('size'),'Vector3',3)??vector(values.get('size'),'Vector2',2);
  if(size?.every(n=>n>0))shape.size=size;
  for(const key of ['radius','height','top_radius','bottom_radius'] as const){
    const value=Number(values.get(key));
    if(valid(value)&&value>=0)shape[key]=value;
  }
  return shape;
}
function transform(values:Map<string,string>){
  const t=vector(values.get('transform'),'Transform3D',12);
  if(t)return new Matrix4().set(t[0],t[3],t[6],t[9], t[1],t[4],t[7],t[10], t[2],t[5],t[8],t[11],0,0,0,1);
  const rotation=vector(values.get('rotation'),'Vector3',3)??[0,0,0];
  const scale=vector(values.get('scale'),'Vector3',3)??[1,1,1];
  const position=vector(values.get('position'),'Vector3',3)??[0,0,0];
  return new Matrix4().makeRotationFromEuler(new Euler(rotation[0],rotation[1],rotation[2],'YXZ'))
    .scale(new Vector3(...scale)).setPosition(new Vector3(...position));
}
export function matrixValues(m:Matrix4){
  return m.elements.filter((_,i)=>i%4!==3);
}
export function bounded(m:Matrix4){
  return m.elements.every(valid)&&Math.abs(m.determinant())>1e-12;
}

// Read a deliberately small subset of the text format. Never ask Godot to
// deserialize the original scene, a Variant expression or a project resource.
export function sceneLayout(source:string){
  const nodes:Block[]=[],sub=new Map<string,Block>(),external=new Map<string,string>();
  let block:Block|undefined;
  for(const raw of source.split('\n')){
    if(raw.length>4096)continue;
    const line=raw.trim();
    if(line.startsWith('[')){
      block=undefined;
      const kind=/^\[(\w+)/.exec(line)?.[1];
      const attr=(key:string)=>new RegExp('\\s'+key+'="([^"]{1,512})"').exec(line)?.[1]??'';
      const id=attr('id');
      if(kind==='ext_resource'&&id){
        if(external.size>=4096)continue;
        const path=attr('path');
        if(path.startsWith('res://')&&/\.(?:tscn|glb)$/i.test(path))external.set(id,path.slice(6));
      }
      if(kind!=='node'&&kind!=='sub_resource')continue;
      const instance=/\sinstance=ExtResource\("([^"]+)"\)/.exec(line)?.[1]??'';
      block={type:attr('type'),name:attr('name'),parent:attr('parent'),instance,values:new Map()};
      if(kind==='node')nodes.push(block);
      else if(id)sub.set(id,block);
      if(nodes.length+sub.size+external.size>=4096)break;
    }else if(block){
      const property=/^(\w+)\s*=\s*(.+)$/.exec(line);
      if(property)block.values.set(property[1],property[2]);
    }
  }
  const local=(raw:string|undefined)=>sub.get(/^SubResource\("([^"]+)"\)$/.exec(raw??'')?.[1]??'');
  const items:Placement[]=[],outline:Row[]=[],parents=new Map<string,Matrix4>();
  for(const n of nodes){
    const parent=n.parent?parents.get(n.parent):new Matrix4();
    const depth=n.parent?(n.parent==='.'?1:n.parent.split('/').length+1):0;
    outline.push({name:n.name,type:n.type||'Instance',depth});
    if(!parent||n.values.get('visible')==='false')continue;
    const world=parent.clone().multiply(transform(n.values));
    if(!bounded(world))continue;
    parents.set(!n.parent?'.':n.parent==='.'?n.name:n.parent+'/'+n.name,world);
    const resource=external.get(n.instance);
    if(resource)items.push({resource,world});
    const mesh=local(n.values.get('mesh'));
    if(!mesh||n.type!=='MeshInstance3D')continue;
    const shape=primitive(mesh.type,mesh.values);
    if(!shape)continue;
    const material=local(n.values.get('material_override')??mesh.values.get('material'));
    const color=vector(material?.values.get('albedo_color'),'Color',4);
    if(color?.every(v=>v>=0&&v<=1))shape.color=color.slice(0,3);
    items.push({shape,world});
  }
  return {outline,items};
}

// Give procedural authors an inventory of literal declarations. Loops,
// expressions and placement are unknowable without executing the script.
export function scriptLayout(source:string){
  const entries:{name:string;type:string;values:Map<string,string>}[]=[];
  const variables=new Map<string,Map<string,string>>();
  const code=source.replace(/"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#[^\n]*/g,' ');
  for(const line of code.split('\n')){
    if(line.length>1024)continue;
    const match=/^\s*(?:var\s+)?(\w+(?:\.mesh)?)(?:\s*:\s*\w+)?\s*:?=\s*(\w+)\.new\(\)\s*$/.exec(line);
    if(match&&meshes.has(match[2])){
      const values=new Map<string,string>();
      entries.push({name:match[1],type:match[2],values});
      variables.set(match[1],values);
      if(entries.length>=24)break;
    }
    const field=/^\s*(\w+(?:\.mesh)?)\.(\w+)\s*=\s*(.+)$/.exec(line);
    if(field)variables.get(field[1])?.set(field[2],field[3].trim());
  }
  const outline=entries.map(({name,type})=>({name,type,depth:0}));
  const items:Placement[]=entries.map(({type,values})=>({shape:primitive(type,values),world:new Matrix4()}));
  return {outline,items};
}
