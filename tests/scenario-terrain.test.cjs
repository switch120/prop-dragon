const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const {outputFiles}=buildSync({stdin:{resolveDir:process.cwd(),contents:
  "export {scenarioTerrain} from './ui/scenario-world';export {gameKits} from './ui/game-kits'"},
  bundle:true,write:false,format:'cjs',platform:'node'});
const lib={};
new Function('module',outputFiles[0].text)(lib);
const {scenarioTerrain,gameKits}=lib.exports;

// Compare the RGB change across x=0 to the eight adjacent column pairs on
// either side. A lattice row rollover caused a 2.7–4.5x spike at this seam.
for(const game of ['harbor','post'])for(const pixel of [false,true]){
  test('continuous terrain at the center of '+game+(pixel?' (8-bit)':''),()=>{
    const recipe={...gameKits.find(k=>k.recipe.scenario===game).recipe,pixel};
    const {data,size}=scenarioTerrain(recipe);
    function contrast(x){
      let change=0;
      for(let y=0;y<size;y++){
        const offset=(y*size+x)*4;
        for(let i=offset;i<offset+3;i++)change+=Math.abs(data[i]-data[i-4]);
      }
      return change;
    }
    const middle=size/2;
    let adjacent=0;
    for(let i=1;i<=8;i++)adjacent+=contrast(middle-i)+contrast(middle+i);
    assert(contrast(middle)<1.5*adjacent/16,'unexpected vertical seam at x=0');
    assert.deepEqual(scenarioTerrain(recipe).data,data,'same recipe must reproduce its terrain');
  });
}
