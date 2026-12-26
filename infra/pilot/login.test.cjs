'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('only the approved login origin and AWS prefix domains can enter the Studio build',async()=>{
  const {hosted}=await import('../../preview/pilot.mjs');
  const config={api:'https://example.execute-api.us-east-1.amazonaws.com',client:'test',origin:'https://propdragon.app'};
  const host='https://login.propdragon.app';
  for(const domain of [host,'https://example.auth.us-east-1.amazoncognito.com']){
    const page=hosted({...config,domain},'');
    assert.equal(page.config.domain,domain);
    assert.ok(page.connect.split(' ').includes(domain));
  }
  for(const domain of [host+'.example.org',host+'/path',host+'@example.org','http://login.propdragon.app',[host]]){
    assert.throws(()=>hosted({...config,domain},''),/Invalid web configuration/);
  }
});
