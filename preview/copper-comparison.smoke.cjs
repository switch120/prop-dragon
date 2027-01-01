'use strict';
// A local snapshot must work with external network requests blocked.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const {Client}=require('@modelcontextprotocol/client');
const {StdioClientTransport}=require('@modelcontextprotocol/client/stdio');
const {game}=require('../tests/check-fixture.cjs');
const build=require('../plugins/copper/build.cjs');

async function main(){
  const base=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'compare-check-')));
  let browser;
  try{
    const profile=join(base,'profile'),root=join(base,'Door');
    const a=game(root,profile,'Check the latch. </script><script>document.title="oops"</script>');
    const {dest}=await build([join(base,'shared'),'--workspace','--checks',profile,'--reviews']);
    const {copper}=JSON.parse(fs.readFileSync(join(dest,'codex/plugins/copper/.mcp.json'))).mcpServers;
    const client=new Client({name:'preview',version:'1.0.0'});
    let url;
    try{
      await client.connect(new StdioClientTransport({...copper,cwd:root}));
      const response=await client.callTool({name:'copper_compare_optimization',arguments:{path:a.file,source:a.pair.source,candidate:a.pair.digest,focus:'Latch'}});
      assert(!response.isError,response.content[0].text);
      url=response.structuredContent.viewer;
    }finally{await client.close();}
    browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM,args:['--enable-unsafe-swiftshader']});
    const page=await browser.newPage({viewport:{width:1180,height:840},acceptDownloads:true});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      if(/^(file|blob|data):/.test(route.request().url()))return route.continue();
      errors.push('Network request');return route.abort();
    });
    await page.goto(url);
    const button=name=>page.getByRole('button',{name,exact:true});
    await button('Latch').waitFor();
    assert.equal(await button('Latch').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('canvas').count(),2);
    assert.equal(await page.title(),'Copper · Compare models');
    await button('Wireframe').click();await button('Overlay').click();
    const slider=page.getByRole('slider');await slider.focus();await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(),'51');
    await button('Panel').click();
    const download=page.waitForEvent('download');
    await button('Save image').click();
    const file=await (await download).path();
    assert.equal(fs.readFileSync(file).subarray(1,4).toString(),'PNG');
    await button('Whole model').click();await button('Overlay').click();
    await page.setViewportSize({width:320,height:740});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
    console.log('Passed offline comparison, part focus, two 3D views, wireframe, overlay, PNG and narrow layout.');
  }finally{await browser?.close();fs.rmSync(base,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
