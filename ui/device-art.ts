import {Component,computed,effect,ElementRef,HostListener,input,output,signal,untracked,viewChild} from '@angular/core';
import {ProjectFiles,type Cached} from './project-files';
import {Icon} from './icon';

type Picture=Cached&{file:File};

@Component({selector:'pd-device-art',imports:[Icon],templateUrl:'./device-art.html',styleUrl:'./device-art.css'})
export class DeviceArt {
  owner=input.required<string>();
  use=output<File>();
  download=output<File>();
  sheet=viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private snapshot=signal<{owner:string;items:Picture[]}>({owner:'',items:[]});
  items=computed(()=>this.snapshot().owner===this.owner()?this.snapshot().items:[]);
  private selection=signal('');
  selected=computed(()=>this.items().find(row=>row.entry.id===this.selection())??this.items()[0]);
  showing=signal(false);
  fullPreview=signal('');
  confirming=signal('');
  busy=signal(false);
  error=signal('');
  message=signal('');
  private generation=0;
  constructor(){
    effect(cleanup=>{
      const current=this.showing()?this.selected():undefined;
      const url=current?URL.createObjectURL(current.file):'';
      this.fullPreview.set(url);
      if(url)cleanup(()=>URL.revokeObjectURL(url));
    });
    effect(()=>{
      this.owner();
      untracked(()=>{
        this.reset();this.sheet().nativeElement.close();
        void this.refresh();
      });
    });
  }
  @HostListener('window:focus')
  onFocus(){if(!this.busy())void this.refresh();}
  async refresh(){
    const owner=this.owner(),version=++this.generation;
    this.error.set('');
    if(!owner)return;
    const store=new ProjectFiles(owner,ProjectFiles.artworkShelf,false);
    try{
      const rows=await store.cached();
      if(version!==this.generation||owner!==this.owner())return;
      const items=rows.filter((row):row is Picture=>row.entry.kind==='image'&&!!row.file);
      this.snapshot.set({owner,items});
    }catch{
      if(version===this.generation)this.error.set('Unable to read this browser’s artwork. Reopen the library to try again.');
    }finally{store.close();}
  }
  show(){
    this.reset();
    this.showing.set(true);this.sheet().nativeElement.showModal();
    void this.refresh();
  }
  reset(){
    this.confirming.set('');this.message.set('');this.selection.set('');
  }
  pick(row:Picture){
    this.confirming.set('');this.message.set('');this.selection.set(row.entry.id);
  }
  preview(row:Picture){
    if(!this.items().includes(row))return;
    this.sheet().nativeElement.close();
    this.use.emit(row.file);
  }
  async remove(row:Picture){
    if(this.busy()||this.confirming()!==row.token||!this.items().includes(row))return;
    const owner=this.owner();
    this.busy.set(true);
    try{
      await ProjectFiles.removeArtwork(owner,row.entry.id,row.token);
      if(this.owner()!==owner)return;
      this.snapshot.set({owner,items:this.items().filter(item=>item.token!==row.token)});
      this.message.set('Removed the device copy of '+row.file.name+'.');
      await this.refresh();
    }catch{
      if(this.owner()===owner)this.error.set('Could not remove this copy. Reopen the library and try again.');
    }finally{this.confirming.set('');this.busy.set(false);}
  }
}
