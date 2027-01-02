// Use real IndexedDB and independent library instances on one isolated origin.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const script=require('esbuild').buildSync({
  stdin:{contents:"import '@angular/compiler'; export {StudioLibrary} from './ui/studio-library';export {ProjectFiles} from './ui/project-files';export {ProjectTree} from './ui/project-tree';",resolveDir:process.cwd()},
  tsconfig:'ui/tsconfig.json',bundle:true,write:false,format:'iife',globalName:'Fixture'
}).outputFiles[0].text;
async function run(){
  const browser=await chromium.launch({executablePath:process.env.PW_CHROMIUM||undefined});
  try{
    const page=await browser.newPage();
    await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    await page.goto('https://studio.test/');
    await page.addScriptTag({content:script});
    const result=await page.evaluate(async()=>{
      const open=async()=>{
        const library=new Fixture.StudioLibrary();
        await library.open('member','creations');
        return library;
      };
      const lib=await open(),id='lamp',turn={question:'Change color?',reply:'Copper'};
      const ref={key:'key',revision:{version:1,parts:[]}};
      await lib.hydrate(id,ref);
      const stale=await open(),sync=await lib.prepare(id,ref);
      await Promise.all([lib.append(id,turn),sync.commit({...ref.revision,version:2})]);
      const dirty=lib.dirty(id);
      const file=new File(['BLENDER'+' '.repeat(40)],'lamp.blend');
      await Promise.all([lib.append(id,turn),lib.attach(id,[file])]);
      const attached=lib.session(id).extras.blend?.name;
      await Promise.all([lib.append(id,turn),lib.clearEdit(id)]);
      let message='';
      try{await stale.append(id,turn);}catch(e){message=e.message;}
      const disk=(await open()).session(id);
      return {dirty,attached,message,memory:lib.session(id).extras.turns.length,
        saved:disk.extras.turns.length,removed:!disk.extras.blend,version:disk.base};
    });
    assert.match(result.message,/another window/);
    assert.deepEqual({...result,message:''},{dirty:true,attached:'lamp.blend',message:'',memory:3,saved:3,removed:true,version:2});
    const recordings=await page.evaluate(async()=>{
      const library=new Fixture.StudioLibrary(),modelId='private-lamp';
      const ref={key:'private-key',revision:{version:1,parts:[]}};
      await library.open('member','media');
      await library.hydrate(modelId,ref);
      const audio=await library.save({kind:'sound',title:'Voice',notes:'',blob:new Blob(['private audio'])});
      await library.save({kind:'sound',title:'Voice',modelId,notes:'trigger',meta:{soundId:audio.id}});
      await library.save({kind:'animation',title:'Take',modelId,notes:'local',blob:new Blob(['private video'])});
      const after=new Fixture.StudioLibrary();
      await after.open('member','media');
      const linked=after.linked(modelId).length,dirty=after.dirty(modelId);
      await after.hydrate(modelId,{...ref,revision:{version:2,parts:[]}},true);
      const count=after.items().length;
      const file=new File([JSON.stringify({format:'perform/1',duration:1,tracks:[],direction:[{phase:'Before',text:'approved'}]})],'Explicit.json');
      await after.attach(modelId,[file]);
      return {linked,dirty,count,attached:after.linked(modelId).map(i=>i.notes)};
    });
    assert.deepEqual(recordings,{linked:0,dirty:false,count:3,attached:['approved']});
    console.log('Model history excludes local takes after restart, preserves them on refresh and includes explicit attachments.');
    const soundEdit=await page.evaluate(async()=>{
      const lib=new Fixture.StudioLibrary(),id='bell';
      const ref={key:'sound-key',revision:{version:1,parts:[]}};
      await lib.open('member','sound-notes');
      await lib.hydrate(id,ref);
      await lib.attach(id,[new File(['RIFF0000WAVE'+'0'.repeat(32)],'bell.wav')]);
      const before=lib.linked(id),link=before.find(item=>item.modelId===id);
      const edited=await lib.save({...link,notes:'local cue'});
      const second=await lib.save({...edited,notes:'revised local cue'});
      const reopened=new Fixture.StudioLibrary();
      await reopened.open('member','sound-notes');
      const synced=reopened.linked(id);
      const preserved=before.length===2&&synced.length===2&&
        before.every(i=>synced.some(j=>j.id===i.id&&j.updated===i.updated&&j.notes===i.notes));
      await reopened.hydrate(id,{...ref,revision:{version:2,parts:[]}},true);
      const local=reopened.items().find(i=>i.id===edited.id);
      return {preserved,separate:edited.id!==link.id,stable:second.id===edited.id,
        notes:local?.notes,playable:reopened.items().some(i=>i.id===local?.meta.soundId&&!!i.blob),
        linked:reopened.linked(id).length};
    });
    assert.deepEqual(soundEdit,{preserved:true,separate:true,stable:true,notes:'revised local cue',playable:true,linked:0});
    console.log('Sound note edits preserve the synced pair and keep the private cue playable after refresh.');
    const isolation=await page.evaluate(async()=>{
      const {ProjectFiles,ProjectTree}=Fixture;
      const key='pd-'+crypto.randomUUID(),owner='one',remote=crypto.randomUUID();
      const tree=new ProjectTree(owner);
      tree.create('Same name',remote,key);tree.discover([{id:remote,name:'Same name'},{id:crypto.randomUUID(),name:'Same name'}],false);
      const grouped=tree.list([],false);
      tree.remove([key]);tree.discover([{id:remote,name:'Same name'}],false);
      const preserved=tree.list([],false).find(g=>g.remote===remote);
      const copy=new Uint8Array(48);copy.set([103,108,84,70,2,0,0,0,48,0,0,0]);
      const file=new File([copy],'Local.glb');
      const local=new ProjectFiles(owner,key,false);
      await local.open();
      const row=await local.import(file);
      local.close();
      const calls=[],entries=[];
      const api=async r=>{
        calls.push(r.action);
        if(r.action==='commit'){
          entries.push(...r.changes.map(c=>({...c.entry,version:c.base+1,nonce:c.nonce})));
          return {entries:entries.slice(-1)};
        }
        return {entries:entries.slice(-1),revision:'one'};
      };
      const other=new ProjectFiles('two',key,false);
      await other.open();
      const cloud=new ProjectFiles(owner,key,true,api);
      await cloud.open();
      await cloud.save({...row.entry,tags:['Updated']},undefined,undefined,row.token);
      await cloud.flush();
      const current=cloud.rows().get(row.entry.id);
      const privateBefore=!calls.includes('put')&&!entries[0].file&&current.deviceFile?.name===file.name;
      await cloud.save(current.entry,current.deviceFile,undefined,current.token);
      await cloud.flush();
      const snapshot=cloud.downloads();
      if(snapshot.rows.length!==1||snapshot.bytes!==file.size)throw Error('Unexpected download preview');
      const cleared=await cloud.clearDownloads();
      if(cloud.downloads().bytes!==0||cloud.downloads().rows.length)throw Error('Cache still populated');
      try{await cloud.clearCachedFiles(snapshot);throw Error('Accepted a stale preview');}
      catch(e){if(!e.message.includes('Downloads changed'))throw e;}
      cloud.close();
      return {privateBefore,cleared,uploads:calls.filter(x=>x==='put').length,other:other.rows().size,
        separate:grouped.length===2&&grouped[0].id===key&&preserved.id!==key};
    });
    assert.deepEqual(isolation,{privateBefore:true,cleared:1,uploads:1,other:0,separate:true});
    console.log('Local files stay private on promotion, explicit upload, cache clearance, account and folder isolation passed.');
    console.log('Concurrent saves, attachments, cloud acknowledgement and stale window checks passed.');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
