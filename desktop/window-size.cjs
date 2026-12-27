'use strict';
const fs=require('node:fs');
const path=require('node:path');
const file=dir=>path.join(dir,'window-size.json');
const displayFile=dir=>path.join(dir,'window-display.json');

function save(target,value){
  const tmp=target+'.tmp';
  try{
    fs.writeFileSync(tmp,JSON.stringify(value),{mode:0o600});
    fs.renameSync(tmp,target);
  }catch{} // A read-only profile should still allow moving and resizing.
}

// Electron identifies a display, not a Mission Control Space. Never store
// absolute coordinates, which can put a window offscreen after rearranging.
const validDisplay=id=>Number.isSafeInteger(id)&&id!==-1&&id!==-10;
function savedDisplay(dir){
  try{
    const {id}=JSON.parse(fs.readFileSync(displayFile(dir),'utf8'));
    if(validDisplay(id))return id;
  }catch{} // First launch, updated from a size-only version or invalid data.
}
function openingDisplay(dir,screen){
  const id=savedDisplay(dir);
  return (id!==undefined&&screen.getAllDisplays().find(d=>d.id===id))||
    screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
}
function rememberDisplay(win,dir,screen){
  win.once('show',()=>{
    let current=savedDisplay(dir);
    function update(){
      const {id}=screen.getDisplayMatching(win.getBounds());
      if(!validDisplay(id)||id===current)return;
      const previous=current;
      current=id;
      // Keep a disconnected display as the preference while macOS moves
      // the window to a temporary fallback. An ensuing drag can choose anew.
      if(previous!==undefined&&!screen.getAllDisplays().some(d=>d.id===previous))return;
      save(displayFile(dir),{id});
    }
    update();
    win.on('moved',update);
  });
}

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
    save(file(dir),{width,height});
  });
}

module.exports={openingBounds,rememberSize,openingDisplay,rememberDisplay};
