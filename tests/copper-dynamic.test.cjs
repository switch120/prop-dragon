'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {dynamicPlayback}=require('../dist/api/copper-dynamic');
const {codeLines}=require('../dist/api/copper-evidence');
const review=s=>dynamicPlayback(codeLines(s));

test('animation registration binds the loop key to one table and distinguishes manual traversal',()=>{
  const source=`const PACKS := {
    &"move": preload("res://animation/moves.glb"),
    "hit": preload("res://animation/combat.res"),
    "decoy": preload("res://../secret.glb"),
}
func begin():
    for key: StringName in PACKS:
        player.add_animation_library(key, PACKS[key])
    player.callback_mode_process = AnimationMixer.ANIMATION_CALLBACK_MODE_PROCESS_MANUAL
    player.seek(offset)
    player.advance(delta)`;
  const result=review(source);
  assert.deepEqual(result.libraries,[{namespace:'move',path:'animation/moves.glb',line:2},{namespace:'hit',path:'animation/combat.res',line:3}]);
  assert.deepEqual([result.manualProcess,result.seek,result.advance],[9,10,11]);
  assert.equal(review(source.replace('player.seek','audio.seek')).seek,undefined);
  assert.equal(review(source.replace('PACKS[key]','PACKS[other]')).libraries.length,0);
});

test('animation list substring tests are distinct from exact guarded fallback order',()=>{
  const source=`func choose():
    var list: PackedStringArray = anim.get_animation_list()
    for name in list:
        var low := str(name).to_lower()
        if low.contains("hover") or low.contains("lift"):
            return name
    for key in ["Rest", "Idle"]:
        if anim.has_animation(key):
            return key`;
  assert.deepEqual(review(source).rules,[{line:5,containsLower:['hover','lift']},{line:7,guardedOrder:['Rest','Idle']}]);
  assert.equal(review(source.replace('name in list','name in unrelated').replace('has_animation(key)','has_animation(other)')),undefined);
});

test('ignore comments, unrelated constants and strings outside animation API bindings',()=>{
  assert.equal(review(`const PRIVATE := {
    &"secret": preload("res://animation/secret.res"),
}
# for name in ["internal"]:
var demo = 'for name in ["internal"]:'
func run():
    for key in ["private"]:
        pass
    if anim.has_animation(key):
        pass`),undefined);
});
