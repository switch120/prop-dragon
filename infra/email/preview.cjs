'use strict';
// node infra/email/preview.cjs > /tmp/prop-dragon-email-preview.html
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {confirmation,account} = require('./messages.cjs');
const token = 'x'.repeat(43);
const issue = readFileSync(join(__dirname,'../newsletter/weekly.html'),'utf8');
const messages = [
  confirmation(token,'homepage',false), confirmation(token,'homepage',true),
  confirmation(token,'web-product-updates-v1',false),
  ...['Authentication','ForgotPassword','Verify'].map(kind=>account(kind,'12345678')),
  {subject:'Prop Dragon Weekly · Editorial template',html:issue}
];
const escape = text => text.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
console.log(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prop Dragon email previews</title>
<style>
body{margin:0 auto;max-width:1200px;padding:28px 12px;background:#15191f;color:#f9f4ed;font:16px/1.5 Arial,sans-serif}
h1{font-size:28px;margin:0} p{color:#c4cbd5} h2{font-size:17px;color:#ffb987}
main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,465px),1fr));gap:24px}
iframe{border:none;display:block;width:100%;height:660px;border-radius:8px}
article:last-child iframe{height:1050px}
</style><h1>Prop Dragon email previews</h1>
<p>Sample messages with inactive links and fictional codes. The last preview is a blank issue for editing.</p>
<main>${messages.map(({subject,html})=>`<article><h2>${escape(subject)}</h2>
<iframe sandbox title="${escape(subject)}" srcdoc="${escape(html.replace(/ href="[^"]*"/g,''))}"></iframe></article>`).join('')}</main></html>`);
