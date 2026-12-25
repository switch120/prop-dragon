import {Component,input,computed} from '@angular/core';

@Component({selector:'gam-icon', template:'<svg aria-hidden="true"><use [attr.href]="link()"/></svg>'})
export class Icon {
  name=input.required<string>();
  link=computed(()=>(document.getElementById('pd-workshop')?'#':'/icons.svg#')+this.name());
}
