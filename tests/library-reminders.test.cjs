'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {libraryReminders}=require('../ui/library-reminders.ts');

const east='file:districts/east/lamp.glb', west='file:districts/west/lamp.glb';
const rows=[
  {asset:east,use:'  Pier light ',note:'Private text',updated:'2026-12-01'},
  {asset:west,use:'Breakwater',updated:'2026-12-05'},
  {asset:east,use:'Main lantern',updated:'2026-12-03'},
  {asset:east,use:'',updated:'2026-12-07'},
  {asset:'project:lamp',use:'Other copy',updated:'2026-12-08'}
];
test('library search shows the matching private title only on the exact local file',()=>{
  for(const order of [rows,[...rows].reverse()]){
    const index=libraryReminders(order,'  pIeR ');
    assert.equal(index.size,2);
    assert.equal(index.get(east).title,'Pier light');
    assert.equal(index.get(east).matched,true);
    assert.equal(index.get(west).matched,false);
    assert.equal(index.get(west).title,'Breakwater');
    assert.equal(libraryReminders(order,'').get(east).title,'Main lantern');
  }
});
test('a title cannot spoof a resource path, and the note body stays out of search',()=>{
  assert.equal(libraryReminders(rows,'Private text').get(east).matched,false);
  assert.equal(libraryReminders([{...rows[0],use:'res://wrong/lamp.glb'}],'res://wrong').get(east).matched,false);
  assert.equal(libraryReminders([rows[3]],'').get(east).title,'');
  assert.equal(libraryReminders([],'pier').size,0);
});
