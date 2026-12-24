import {Component,computed,input} from '@angular/core';

// Keep assistant text inert and support paired emphasis without HTML.
@Component({selector:'gam-answer',template:'@for(piece of pieces();track $index){@if($odd){<strong>{{piece}}</strong>}@else{<span>{{piece}}</span>}}'})
export class Answer{
  text=input.required<string>();
  pieces=computed(()=>this.text().split(/\*\*([^*\n]+)\*\*/g));
}
