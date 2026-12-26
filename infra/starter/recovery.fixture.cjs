'use strict';
// Disposable integration fixture only. Recreate records in different tables
// and use an independent in-memory object store. Never open AWS connections.
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
module.exports=async function rehearse({db,sdk,env,call,sub,second,pk,entry,file,hash,privateObjects,invoke}){
  const endpoint=await db.config.endpoint();
  assert.equal(endpoint.hostname,'127.0.0.1');
  assert.match(env.MEMBERS,/^Members\d+$/);
  assert.match(env.CATALOG,/^Catalog\d+$/);
  const owner='HOSTED#'+second.sub,control='HOSTED#'+sub;
  const getMember=async id=>(await db.send(new sdk.GetItemCommand({TableName:env.MEMBERS,
    Key:{id:{S:id}},ConsistentRead:true}))).Item;
  const rows=async (TableName,key)=>{
    const values=[];
    let cursor;
    do{
      const page=await db.send(new sdk.QueryCommand({TableName,ConsistentRead:true,
        KeyConditionExpression:'pk=:k',ExpressionAttributeValues:{':k':{S:key}},ExclusiveStartKey:cursor}));
      values.push(...page.Items);
      cursor=page.LastEvaluatedKey;
    }while(cursor);
    return values;
  };
  const source=await rows(env.CATALOG,owner);
  const {inviteKey}=require('../admission.cjs');
  const seat=await getMember(inviteKey(second.email));
  assert.equal(seat.claimedBy.S,second.sub);
  const other=await rows(env.CATALOG,control);
  const usage='STARTER#'+second.sub,peerUsage='STARTER#'+sub;
  const usageRows=[usage,peerUsage,'STARTER#GLOBAL'].map((key,i)=>({
    pk:{S:key},sk:{S:i===2?'AI-PILOT':'REQUEST#'+randomUUID()},settledMicros:{N:String(100+i)}
  }));
  const account=await getMember(second.sub),peer=await getMember(sub);
  assert.equal(account.marketingOptIn.BOOL,false);
  assert.equal(account.status.S,'active');
  const names={MEMBERS:'DrillDirectory'+Date.now(),CATALOG:'DrillCatalog'+Date.now()};
  for(const [name,parts,items] of [['MEMBERS',['id'],[account,peer,seat]],['CATALOG',['pk','sk'],[...source,...other,...usageRows]]]){
    const TableName=names[name];
    await db.send(new sdk.CreateTableCommand({TableName,BillingMode:'PAY_PER_REQUEST',
      AttributeDefinitions:parts.map(AttributeName=>({AttributeName,AttributeType:'S'})),
      KeySchema:parts.map((AttributeName,i)=>({AttributeName,KeyType:i?'RANGE':'HASH'}))}));
    for(const Item of items)await db.send(new sdk.PutItemCommand({TableName,Item,ConditionExpression:'attribute_not_exists('+parts[0]+')'}));
  }
  const path=second.sub+'/'+pk+'/'+hash;
  const bytes=Buffer.from(privateObjects.get(path));
  const restored=new Map([[path,Buffer.from(bytes)]]);
  const request=invoke({...env,...names,OPERATIONS:'yes',GENERATION:'no',COMMUNITY_MODE:'starters'},restored);
  const workspace={op:'workspace'};
  const sync=(action,data={},user=second)=>request({op:'projectSync',action,key:pk,...data},user);
  const view=await request(workspace,second);
  const project=view.projects.find(p=>p.key===pk);
  assert.ok(project);
  assert.equal((await request({op:'join'},second)).optedIn,false);
  assert.equal((await request({op:'updates',enabled:false},second)).optedIn,false);
  assert.equal((await request({op:'join'},{sub:randomUUID(),email:'new@example.test'})).code,403);
  const differentIdentity={sub:randomUUID(),email:second.email.toUpperCase()};
  assert.equal((await request({op:'join'},differentIdentity)).code,403);
  assert.equal((await sync('get',{hash},differentIdentity)).code,403);
  const history=(await sync('history',{id:entry.id,before:0})).entries;
  assert.deepEqual(history.map(v=>v.version),[2,1]);
  assert.deepEqual(history[0].file.parts,[hash]);
  const download=()=>sync('get',{hash});
  restored.set(path,Buffer.from('wrong bytes'));
  assert.equal((await download()).code,409);
  restored.set(path,bytes);
  const exported=Buffer.from((await download()).bytes,'base64');
  assert.deepEqual(exported,file);
  assert.equal(createHash('sha256').update(exported).digest('hex'),hash);
  // Selected project and usage export. Never attach a raw directory row,
  // invite proof, global budget or another account's same-key project.
  const receipts=await rows(names.CATALOG,usage);
  const packet=JSON.parse(JSON.stringify({project,history,
    preferences:{updates:account.marketingOptIn.BOOL},
    charges:receipts.map(r=>Number(r.settledMicros.N)),
    blocks:{[hash]:exported.toString('base64')}}));
  assert.deepEqual(packet.charges,[100]);
  assert.equal(packet.preferences.updates,false);
  assert.equal(packet.project.key,pk);
  assert.deepEqual(Buffer.from(packet.blocks[hash],'base64'),file);
  for(const privateValue of [sub,peer.email?.S,seat.id.S,'STARTER#GLOBAL','claimedBy'].filter(Boolean))
    assert.ok(!JSON.stringify(packet).includes(privateValue));
  assert.equal((await sync('get',{hash},{})).code,404);
  const restrict=async status=>db.send(new sdk.UpdateItemCommand({TableName:names.MEMBERS,
    Key:{id:{S:second.sub}},ConditionExpression:'attribute_exists(id)',UpdateExpression:'SET #s=:s',
    ExpressionAttributeNames:{'#s':'status'},ExpressionAttributeValues:{':s':{S:status}}}));
  // A post-snapshot suspension takes precedence, even for an existing login.
  await restrict('suspended');
  assert.equal((await download()).code,403);
  assert.equal((await request({op:'join'},second)).code,403);
  await restrict('active');
  const controlBefore=await request(workspace);
  const del={op:'deleteProject',key:pk,rev:project.rev};
  // The control owns a distinct project with the SAME key. A foreign
  // revision must not authorize its deletion.
  assert.equal((await request(del)).code,409);
  // Simulate interruption of block deletion after the project fence commits.
  // The next workspace read must finish cleanup without reopening access.
  const remove=restored.delete.bind(restored);
  restored.delete=()=>{throw Error('simulated storage outage');};
  assert.equal((await request(del,second)).code,503);
  assert.equal((await download()).code,404);
  assert.equal(restored.size,1);
  restored.delete=remove;
  const removed=await request(workspace,second);
  assert.equal(removed.code,200);
  assert.ok(!removed.projects.some(p=>p.key===pk));
  assert.equal(restored.size,0);
  assert.equal((await download()).code,404);
  assert.ok((await request(workspace,second)).deleted.includes(pk));
  const remaining=await rows(names.CATALOG,owner);
  assert.ok(!remaining.some(x=>x.sk.S.startsWith('SYNC#'+pk+'#')));
  assert.ok(remaining.find(x=>x.sk.S==='DELETED#'+pk)?.cleaned.BOOL);
  // Rehearse closing the disposable member only inside the restored tables.
  // No Cognito, external provider or real account deletion is exercised here.
  await restrict('suspended');
  const erase=async(TableName,Key)=>db.send(new sdk.DeleteItemCommand({TableName,Key}));
  for(const row of remaining)await erase(names.CATALOG,{pk:row.pk,sk:row.sk});
  for(const row of receipts)await erase(names.CATALOG,{pk:row.pk,sk:row.sk});
  assert.deepEqual(await rows(names.CATALOG,usage),[]);
  assert.deepEqual(await rows(names.CATALOG,peerUsage),[usageRows[1]]);
  assert.deepEqual(await rows(names.CATALOG,'STARTER#GLOBAL'),[usageRows[2]]);
  for(const {id} of [seat,account])await erase(names.MEMBERS,{id});
  assert.deepEqual(await rows(names.CATALOG,owner),[]);
  for(const {id} of [seat,account]){
    assert.equal((await db.send(new sdk.GetItemCommand({TableName:names.MEMBERS,
      Key:{id},ConsistentRead:true}))).Item,undefined);
  }
  assert.equal((await request({op:'join'},second)).code,403);
  assert.equal((await request(workspace,second)).code,403);
  assert.deepEqual(await request(workspace),controlBefore);
  assert.deepEqual(await rows(names.CATALOG,control),other);
  assert.ok((await call(workspace,second)).projects.some(p=>p.key===pk));
  assert.equal(privateObjects.size,1);
  assert.deepEqual(await rows(env.CATALOG,owner),source);
  console.log('Recovery rehearsal passed: isolated directory, catalog, two revisions, corrupt block rejection, GLB export, suspension, interrupted deletion, closed member and control member.');
};
