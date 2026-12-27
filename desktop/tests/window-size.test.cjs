'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {openingBounds,rememberSize}=require('../window-size.cjs');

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
