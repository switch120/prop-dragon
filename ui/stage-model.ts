import * as T from 'three';
import {buildSculpture,type Sculpture} from './sculpture';
import {expansion,type Recipe} from './foundation';
import specs from './stage-models.json';

// Only locally reviewed lofts ship. Normalize the visible mesh, not its
// parent transform, so each placement can choose its own scale.
export function stageModel(r:Recipe){
  const key=expansion(r);
  if(!key||!Object.hasOwn(specs,key))throw Error('No stage model for this game.');
  const model=buildSculpture((specs as Record<string,Sculpture>)[key]);
  const bounds=new T.Box3().setFromObject(model);
  const center=bounds.getCenter(new T.Vector3());
  const scale=2/(bounds.max.y-bounds.min.y);
  model.scale.setScalar(scale);
  model.position.set(-center.x,-bounds.min.y,-center.z).multiplyScalar(scale);
  const group=new T.Group();group.name=key+'-prop';group.add(model);
  return group;
}
