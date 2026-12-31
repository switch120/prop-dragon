import {Component, computed, inject, signal} from '@angular/core';
import {DatePipe} from '@angular/common';
import {Desktop, plans, type Member, type MemberChange} from './desktop';
import {Icon} from './icon';

@Component({
  selector:'pd-members',imports:[DatePipe,Icon],templateUrl:'./members.html',styleUrl:'./members.css'
})
export class MemberDirectory {
  readonly desktop=inject(Desktop);
  readonly plans=plans;
  private readonly entries=signal<Member[]>([]);
  private readonly cursors=signal<(string|undefined)[]>([undefined]);
  readonly page=computed(()=>this.cursors().length);
  readonly next=signal<string|null>(null);
  readonly search=signal('');
  readonly visible=computed(()=>{
    const term=this.search().trim().toLowerCase();
    return this.entries().filter(member=>member.email.toLowerCase().includes(term));
  });
  readonly pending=signal<MemberChange|null>(null);
  readonly busy=signal(false);
  readonly notice=signal('');
  readonly error=signal('');

  constructor(){void this.load();}

  // The directory is scoped to one open settings tab. Never cache member records on disk.
  async load(direction:'previous'|'next'|'refresh'='refresh'){
    const api=this.desktop.api;
    if(!api||!this.desktop.admin()||this.busy()||this.pending())return;
    const cursors=this.cursors().slice();
    if(direction==='next'&&this.next())cursors.push(this.next()!);
    if(direction==='previous'&&cursors.length>1)cursors.pop();
    this.busy.set(true);
    this.notice.set('Loading members…');
    this.error.set('');
    const fallback='Could not load members. Refresh to try again.';
    try{
      const {value,error}=await api.members(cursors.at(-1));
      if(!value){
        this.error.set(error||fallback);
        return;
      }
      this.cursors.set(cursors);
      this.next.set(value.cursor);
      this.entries.set(value.members);
      this.search.set('');
    }catch{this.error.set(fallback);}
    finally{
      // Clear stale data on loss of access or a connection failure.
      if(this.error()){
        this.entries.set([]);
        this.next.set(null);
        this.cursors.set([undefined]);
      }
      this.notice.set('');
      this.busy.set(false);
    }
  }
  protectedAccount(member:Member){
    return this.desktop.accountLocked()||member.role!=='member'||member.id===this.desktop.member()?.id;
  }
  propose(member:Member,plan?:Member['plan']){
    if(this.busy()||this.pending()||this.protectedAccount(member)||plan===member.plan)return;
    this.error.set('');
    this.notice.set('');
    this.pending.set(plan?{id:member.id,plan}:{id:member.id,status:member.status==='active'?'suspended':'active'});
  }
  async confirm(member:Member){
    const api=this.desktop.api,change=this.pending();
    if(!api||!this.desktop.admin()||this.busy()||this.protectedAccount(member)||change?.id!==member.id)return;
    this.busy.set(true);
    this.error.set('');
    const fallback='Could not confirm this change. Refresh the directory to check.';
    try{
      const {value,error}=await api.manage(change);
      if(!value||value.id!==member.id){
        this.error.set(error||fallback);
        return;
      }
      this.entries.update(rows=>rows.map(row=>row.id===member.id?value:row));
      this.notice.set('Updated '+value.email+'.');
    }catch{this.error.set(fallback);}
    finally{
      this.pending.set(null);
      this.busy.set(false);
    }
  }
}
