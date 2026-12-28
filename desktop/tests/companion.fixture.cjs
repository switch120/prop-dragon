const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
module.exports=async function companionCheck(context,origin,compact,shot){
  const p=await context.newPage();
  p.setDefaultTimeout(7500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const art=name=>'data:image/webp;base64,'+fs.readFileSync(path.join(__dirname,'../perch',name+'.webp')).toString('base64');
  await p.addInitScript(({idle,still,compact})=>{
    localStorage.setItem('project','cinder');
    localStorage.setItem('prop-dragon:local:preferences',JSON.stringify({compact}));
    window.actions=[];
    window.dragon={progress:()=>()=>{},settings:callback=>{window.settings=callback;return ()=>{};},
      status:async()=>({value:{native:true,version:'test',blender:true,python:true,godot:true,reports:{}}}),
      readPaste:async bytes=>({value:bytes instanceof Uint8Array&&bytes.length===4?'Godot line 27':'Invalid PNG'}),
      companionEvent:fn=>{window.ping=fn;return ()=>{};},
      companion:async action=>{
        window.actions.push(action);
        return {value:({idle,still,float:{shortcut:!compact}})[action]??true};
      }};
  },{still:art('still'),idle:art('idle'),compact});
  const button=name=>p.getByRole('button',{name,exact:true});
  const launch=button('Open Copper companion'),modal=p.locator('pd-companion dialog'),field=modal.getByRole('textbox');
  try{
    await p.goto(origin);await p.locator('.surface canvas').waitFor();
    await launch.click();
    await modal.locator('img').evaluate(img=>img.decode());
    assert.equal(await modal.locator('img').evaluate(img=>img.naturalWidth),256);
    assert(await field.evaluate(el=>document.activeElement===el));
    assert.equal(await p.evaluate(()=>window.actions.includes('idle')),false);
    assert.equal(await modal.getByRole('button',{name:'Beacon'}).getAttribute('aria-pressed'),'true');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await shot(p,'companion');
    await field.evaluate(el=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([new Uint8Array([137,80,78,71])],'screenshot.png',{type:'image/png'}));
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:transfer,bubbles:true,cancelable:true}));
    });
    await modal.getByRole('alert').filter({hasText:'private details'}).waitFor();
    assert.equal(await field.inputValue(),'Godot line 27');
    await button('Clear').click();
    await button('Technical advice').click();
    await button('Review in chat').click();
    const draft=p.locator('gam-guide textarea');
    await draft.waitFor();
    await p.waitForFunction(()=>document.querySelector('gam-guide textarea')?.value.includes('What would you measure'));
    assert.match(await draft.inputValue(),/What would you measure/);
    await launch.click();await field.fill('Do not replace my text.');
    await button('Review in chat').click();
    await modal.getByRole('alert').filter({hasText:'unsent'}).waitFor();
    assert.match(await draft.inputValue(),/What would you measure/);
    await p.keyboard.press('Escape');
    await p.keyboard.press(process.platform==='darwin'?'Meta+Alt+k':'Control+Alt+k');
    await button('Project').click();
    await modal.locator('summary').click();
    await button('Ask about this check').click();
    await button('Review in chat').waitFor();
    assert.match(await field.inputValue(),/Dense geometry/);
    await button('Float on desktop').click();
    await button('Return to Studio').waitFor();
    await modal.getByRole('status').filter({hasText:compact?'Shortcut unavailable':'opens Studio'}).waitFor();
    await shot(p,'companion-checks');
    await field.fill('Optimize Beacon');
    await button('Review in chat').click();
    const project=p.locator('gam-thread textarea');
    await project.waitFor();
    await p.waitForFunction(()=>document.querySelector('gam-thread textarea')?.value.startsWith('Question for Copper'));
    assert.equal(await project.inputValue(),'Question for Copper\nOptimize Beacon');
    assert.equal(await button('Optimize Beacon').count(),0);
    await p.evaluate(()=>window.ping('ask'));
    await modal.waitFor();
    await button('Return to Studio').click();
    await p.emulateMedia({reducedMotion:'no-preference'});
    await button('Pause motion').click();
    await button('Resume motion').waitFor();
    await p.keyboard.press('Escape');
    await p.evaluate(()=>window.settings('General'));
    await p.getByRole('switch',{name:'Copper companion'}).click();
    await launch.waitFor({state:'detached'});
    assert.equal(await p.evaluate(()=>window.actions.at(-1)),'dock');
    assert.deepEqual(errors,[]);
    console.log('PASS companion',p.viewportSize());
  }catch(err){console.error(errors);await shot(p,'companion-failure');throw err;}
  finally{await p.close();}
};
