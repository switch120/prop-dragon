import type {Surface} from './sculpture';

// Cubic Hermite interpolation in section-space chord length. Limiting the
// tangents keeps radii positive and the axial coordinate monotone even where
// the cross sections are very unevenly spaced.
export function organicCurve(s:Surface){
  const points=s.sections;
  const lengths=points.slice(1).map((p,i)=>Math.hypot(...p.slice(0,5).map((n,j)=>n-points[i][j])));
  const last=points.length-1;
  const slopes=points.map((p,i)=>p.map((v,j)=>{
    if(i===0||i===last){
      const k=i===0?0:last-1;
      const neighbor=points[i===0?1:last-1];
      const tapered=p[3]+p[4]<neighbor[3]+neighbor[4];
      if(tapered&&j<3)return 0;
      return (points[k+1][j]-points[k][j])/lengths[k];
    }
    const left=(v-points[i-1][j])/lengths[i-1],right=(points[i+1][j]-v)/lengths[i];
    return left*right>0?2*left*right/(left+right):0;
  }));
  return (k:number,t:number)=>{
    if(k===last)return points[last];
    return points[k].map((v,j)=>{
      const delta=points[k+1][j]-v;
      const tangent=(1-t)*slopes[k][j]-t*slopes[k+1][j];
      return v+delta*t*t*(3-2*t)+lengths[k]*t*(1-t)*tangent;
    });
  };
}

// Small periodic clumps break the outline. Fade at the pole and keep the
// perturbation radial to preserve section order, including on bent parts.
export function coat(theta:number,v:number){
  const angle=theta+.065*Math.sin(5*theta+v*9);
  const wave=Math.sin(13*angle+v*17)+.55*Math.sin(23*angle-v*29)+.4*Math.cos(8*angle+v*38);
  return 1+.012*wave*Math.min(1,8*v,8*(1-v));
}

// Retain every artist-authored section. Only remove intermediate samples
// where a straight segment stays close to the original cubic loft.
export function tessellate(s:Surface,optimize=true){
  const curve=organicCurve(s);
  const radius=Math.max(...s.sections.map(p=>Math.max(p[3],p[4])));
  const fur=s.finish==='fur';
  const axis='xyz'.indexOf(s.axis);
  const base=Math.min(fur?64:48,Math.max(fur?20:32,4*Math.ceil(18*Math.sqrt(radius)*(fur?1.22:1))));
  const reach=Math.min(...(s.brushes??[]).map(b=>Math.min(...b.slice(3,6).filter((_,i)=>i!==axis))));
  // Resolve the smallest stroke without paying for dense rings everywhere.
  const full=Math.max(base,s.contours?.length?64:0,Math.min(96,4*Math.ceil(5*radius/reach)));
  // Bound chord error in world space. A tiny whisker should not inherit
  // the same angular resolution as the skull just because it has a brush.
  const face=!!s.eyes?.length;
  const target=face?.00095:radius<.01?.00035:.00155;
  const angular=4*Math.ceil(Math.PI/Math.acos(1-Math.min(.7,target/radius))/4);
  const ring=optimize?Math.min(full,Math.max(8,face?52:0,angular,s.contours?.length?16:0)):full;
  const rows=[s.sections[0]];
  const pointsEnd=s.sections[s.sections.length-1][axis];
  const tolerance=Math.min(.004,radius*.019);
  for(let k=0;k<s.sections.length-1;k++){
    const samples=Array.from({length:9},(_,i)=>curve(k,i/8));
    function simplify(lo:number,hi:number){
      const a=samples[lo],b=samples[hi];
      const turn=Math.abs(a[5]-b[5])*Math.PI/180;
      let error=radius*(1-Math.cos(Math.min(Math.PI,turn/2)));
      for(let i=lo+1;i<hi;i++){
        const t=(i-lo)/(hi-lo);
        const d=samples[i].map((n,j)=>n-(a[j]+t*(b[j]-a[j])));
        error=Math.max(error,Math.hypot(...d.slice(0,3))+Math.hypot(d[3],d[4])+radius*Math.abs(d[5])*Math.PI/180);
      }
      // Fur also needs enough axial samples to follow the changing outline.
      const crossesBrush=s.brushes?.some(brush=>{
        const center=brush[axis],r=brush[axis+3];
        return a[axis]<center+r&&b[axis]>center-r&&b[axis]-a[axis]>r*.3;
      });
      const span=b[axis]-a[axis],total=pointsEnd-s.sections[0][axis];
      const contour=s.contours?.some(([,v,,h,amount])=>
        Math.abs(amount)*radius>target&&span>h*total*.65&&
        a[axis]<s.sections[0][axis]+(v+h)*total&&b[axis]>s.sections[0][axis]+(v-h)*total);
      const split=optimize
        ? error>target*1.7||contour||((crossesBrush||s.follow)&&hi-lo>4)
        : crossesBrush||((s.follow||s.contours?.length)&&hi-lo>2)||error>tolerance||(fur&&hi-lo>4);
      if(hi-lo>1&&split){
        const mid=(lo+hi)/2;
        simplify(lo,mid);simplify(mid,hi);
      }else rows.push(b);
    }
    simplify(0,8);
  }
  return {ring,rows};
}

// Evaluate every brush on the original skin, so the order of strokes cannot
// affect the result. Cubic falloff reaches zero slope at the support boundary.
export function sculptSkin(positions:number[],brushes:number[][]){
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1],z=positions[i+2];
    for(const [cx,cy,cz,rx,ry,rz,dx,dy,dz] of brushes){
      const d=((x-cx)/rx)**2+((y-cy)/ry)**2+((z-cz)/rz)**2;
      if(d>=1)continue;
      const weight=(1-d)**3;
      positions[i]+=dx*weight;
      positions[i+1]+=dy*weight;
      positions[i+2]+=dz*weight;
    }
  }
}

// Compact, periodic local changes to the cross section. Keep the combined
// radius positive even if several negative strokes coincide at the UV seam.
export function contourScale(strokes:number[][],u:number,v:number){
  let change=0;
  for(const [x,y,w,h,amount] of strokes){
    const du=Math.abs(u-x);
    const r=(Math.min(du,1-du)/w)**2+((v-y)/h)**2;
    if(r<1)change+=amount*(1-r)**2;
  }
  return 1+Math.max(-.7,Math.min(.9,change));
}

// Minimal rotation from the stack axis toward the local path tangent. The
// strictly increasing stack coordinate rules out a 180-degree singularity.
export function ringFrame(rows:number[][],i:number,axis:number,follow:number){
  const lo=rows[Math.max(i-1,0)],hi=rows[Math.min(i+1,rows.length-1)];
  const d=hi.slice(0,3).map((x,k)=>x-lo[k]);
  const length=Math.hypot(...d);
  const tangent=d.map((x,k)=>follow*x/length+(k===axis?1-follow:0));
  const norm=Math.hypot(...tangent);
  const n=tangent.map(x=>x/norm);
  const rotate=(point:number[])=>{
    const dot=point[0]*n[0]+point[1]*n[1]+point[2]*n[2];
    return point.map((x,k)=>k===axis?-dot:x-n[k]*dot/(1+n[axis]));
  };
  return {n,rotate};
}
