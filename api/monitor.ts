import {randomUUID} from 'node:crypto';
import {watch, type FSWatcher} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import type {ProjectQueue} from './queue';
import type {Asset} from './scan';

// A filesystem event is only a hint to rescan a registered root. Never
// resolve or open the event path. Ignore the editor's noisy import cache.
function watchTree(root:string, changed:()=>void) {
  // On Linux, recursive fs.watch opens a descriptor for each directory.
  // Keep a bounded polling fallback on systems without native tree watches.
  if (process.platform !== 'darwin' && process.platform !== 'win32') return;
  return watch(root,{recursive:true,persistent:false},(type,name)=>{
    if (name && /(^|[\\/])\.[^./\\]/.test(name)) return;
    if (type === 'rename' || !name || /\.(?:glb|wav|ogg|mp3|gd|tscn|tres|godot|json|png|jpg|webp|svg|cs|gdshader)$/i.test(name)) changed();
  });
}

export class MountMonitor {
  private readonly watchers = new Map<string,FSWatcher>();
  private readonly timers = new Map<string,ReturnType<typeof setTimeout>>();
  private slot = 0;
  private stopped = false;

  constructor(private readonly queue:Pick<ProjectQueue,'changed'|'enqueue'|'poll'>,
    private readonly ids:readonly string[], private readonly subscribe=watchTree) {}

  // Called after a successful scan has verified the root and project file.
  ready(id:string,root:string) {
    if (this.stopped || this.watchers.has(id)) return;
    try {
      const watcher=this.subscribe(root,()=>{
        if (this.stopped || this.timers.has(id)) return;
        // Coalesce editor bursts without starving continuous changes.
        this.timers.set(id,setTimeout(()=>{
          this.timers.delete(id);
          if (!this.stopped) this.queue.changed(id);
        },750));
      });
      if (!watcher) return;
      this.watchers.set(id,watcher);
      watcher.on('error',()=>{if (this.watchers.get(id)===watcher) this.detach(id);});
      watcher.once('close',()=>{if (this.watchers.get(id)===watcher) this.watchers.delete(id);});
    } catch { /* Unsupported or disconnected volume. Keep polling. */ }
  }

  // Every six seconds, prioritize active and pinned projects, then one
  // fifth of the full list. This also retries disconnected mounts.
  poll() {
    if (this.stopped) return;
    this.queue.poll();
    for(let i=this.slot;i<this.ids.length;i+=5) this.queue.enqueue(this.ids[i]);
    this.slot=(this.slot+1)%5;
  }

  detach(id:string) {
    const watcher=this.watchers.get(id);
    this.watchers.delete(id);
    watcher?.close();
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }
  stop() {
    this.stopped=true;
    for(const id of this.ids) this.detach(id);
  }
}

export function activity(project:string,name:string,message:string,asset='') {
  const id=randomUUID();
  return {id,key:'catalog/'+id,monitor:true,project,asset,at:new Date().toISOString(),name,message,
    review:false,thread:false,working:false,approval:false};
}

// One durable, compact activity per project. Never include source paths,
// code or provider data. First registration is a baseline, not a change.
export function catalogChange(project:string,previous:Asset[],current:Asset[]) {
  const before=new Map(previous.map(a=>[a.id,a]));
  let added=0,updated=0,first:Asset|undefined;
  for(const a of current) {
    const old=before.get(a.id);
    before.delete(a.id);
    if (!old) added++;
    else if (!isDeepStrictEqual(old,a)) updated++;
    else continue;
    first??=a;
  }
  const removed=before.size;
  const summary=[added&&added+' added',updated&&updated+' updated',removed&&removed+' removed']
    .filter(Boolean).join(' · ');
  if (!summary) return activity(project,'Project updated','Settings changed');
  const single=added+updated+removed===1;
  const title=single?(first??before.values().next().value)?.name:'';
  return activity(project,title||'Catalog updated',summary,first?.id);
}
