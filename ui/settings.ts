import {Component, DestroyRef, ElementRef, HostListener, inject, signal, ViewChild} from '@angular/core';
import {DatePipe,DecimalPipe} from '@angular/common';
import {Icon} from './icon';
import {Desktop, Preferences, type Page,type Report} from './desktop';

@Component({
  selector:'pd-settings', imports:[Icon,DatePipe,DecimalPipe],
  templateUrl:'./settings.html',styleUrl:'./settings.css'
})
export class Settings {
  @ViewChild('modal') modal!:ElementRef<HTMLDialogElement>;
  desktop=inject(Desktop);
  prefs=inject(Preferences);
  page=signal<Page>('General');
  showing=signal(false);
  maximum(report:Report){return Math.max(...report.results.flatMap(row=>row.samples));}
  constructor(){
    const off=this.desktop.api?.settings(tab=>this.open(tab));
    if(off)inject(DestroyRef).onDestroy(off);
  }
  @HostListener('window:keydown',['$event'])
  shortcut(event:KeyboardEvent) {
    if(!event.metaKey && !event.ctrlKey)return;
    if(event.key===',' || (event.shiftKey && event.key.toLowerCase()==='d')){
      event.preventDefault();
      this.open(event.key===','?'General':'Performance');
    }
  }
  backdrop(event:MouseEvent) {
    if(event.target===this.modal.nativeElement)this.modal.nativeElement.close();
  }
  open(tab:Page='General'){
    const dialog=this.modal.nativeElement;
    if(!dialog.open && document.querySelector('dialog[open]'))return;
    if(dialog.open && this.page()===tab)return;
    this.page.set(tab);
    this.showing.set(true);
    if(!dialog.open)dialog.showModal();
    void this.desktop.refresh();
  }
}
