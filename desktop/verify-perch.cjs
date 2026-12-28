// Run with the just-signed app in Node mode. Never open a window or user profile.
const {readFileSync,accessSync,constants}=require('node:fs');
const {join}=require('node:path');
const assert=require('node:assert/strict');
const [contents,source]=process.argv.slice(2);
for(const file of ['main.cjs','preload.cjs','companion.cjs','perch/preload.cjs','perch/index.html',
  'perch/perch.css','perch/perch.js','perch/still.webp','perch/idle.webp','perch/rest.webp','perch/curious.webp']){
  const actual=readFileSync(join(contents,'Resources/app.asar',file));
  assert(actual.length && actual.equals(readFileSync(join(source,file))), 'Packaged Copper mismatch in '+file);
}
accessSync(join(contents,'Helpers/ReadCopperPaste'),constants.X_OK);
console.log('Verified packaged Copper companion and paste helper.');
