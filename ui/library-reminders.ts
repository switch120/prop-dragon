import type {Feedback} from './feedback';

type Reminder={title:string;matched:boolean;updated:string};

// For the current pass's verified rows only. Keep private text out of the
// asset metadata used by Copper, exports, project sync and shared search.
export function libraryReminders(rows:readonly Pick<Feedback,'asset'|'use'|'updated'>[],query:string){
  const index=new Map<string,Reminder>();
  const q=query.trim().toLowerCase();
  const search=!!q&&!q.startsWith('res://');
  for(const row of rows){
    if(!row.asset.startsWith('file:'))continue;
    const title=row.use.trim(),matched=search&&title.toLowerCase().includes(q);
    const prev=index.get(row.asset);
    // Show a matching title while filtering. Otherwise prefer the most
    // recently edited named reminder, even if a newer note has no title.
    if(prev){
      if(!title||prev.matched&&!matched)continue;
      if(prev.title&&prev.matched===matched&&prev.updated>=row.updated)continue;
    }
    index.set(row.asset,{title,matched,updated:row.updated});
  }
  return index;
}
