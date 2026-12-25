import {gameAdvice,type GameInfo} from '../api/game-details';
import {Component,computed,input,model,output,signal} from '@angular/core';
import {priorities,type findings,type Asset,type Choice,type Priority} from './findings';

export function savedChoices(project:string):Record<string,Choice>{
  try{
    const choices=JSON.parse(localStorage.getItem('findings:'+project)||'{}');
    if(choices&&typeof choices==='object'&&!Array.isArray(choices))return choices;
  }catch{/* Invalid or unavailable device storage. */}
  return {};
}

@Component({selector:'gam-performance',templateUrl:'./performance.html',styleUrl:'./performance.css'})
export class PerformancePanel{
  game=input<GameInfo>();
  tips=computed(()=>this.game()?gameAdvice(this.game()!):[]);
  project=input.required<string>();assets=input.required<Asset[]>();
  inspect=output<Asset>();optimize=output<{asset:Asset;context:string}>();
  choices=model.required<Record<string,Choice>>();
  all=input.required<ReturnType<typeof findings>>();
  saveFailed=signal(false);
  query=signal('');priority=signal('');group=signal('');done=signal(false);
  show(priority:Priority|''){this.done.set(false);this.priority.set(priority);}
  priorities=priorities;
  open=computed(()=>this.all().filter(f=>!f.ack));
  totals=computed(()=>this.priorities.map(priority=>({priority,n:this.open().filter(f=>f.priority===priority).length})));
  groups=computed(()=>[...new Set(this.all().map(f=>f.title))].sort());
  visible=computed(()=>this.all().filter(f=>f.ack===this.done()&&(!this.priority()||this.priority()===f.priority)&&
    (!this.group()||this.group()===f.title)&&[f.a.path,f.a.name,f.title,...f.a.tags??[]].join(' ').toLowerCase().includes(this.query().toLowerCase().trim())));
  sections=computed(()=>this.priorities.flatMap(priority=>this.groups().map(title=>({priority,title,
    items:this.visible().filter(f=>f.priority===priority&&f.title===title)}))).filter(section=>section.items.length));
  update(key:string,value:Choice){
    this.choices.update(c=>({...c,[key]:{...c[key],...value}}));
    try{
      localStorage.setItem('findings:'+this.project(),JSON.stringify(this.choices()));
      this.saveFailed.set(false);
    }catch{this.saveFailed.set(true);}
  }
}
