'use strict';
// Exercise the installed launch contract without a model request or game run.
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {Client}=require('@modelcontextprotocol/client');
const {StdioClientTransport}=require('@modelcontextprotocol/client/stdio');
const tools=['review_assets','search_assets','inspect_asset','find_dependencies','review_integration','previous_results','request_import'].map(s=>'copper_'+s);
async function session(folder,name,fn,launch={}){
  const json=JSON.parse(readFileSync(join(folder,'.mcp.json'),'utf8'));
  const params=json.mcpServers[name];
  assert.equal(params.type,'stdio');
  const client=new Client({name:'copper-local-test',version:'1.0.0'});
  try{
    await client.connect(new StdioClientTransport({...params,...launch}));
    const list=await client.listTools();
    const expected=params.args.at(-1)==='--review-only'?tools.filter(t=>t!=='copper_request_import'):tools;
    assert.deepEqual(list.tools.map(t=>t.name).sort(),[...expected].sort());
    const upfront=list.tools.filter(t=>t._meta?.['anthropic/alwaysLoad']===true);
    assert.deepEqual(upfront.map(t=>t.name),['copper_review_assets']);
    for(const t of list.tools){
      assert.equal(t.annotations.readOnlyHint,t.name!=='copper_request_import');
      assert.equal(t.annotations.idempotentHint,t.name!=='copper_request_import');
      assert.equal(t.annotations.openWorldHint,false);
      assert.equal(t.annotations.destructiveHint,false);
    }
    const call=async(name,args={})=>{
      const r=await client.callTool({name:'copper_'+name,arguments:args});
      assert.ok(!r.isError,r.content[0].text);
      assert.deepEqual(r.structuredContent,JSON.parse(r.content[0].text));
      return r.structuredContent;
    };
    return await fn(call,client);
  }finally{await client.close();}
}
module.exports=session;
