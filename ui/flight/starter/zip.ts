import model from './sterling.gz';
import {gunzipSync,strToU8,zipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {project,scene} from './project';
import island from './island.gd';
import flight from './flight.gd';
import painter from './painter.gd';
import sounds from './sounds.gd';
import sterling from './sterling.gd';
import cornice from '../cornice.webp';
import ledge from '../ledge.webp';
import mere from '../mere.webp';
import relics from '../relics.webp';
import ruins from '../ruins.webp';
import jump from '../jump.wav';
import hit from '../hit.wav';
import puff from '../puff.wav';
import quill from '../quill.wav';
import rush from '../rush.wav';
import strike from '../strike.wav';
import wake from '../wake.wav';
import warn from '../warn.wav';
import bell from '../bell.wav';
import land from './land.wav';
import wind from './wind.wav';

const guide=`# Sterling’s First Flight

Unzip this folder, import project.godot in Godot 4.8 and press F5. The island
is built at runtime. Press Enter to begin. No plugins or accounts are needed.

Use A/D or the arrows to move. Hold F to light the first brazier. Press Space
to jump, press it again in the air to flap, then hold it to glide. Shift counters
an owl during its dive. Hit the keeper when its shield drops. After lighting
all three braziers, ride the updraft to the bell. P pauses and M toggles sound.

Try a change
- Open scripts/sterling.gd. Try increasing the wing beat from 17 to 28.
- Open scripts/flight.gd to move a feather in QUILLS, change the jump or edit LEDGES.
- scripts/island.gd handles input and the camera. scripts/painter.gd draws the island.
- To use Sterling in a different project, import art/sterling.glb. It includes
  a 16-bone skeleton and three clips (Perch, Bound and Soar). For live movement,
  attach scripts/sterling.gd to a SubViewport and call pose() as in scripts/island.gd.

Reuse
You may use, change and share the project files included here, including Sterling,
the scenery and the sounds, in your own games and Godot projects. This permission
applies only to these files. The Prop Dragon mascot and branding are reserved.
`;

// Explicit inventory. Never collect files by walking the showcase's art folder.
export const sterlingModel=()=>gunzipSync(model);
export function sterlingArchive(){
  const files:Record<string,Uint8Array>={
    'art/sterling.glb':sterlingModel(),'project.godot':strToU8(project),'island.tscn':strToU8(scene),'README.md':strToU8(guide)
  };
  for(const [name,text] of Object.entries({island,flight,painter,sounds,sterling}))
    files['scripts/'+name+'.gd']=strToU8(text);
  for(const [name,data] of Object.entries({cornice,ledge,mere,relics,ruins}))
    files['art/'+name+'.webp']=data;
  for(const [name,data] of Object.entries({jump,hit,puff,quill,rush,strike,wake,warn,bell,land,wind}))
    files['sound/'+name+'.wav']=data;
  return zipSync(files,{level:1});
}
