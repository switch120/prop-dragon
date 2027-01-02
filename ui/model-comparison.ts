import {afterNextRender,Component,computed,ElementRef,inject,Injector,input,output,linkedSignal,viewChild} from '@angular/core';
import {maxPacket} from '../api/motion-data';
import type {Asset} from './findings';
import {ComparisonHistory} from './comparison-history';
import {Icon} from './icon';
import {OptimizationQueue} from './optimization-queue';

// A comparison is available on the model even when it has no Checks findings.
// Both entry points use the same scoped history and leave the original alone.
@Component({
  selector:'pd-model-comparison',
  imports:[ComparisonHistory,Icon,OptimizationQueue],
  template:`
    @if(eligible()){
      <button type="button" class="toggle" aria-haspopup="dialog" (click)="open()">
        <gam-icon name="layers"/>Compare with another GLB
      </button>
      <button type="button" class="toggle batch" (click)="batchReview.emit()">Open prepared batch</button>
      <pd-comparison-history [scope]="scope()" [asset]="asset()" [resolve]="resolve()"/>
      @if(active()){
        <dialog #pairDialog class="pair-dialog" aria-label="Compare with another GLB"
          (cancel)="queue.guardExit($event)" (close)="active.set(false)">
          <pd-optimization-queue #queue [scope]="scope()" [native]="native()" [base]="''"
            [direct]="asset()" [resolve]="resolve()" [project]="project()" (dismiss)="pairDialog.close()"/>
        </dialog>
      }
    }
  `,
  styles:`
    :host{display:block;min-width:0}
    :host:empty{display:none}
    .toggle{vertical-align:middle;max-width:100%;white-space:normal;font-weight:600;font-size:13px;color:var(--copper);background:var(--raised);padding:8px 11px;border-radius:7px;border:1px solid #393e46}
    .batch{margin:4px 0 0 4px;color:var(--muted)}
    .toggle:hover{border-color:var(--copper)}
    .pair-dialog{width:min(1120px,96vw);max-height:94dvh;padding:0 16px;border:1px solid var(--line);border-radius:14px;color:var(--ink);background:var(--surface)}
    .pair-dialog:has(.comparing){height:92dvh}
    .pair-dialog::backdrop{background:#06090dd9}
  `
})
export class ModelComparison {
  batchReview=output<void>();
  scope=input.required<string>();
  project=input.required<string>();
  asset=input.required<Asset>();
  resolve=input.required<(id:string,version:string)=>string>();
  native=input(false);
  eligible=computed(()=>{
    const a=this.asset();
    return a.kind==='model'&&/\.glb$/i.test(a.path)&&a.bytes>=20&&a.bytes<=maxPacket;
  });
  private identity=computed(()=>{
    const a=this.asset();
    return JSON.stringify([this.scope(),this.project(),a.id,a.version??a.mtime]);
  });
  active=linkedSignal(()=>{this.identity();return false;});
  private dialog=viewChild<ElementRef<HTMLDialogElement>>('pairDialog');
  private injector=inject(Injector);
  open(){
    this.active.set(true);
    afterNextRender(()=>this.dialog()?.nativeElement.showModal(),{injector:this.injector});
  }
}
