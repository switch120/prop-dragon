'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {handler,confirmation} = require('../email/messages.cjs');
test('confirmation parts both carry exactly one matching link with a clear purpose and expiry',()=>{
  for (const [source,back] of [['homepage',true],['access-request',false],['desktop-updates-v1',false],['delivery-check',false]]) {
    const token = 'a'.repeat(43);
    const {subject,html,text} = confirmation(token,source,back);
    assert.match(subject,/Prop Dragon Weekly/);
    for (const part of [text,html]) {
      assert.equal(part.split('https://propdragon.app/#confirm-newsletter='+token).length,2);
      assert.match(part,/24 hours/);
      assert.match(part,/Confirm subscription/);
      if (back) assert.match(part,/stay unsubscribed/);
      if (source==='delivery-check') assert.match(part,/won’t subscribe/);
      if (source==='desktop-updates-v1') assert.match(part,/optional/);
    }
    assert.doesNotMatch(html,/<script|<img|<form/i);
  }
});

test('Cognito messages preserve placeholders, stay link-free and never interpolate user metadata',async()=>{
  for (const [kind,subject] of [['Authentication','sign-in'],['ForgotPassword','password reset'],['SignUp','verification'],
    ['UpdateUserAttribute','verification'],['VerifyUserAttribute','verification'],['ResendCode','verification'],['AdminCreateUser',null]]) {
    const event={triggerSource:'CustomMessage_'+kind,request:{codeParameter:'{####}',userAttributes:{name:'unsafe'}},response:{}};
    const {response} = await handler(event);
    if (!subject) { assert.deepEqual(response,{}); continue; }
    assert.ok(response.emailSubject.includes('Prop Dragon '+subject));
    assert.equal(response.emailMessage.split('{####}').length,2);
    assert.doesNotMatch(response.emailMessage,/unsafe|href|<script|<img|Weekly|newsletter/i);
    assert.ok(Buffer.byteLength(response.emailMessage)<20000);
  }
});
