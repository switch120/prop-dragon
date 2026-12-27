// Index order matches t.kind in the verified flight script. Only airborne
// presentation is supported. Never replace the GLB shared with the hand and floor.
export const throwPaths=['shockwave','snare','vortex'].map(name=>'assets/supplies/'+name+'.glb');
export type ThrowProfile={held:number;air:number;y:number};

export function throwProfile(path:string):ThrowProfile|undefined{
  const index=throwPaths.indexOf(path);
  return index<0?undefined:{held:0.42,air:index===1?0.85:0.57,y:-0.073};
}

export function matchesThrow(path:string,profile?:ThrowProfile){
  const expected=throwProfile(path);
  return !!expected&&profile?.held===expected.held&&profile.air===expected.air&&profile.y===expected.y;
}
