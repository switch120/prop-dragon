import {gunzipSync,unzipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {atlas,type Recipe} from './foundation';
import {bonusId,nightCue,ornament} from './atlas-parts';
import {detailArt} from './atlas-details';
import prism from './games/atlas/prism.gz';
import burrow from './games/atlas/burrow.gz';
import batter from './games/atlas/batter.gz';
import corsair from './games/atlas/corsair.gz';
import kindle from './games/atlas/kindle.gz';
import cinder from './games/atlas/cinder.gz';
import trench from './games/atlas/trench.gz';

const packs={prism,burrow,batter,corsair,kindle,trench,cinder};
// Only local, versioned illustrations are decoded. Return fresh arrays for export.
export function artFiles(r:Recipe){
  const name=atlas(r);
  if(!name)throw Error('No illustrated starter');
  const files=unzipSync(gunzipSync(packs[name]));
  if(r.v===3){
    const id=bonusId(name);
    files['assets/bonus.svg']=ornament(id);
    files['assets/detail.svg']=detailArt(name);
    files['sounds/'+id+'.wav']=nightCue(id);
  }
  return files;
}
