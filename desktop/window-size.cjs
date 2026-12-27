'use strict';
const fs=require('node:fs');
const path=require('node:path');
const file=dir=>path.join(dir,'window-size.json');

// Size is a device preference. Always open on a connected display, in DIP units.
function openingBounds(dir,area){
  let w=1500,h=956;
  try{
    const {width,height}=JSON.parse(fs.readFileSync(file(dir),'utf8'));
    if([width,height].every(n=>Number.isSafeInteger(n)&&n>0)){
      w=width;
      h=height;
    }
  }catch{} // A missing or damaged preference must never prevent startup.
  const minWidth=Math.min(1050,area.width),minHeight=Math.min(710,area.height);
  const width=Math.min(area.width,Math.max(w,minWidth));
  const height=Math.min(area.height,Math.max(h,minHeight));
  return {width,height,minWidth,minHeight,x:area.x+Math.floor((area.width-width)/2),
    y:area.y+Math.floor((area.height-height)/2)};
}

// macOS has no Electron snap flag. Recognize standard halves, thirds and
// quarters only at the work-area edges, allowing for the tiling margins.
function tiled(bounds,area){
  const near=(a,b)=>Math.abs(a-b)<=16;
  const aligned=(start,size,total)=>near(start,0)||near(start+size,total);
  const column=aligned(bounds.x-area.x,bounds.width,area.width);
  const row=aligned(bounds.y-area.y,bounds.height,area.height);
  const fullWidth=near(bounds.width,area.width),fullHeight=near(bounds.height,area.height);
  const halfWidth=near(bounds.width,area.width/2),halfHeight=near(bounds.height,area.height/2);
  const third=[1,2].some(n=>near(bounds.width,area.width*n/3));
  return column&&row&&((fullHeight&&(fullWidth||halfWidth||third))||(halfHeight&&(fullWidth||halfWidth)));
}

function rememberSize(win,dir,screen){
  // Use completed resizes, never window creation, hide, display changes or quit.
  win.on('resized',()=>{
    if(win.isMinimized()||win.isMaximized()||win.isFullScreen()||win.isSimpleFullScreen?.()||win.isSnapped?.())return;
    const bounds=win.getBounds();
    if(tiled(bounds,screen.getDisplayMatching(bounds).workArea))return;
    const {width,height}=bounds;
    const target=file(dir),tmp=target+'.tmp';
    try{
      fs.writeFileSync(tmp,JSON.stringify({width,height}),{mode:0o600});
      fs.renameSync(tmp,target);
    }catch{} // A read-only profile should still allow resizing.
  });
}

module.exports={openingBounds,rememberSize};
