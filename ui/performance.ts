import {Component,computed,input,output,signal} from '@angular/core';
import {findings,type Asset,type Choice,type Priority} from './findings';

@Component({selector:'gam-performance',templateUrl:'./performance.html',styleUrl:'./performance.css'})
export class PerformancePanel{
  project=input.required<string>();assets=input.required<Asset[]>();
  inspect=output<Asset>();optimize=output<{asset:Asset;context:string}>();
  choices=signal<Record<string,Choice>>({});
  query=signal('');priority=signal('');group=signal('');done=signal(false);
  show(priority:'High'|'Medium'|'Low'|''){this.done.set(false);this.priority.set(priority);}
  priorities:Priority[]=['High','Medium','Low'];
  storeKey(){return 'findings:'+this.project();}
  ngOnInit(){try{this.choices.set(JSON.parse(localStorage.getItem(this.storeKey())||'{}'));}catch{}}
  all=computed(()=>findings(this.assets(),this.choices(),this.project()==='workshop'));
  open=computed(()=>this.all().filter(f=>!f.ack));
  totals=computed(()=>this.priorities.map(priority=>({priority,n:this.open().filter(f=>f.priority===priority).length})));
  groups=computed(()=>[...new Set(this.all().map(f=>f.title))].sort());
  visible=computed(()=>this.all().filter(f=>f.ack===this.done()&&(!this.priority()||this.priority()===f.priority)&&
    (!this.group()||this.group()===f.title)&&[f.a.path,f.a.name,f.title,...f.a.tags??[]].join(' ').toLowerCase().includes(this.query().toLowerCase().trim())));
  sections=computed(()=>this.priorities.flatMap(priority=>this.groups().map(title=>({priority,title,
    items:this.visible().filter(f=>f.priority===priority&&f.title===title)}))).filter(section=>section.items.length));
  update(key:string,value:Choice){
    this.choices.update(c=>({...c,[key]:{...c[key],...value}}));
    localStorage.setItem(this.storeKey(),JSON.stringify(this.choices()));
  }
}
