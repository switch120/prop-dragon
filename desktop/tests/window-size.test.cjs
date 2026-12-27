'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {openingBounds,rememberSize,openingDisplay,rememberDisplay}=require('../window-size.cjs');

const large={x:-2560,y:30,width:2560,height:1560};
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pd-size-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const win=Object.assign(new EventEmitter(),{
    getBounds:()=>win.bounds,isMaximized:()=>false,isFullScreen:()=>false,isMinimized:()=>false
  });
  rememberSize(win,dir,{getDisplayMatching:()=>({workArea:large})});
  function finish(width,height,x=-2400,y=90){
    win.bounds={x,y,width,height};
    win.emit('resized');
  }
  return {dir,win,finish};
}

test('restore the finished normal resize on the current display without persisting position',t=>{
  const {dir,win,finish}=fixture(t);
  assert.equal(openingBounds(dir,large).width,1500);
  finish(1814,1130);
  win.bounds.width=1900;
  win.emit('resize');
  assert.deepEqual(openingBounds(dir,large),{width:1814,height:1130,x:-2187,y:245,minWidth:1050,minHeight:710});
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir,'window-size.json'))),{width:1814,height:1130});
  finish(1740,1060);
  assert.equal(openingBounds(dir,large).width,1740);
});

test('zoom, minimize, full screen, snapping and macOS edge tiles keep the last floating size',t=>{
  const {dir,win,finish}=fixture(t);
  finish(1780,1110);
  for(const key of ['isFullScreen','isSimpleFullScreen','isMaximized','isMinimized','isSnapped']){
    win[key]=()=>true;
    finish(1620,970);
    win[key]=()=>false;
    assert.equal(openingBounds(dir,large).width,1780,key);
  }
  for(const tile of [[1280,1560,-2560,30],[1268,1544,-1276,38],[1280,780,-1280,810],
                     [2560,780,-2560,30],[2560,1560,-2560,30],[1696,1544,-2552,38]]){
    finish(...tile);
    assert.equal(openingBounds(dir,large).width,1780);
  }
  finish(1280,780,-2300,120);
  assert.equal(openingBounds(dir,large).width,1280);
});

test('screen fit never overwrites a larger preference',t=>{
  const {dir,finish}=fixture(t);
  finish(2100,1260);
  const small={x:40,y:25,width:1024,height:700};
  assert.deepEqual(openingBounds(dir,small),{...small,minWidth:1024,minHeight:700});
  assert.equal(openingBounds(dir,large).width,2100);
});

test('invalid preferences and failed writes leave the app usable',t=>{
  const {dir,finish}=fixture(t);
  const file=path.join(dir,'window-size.json');
  for(const data of ['{','null','{"width":-3,"height":500}','{"width":"1700","height":750}']){
    fs.writeFileSync(file,data);
    assert.equal(openingBounds(dir,large).width,1500);
  }
  fs.unlinkSync(file);
  fs.mkdirSync(file);
  finish(1700,960);
  assert.equal(openingBounds(dir,large).width,1500);
});

function displays(t){
  const {win,dir,finish}=fixture(t);
  const laptop={id:11,workArea:{x:0,y:20,width:1440,height:880}};
  const external={id:22,workArea:large};
  const screen={
    connected:[laptop,external],pointer:laptop,actual:laptop,
    getAllDisplays:()=>screen.connected,
    getCursorScreenPoint:()=>({x:screen.pointer.workArea.x+50,y:50}),
    getDisplayNearestPoint:()=>screen.pointer,
    getDisplayMatching:()=>screen.actual
  };
  rememberDisplay(win,dir,screen);
  const move=display=>{screen.actual=display;win.emit('moved');};
  return {win,screen,laptop,external,finish,move,launch:()=>openingDisplay(dir,screen),
    file:path.join(dir,'window-display.json'),layout:()=>openingBounds(dir,openingDisplay(dir,screen).workArea)};
}

test('first visible display and later moves persist independently of floating dimensions',t=>{
  const {win,screen,laptop,external,finish,move,launch,file,layout}=displays(t);
  assert.equal(launch(),laptop);
  assert(!fs.existsSync(file));
  win.emit('show');
  screen.pointer=external;
  assert.equal(launch(),laptop);
  move(external);
  screen.pointer=laptop;
  assert.equal(launch(),external);
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),{id:22});
  finish(1876,991);
  move(laptop);
  assert.equal(layout().width,laptop.workArea.width);
  move(external);
  external.workArea={...large,x:1440};
  const bounds=layout();
  assert.equal(bounds.width,1876);
  assert.equal(bounds.height,991);
  assert.equal(bounds.x,1440+(large.width-1876)/2);
});

test('unplugging a display or relaunching on a fallback preserves the requested display',t=>{
  const {win,screen,laptop,external,move,launch}=displays(t);
  screen.actual=external;
  win.emit('show');
  screen.connected=[laptop];
  move(laptop);
  assert.equal(launch(),laptop);
  screen.connected.push(external);
  assert.equal(launch(),external);
  const second=displays(t);
  fs.writeFileSync(second.file,JSON.stringify({id:external.id}));
  second.screen.connected=[laptop];
  second.win.emit('show');
  second.screen.connected.push(external);
  assert.equal(second.launch(),external);
});

test('invalid IDs, damaged files and read-only profiles keep pointer fallback usable',t=>{
  const {win,screen,laptop,external,move,file,launch}=displays(t);
  for(const data of ['{','null','{"id":"22"}','{"id":-1}','{"id":-10}']){
    fs.writeFileSync(file,data);
    assert.equal(launch(),laptop);
  }
  screen.actual={...external,id:-1};
  win.emit('show');
  move({...external,id:-10});
  assert.equal(fs.readFileSync(file,'utf8'),'{"id":-10}');
  fs.unlinkSync(file);
  fs.mkdirSync(file);
  move(external);
  assert.equal(launch(),laptop);
});
