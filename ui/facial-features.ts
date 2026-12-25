import * as T from 'three';
import type {Surface} from './sculpture';

export type Eye={x:number;y:number;rx:number;ry:number;iris:string;gazeX:number;gazeY:number;tilt:number};
export type Line={color:string;points:number[][]};

// Bucket projected triangles to sample the actual front of a loft, even on
// twisted sections and after sculpting. Use the same projection for export.
function projection(g:T.BufferGeometry){
  const p=g.attributes['position'],tri=g.index!.array;
  g.computeBoundingBox();
  const {min,max}=g.boundingBox!;
  const bin=(x:number,a:number,b:number)=>Math.max(0,Math.min(31,Math.floor(32*(x-a)/(b-a||1))));
  const bx=(x:number)=>bin(x,min.x,max.x),by=(y:number)=>bin(y,min.y,max.y);
  const buckets=Array.from({length:1024},()=>[] as number[]);
  for(let i=0;i<tri.length;i+=3){
    const a=tri[i],b=tri[i+1],c=tri[i+2];
    const xs=[p.getX(a),p.getX(b),p.getX(c)],ys=[p.getY(a),p.getY(b),p.getY(c)];
    const right=bx(Math.max(...xs)),top=by(Math.max(...ys));
    for(let y=by(Math.min(...ys));y<=top;y++){
      for(let x=bx(Math.min(...xs));x<=right;x++)buckets[32*y+x].push(i);
    }
  }
  return (x:number,y:number)=>{
    let z=-Infinity;
    for(const i of buckets[32*by(y)+bx(x)]){
      const a=tri[i],b=tri[i+1],c=tri[i+2];
      const ux=p.getX(b)-p.getX(a),uy=p.getY(b)-p.getY(a);
      const vx=p.getX(c)-p.getX(a),vy=p.getY(c)-p.getY(a);
      const det=ux*vy-uy*vx;
      if(Math.abs(det)<1e-14)continue;
      const dx=x-p.getX(a),dy=y-p.getY(a);
      const u=(dx*vy-dy*vx)/det,v=(dy*ux-dx*uy)/det;
      if(u>=-1e-6&&v>=-1e-6&&u+v<=1.000001)z=Math.max(z,(1-u-v)*p.getZ(a)+u*p.getZ(b)+v*p.getZ(c));
    }
    return z;
  };
}

// The iris stays circular when the opening is oval. All details live in
// exportable UVs and a base color map, including the small catchlight.
function optics(e:Eye){
  const size=256,data=new Uint8Array(size*size*4);
  const iris=[0,2,4].map(i=>parseInt(e.iris.slice(i,i+2),16));
  const r=Math.min(e.rx,e.ry)*1.015;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=2*(i+.5)/size-1,v=2*(j+.5)/size-1;
    const x=(u-e.gazeX)*e.rx/r,y=(v-e.gazeY)*e.ry/r;
    const d=Math.hypot(x,y*.86),a=Math.atan2(y,x);
    const shimmer=1-.52*y+.08*Math.sin(83*a+4*d)+.06*Math.sin(117*a);
    const glint=Math.hypot(x-.29,y-.47)<.16||Math.hypot(x-.51,y-.26)<.055;
    const k=4*(j*size+i);
    for(let h=0;h<3;h++){
      const channel=d<.72?9:d<.94?iris[h]*shimmer:d<1?18:[246,234,216][h];
      data[k+h]=glint?255:Math.min(255,channel*(1-.32*Math.max(0,v)));
    }
    data[k+3]=255;
  }
  const map=new T.DataTexture(data,size,size);
  map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;
  return new T.MeshStandardMaterial({map,metalness:0,roughness:.25});
}

export function facialFeatures(root:T.Group,s:Surface,geo:T.BufferGeometry,optimize=true){
  const depth=projection(geo);
  function attach(g:T.BufferGeometry,m:T.Material,label:string){
    const part=new T.Mesh(g,m);
    part.name=s.name+' '+label;
    root.add(part);
  }
  for(const [id,e] of (s.eyes??[]).entries()){
    const r=Math.min(e.rx,e.ry),tilt=T.MathUtils.degToRad(e.tilt);
    const cos=Math.cos(tilt),sin=Math.sin(tilt);
    const n=40,steps=8;
    const z=depth(e.x,e.y);
    const slopeX=(depth(e.x+.7*e.rx,e.y)-depth(e.x-.7*e.rx,e.y))/(1.4*e.rx);
    const slopeY=(depth(e.x,e.y+.7*e.ry)-depth(e.x,e.y-.7*e.ry))/(1.4*e.ry);
    const pos:number[]=[],uv:number[]=[],faces:number[]=[];
    // Radial cornea and rolled rim. The final ring sinks into the host.
    for(let i=0;i<=steps+3;i++){
      const t=i<=steps?i/steps:[1.05,1.11,1.17][i-steps-1];
      for(let j=0;j<(i?n:1);j++){
        const a=2*Math.PI*j/n,u=Math.cos(a)*t,v=Math.sin(a)*t*(1-.19*Math.cos(a)**2);
        const x=e.x+cos*u*e.rx-sin*v*e.ry,y=e.y+sin*u*e.rx+cos*v*e.ry;
        const h=i<=steps?.105+.37*(1-t*t):[.13+.05*v,.091+.05*v,-.065][i-steps-1];
        // Smooth the dome toward a tangent plane to avoid reproducing fur
        // ripples in the corneal reflection. Preserve contact at the rim.
        const surface=depth(x,y),plane=z+(x-e.x)*slopeX+(y-e.y)*slopeY;
        const blend=Math.max(0,1-t**4);
        const smooth=T.MathUtils.clamp(plane-surface,-r*.17,r*.17);
        pos.push(x,y,surface+r*h+blend*smooth);
        uv.push(.5+.5*u,.5+.5*v);
        const b=1+(i-1)*n+j,c=1+(i-1)*n+(j+1)%n;
        if(i===1)faces.push(0,b,c);
        else if(i>1)faces.push(b-n,b,c,b-n,c,c-n);
      }
    }
    // An invalid placement must never produce a detached or infinite mesh.
    if(!pos.every(Number.isFinite))continue;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(faces);g.computeVertexNormals();
    const boundary=n*(steps*2-1)*3;
    g.addGroup(0,boundary,0);g.addGroup(boundary,faces.length-boundary,1);
    const eye=new T.Mesh(g,[optics(e),new T.MeshStandardMaterial({color:0x291817,roughness:.66})]);
    eye.name=s.name+' eye '+(id+1);
    eye.userData['eye']=true;
    root.add(eye);
  }
  for(const [id,line] of (s.lines??[]).entries()){
    const curve=new T.CatmullRomCurve3(line.points.map(([x,y,r])=>new T.Vector3(x,y,r)));
    const path=curve.getPoints((optimize?4:8)*(line.points.length-1));
    const points=path.map(p=>new T.Vector3(p.x,p.y,depth(p.x,p.y)+.22*p.z));
    if(points.some((p,i)=>!Number.isFinite(p.z)||(i&&p.distanceToSquared(points[i-1])<1e-16)))continue;
    const rail=new T.CatmullRomCurve3(points);
    const sides=optimize?6:8;
    const g=new T.TubeGeometry(rail,points.length-1,1,sides,false);
    const p=g.attributes['position'],v=new T.Vector3();
    for(let i=0;i<points.length;i++){
      const center=rail.getPointAt(i/(points.length-1));
      const t=rail.getUtoTmapping(i/(points.length-1),0);
      const radius=Math.max(.0001,Math.min(.15,curve.getPoint(t).z));
      for(let j=i*(sides+1);j<(i+1)*(sides+1);j++){
        v.fromBufferAttribute(p,j).sub(center).multiplyScalar(radius).add(center);
        p.setXYZ(j,v.x,v.y,v.z);
      }
    }
    attach(g,new T.MeshStandardMaterial({color:'#'+line.color,roughness:.72}),'line '+(id+1));
  }
}
