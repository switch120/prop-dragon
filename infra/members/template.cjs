'use strict';
const fs=require('node:fs'),path=require('node:path');
const source=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const template=source('template.yaml').replace('          // INSTALLATION_GATE',()=>
  source('../installation.cjs').trimEnd().replace(/^/gm,'          '));
if(!template.includes('exports.protectedHandler='))throw Error('Missing installation gate');
if(require.main===module)process.stdout.write(template);
module.exports=template;
