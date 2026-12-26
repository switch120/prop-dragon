'use strict';
const fs=require('node:fs'),path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const template=source('template.yaml').replace('          // IDENTITY_GATE',()=>
  ('const {identity:verifiedIdentity}=(()=>{const module={};\n'+source('../community/identity.cjs')+'return module.exports;})();').replace(/^/gm,'          ')).replace('          // ADMISSION_GATE',()=>
  ('const {admit}=(()=>{const module={};\n'+source('../admission.cjs')+'return module.exports;})();').replace(/^/gm,'          ')).replace('          // INSTALLATION_GATE',()=>
  source('../installation.cjs').trimEnd().replace(/^/gm,'          '));
if(!template.includes('exports.protectedHandler='))throw Error('Missing installation gate');
if(require.main===module)process.stdout.write(template);
module.exports=template;
