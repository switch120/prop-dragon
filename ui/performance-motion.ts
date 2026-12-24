export type Point = {x:number; y:number}; // normalized image coordinates
export type Pose = {time:number; pivot:Point; tip:Point}; // seconds
export type Track = {
  index:number; bone:string; axis:'x'|'y'|'z'; gain:number; poses:Pose[];
};

export function insertPose(poses:Pose[], pose:Pose) {
  return [...poses.filter(p => Math.abs(p.time - pose.time) > 0.005), pose].sort((a,b) => a.time - b.time);
}

/** Unwrap across the ±180° seam and measure every offset from the first pose. */
export function rotationKeys(track:Track, aspect:number) {
  let last = 0, delta = 0;
  return track.poses.map((pose,i) => {
    const {pivot,tip} = pose;
    const angle = Math.atan2(pivot.y - tip.y, (tip.x - pivot.x) * aspect);
    if (i) delta += Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
    last = angle;
    return {...pose, degrees:delta * 180 / Math.PI * track.gain};
  });
}

export function rotationAt(keys:{time:number; degrees:number}[], time:number) {
  if (!keys.length || time <= keys[0].time) return keys[0]?.degrees ?? 0;
  for (let i = 1; i < keys.length; i++) {
    if (time > keys[i].time) continue;
    const a = keys[i-1], b = keys[i];
    return a.degrees + (b.degrees - a.degrees) * (time - a.time) / (b.time - a.time);
  }
  return keys[keys.length-1].degrees;
}

export type GrayFrame = {width:number; height:number; values:Uint8Array};

/** Local block matching between neighboring video frames. Reject featureless
 * and poorly matching patches so the operator can replace them by hand. */
export function trackPoint(before:GrayFrame, after:GrayFrame, point:Point):Point|null {
  const {width:w,height:h,values:a} = before, b = after.values;
  if (after.width !== w || after.height !== h || a.length !== w*h || b.length !== w*h) return null;
  const x = Math.round(point.x*(w-1)), y = Math.round(point.y*(h-1));
  const inside = (u:number,v:number) => u >= 4 && v >= 4 && u < w-4 && v < h-4;
  if (!inside(x,y)) return null;
  let sum = 0, squares = 0;
  for (let j=-4;j<=4;j++) for (let i=-4;i<=4;i++) {
    const pixel = a[(y+j)*w+x+i];
    sum += pixel;
    squares += pixel * pixel;
  }
  const variance = squares - sum*sum/81;
  if (variance < 81*36) return null;
  let best = Infinity, dx = 0, dy = 0;
  for (let v=-12;v<=12;v++) for (let u=-12;u<=12;u++) {
    if (!inside(x+u,y+v)) continue;
    let error = u*u+v*v;
    for (let j=-4;j<=4 && error < best;j++) for (let i=-4;i<=4;i++) {
      const k=(y+j)*w+x+i;
      error += (a[k]-b[k+v*w+u])**2;
    }
    if (error < best) { best=error; dx=u; dy=v; }
  }
  return best < variance*0.6 ? {x:point.x+dx/(w-1), y:point.y+dy/(h-1)} : null;
}
