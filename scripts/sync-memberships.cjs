// Copy the public catalog to the separately built marketing repository.
const fs=require('node:fs'),path=require('node:path');
const catalog=require('../shared/memberships.json');
const checks=require('node:assert/strict');
const {allowance}=require('../infra/community/allowance.cjs');
const {limits}=require('../infra/community/folders.cjs');
for(const p of catalog.plans){
  const a=allowance(p.name,false,{},Date.now());
  checks.deepEqual([a.agent.issued,a.render.issued,a.bonus.issued],[p.agent,p.render,p.bonus]);
  checks.equal(limits(p.name).storage,parseInt(p.storage)*2**(p.storage.includes('GiB')?30:20));
  checks.equal(p.annual,10*p.monthly);
}
for(const c of catalog.campaigns){
  checks.ok(Date.parse(c.from)<Date.parse(c.until)&&c.from.endsWith('Z')&&c.until.endsWith('Z'));
  checks.ok(Number.isInteger(c.percent)&&c.percent>0&&c.percent<=100&&/^[A-Z0-9_-]{3,30}$/.test(c.code));
  checks.ok(['monthly','annual'].includes(c.cycle)&&c.tiers.length&&c.tiers.every(t=>catalog.plans.some(p=>p.name===t&&p.monthly)));
  for(const other of catalog.campaigns)if(c!==other&&c.cycle===other.cycle&&c.tiers.some(t=>other.tiers.includes(t)))
    checks.ok(Date.parse(c.until)<=Date.parse(other.from)||Date.parse(other.until)<=Date.parse(c.from));
}
for(const file of ['membership.ts','memberships.json']){
  const src=path.join(__dirname,'../shared',file),dst=path.join(__dirname,'../../prop-dragon-site/ui',file);
  if(process.argv.includes('--write'))fs.copyFileSync(src,dst);
  checks.ok(fs.readFileSync(src).equals(fs.readFileSync(dst)),file+' needs sync');
}
