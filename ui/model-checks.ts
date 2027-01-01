import {Component,computed,input,linkedSignal,output} from '@angular/core';
import {canReview} from './optimization-advice';
import {guidance} from './check-guide';
import type {Finding} from './findings';
import {Icon} from './icon';

@Component({selector:'pd-model-checks',imports:[Icon],host:{'[class.split]':'split()'},templateUrl:'./model-checks.html',styleUrl:'./model-checks.css'})
export class ModelChecks {
  canReview=canReview;
  reviewModel=output<Finding>();
  items=input.required<Finding[]>();
  origin=input.required<string>();
  split=input.required<boolean>();
  canInspectTextures=input.required<boolean>();
  inspectTextures=output<void>();
  guide=output<Finding>();
  advice=guidance;

  // Local issue switches must not move the return point in the Checks list.
  private initial=computed(()=>this.items().find(f=>f.key===this.origin())?.key);
  choice=linkedSignal(()=>this.initial());
  active=computed(()=>this.items().find(f=>f.key===this.choice())??this.items()[0]);
  private modelId=computed(()=>this.active()?.a.id);
  expanded=linkedSignal(()=>!!this.modelId()&&!!this.initial()&&!this.split());
}
