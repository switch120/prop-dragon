'use strict';
// Disposable captures only. Enter on the default button may erase both stills.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
async function test(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM,
    args:['--host-resolver-rules=MAP * ~NOTFOUND','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:820},serviceWorkers:'block'});
    page.setDefaultTimeout(12000);
    const url='https://example.test/';
    await page.routeWebSocket('**/*',ws=>ws.close());
    await page.route('**/*',r=>r.request().url()===url?
      r.fulfill({contentType:'text/html',path:'dist/preview/index.html'}):r.abort());
    await page.goto(url);
    const button=name=>page.getByRole('button',{name,exact:true});
    for(const label of ['Capture A','Capture B','Review'])await button(label).click();
    const review=page.locator('.compare-shots');
    await review.waitFor();
    const focused=()=>page.evaluate(()=>document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim());
    const focus=await focused();
    if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,'comparison.png')});
    await page.keyboard.press('Escape');
    await review.waitFor({state:'hidden'});
    assert(await button('Review').evaluate(el=>el===document.activeElement));
    await page.keyboard.press('Enter');
    await review.waitFor();
    assert.equal(await focused(),focus);
    await page.keyboard.press('Enter');
    await review.waitFor({state:'hidden'});
    // Closing the native dialog is synchronous. Angular updates the strip
    // on the following render, when Capture C may be replaced by Capture A.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    await button(/Capture [AC]/).waitFor();
    const count=await button(/View still/).count();
    console.log('Escape returned to Review. Initial comparison focus:',focus,'· stills after Enter:',count);
    if(count!==2||focus==='Clear stills'){
      console.warn('UX review: Compare stills initially focuses '+focus+' and Enter leaves '+count+' of 2 captures');
      if(process.argv.includes('--strict-ux'))process.exitCode=1;
    }
  }finally{await browser.close();}
}
test().catch(error=>{console.error(error.message.slice(0,250));process.exitCode=1;});
