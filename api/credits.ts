import {dirname,join} from 'node:path';

type Source = {id:string;title:string;creator:string;license:string;evidence:string;url:string};
export type Credit = {
  manifest:string; description:string; expected:string;
  sources:Source[]; warning:string;
};

const text = (field: unknown) => typeof field === 'string' ?
  field.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0,320) : '';
const rows = (data:unknown):any[] => Array.isArray(data) ? data : [];
const entries = (data:unknown):any[] => data && typeof data==='object' ? Object.values(data) : [];
const digest = (field:unknown) => /^[a-f0-9]{64}$/.test(text(field)) ? text(field) : '';
const identifier = (v:unknown) => typeof v==='number' ? String(v) : text(v);

function source(row:any, id:string, fallback:string): Source {
  const url=text(row?.url);
  return {
    id, title:text(row?.title || row?.name), creator:text(row?.creator || row?.author),
    license:text(row?.license || row?.licence) || fallback,
    evidence:text(row?.evidence || row?.pack),
    url:/^https:\/\/freesound\.org\/people\/[\w.%+-]+\/sounds\/[0-9]+\/$/.test(url) &&
       url.endsWith('/'+id+'/') ? url : '',
  };
}

// Evidence records are claims for review, never permission to publish.
export function extractCredits(manifest:string, data:any):Map<string,Credit> {
  const records=new Map<string,Credit>();
  const fitting=manifest.startsWith('tools/sound_review/');
  const folder=fitting ? 'public/audio' : dirname(manifest);
  for(const row of entries(fitting ? data?.clips : data?.sounds ?? data?.tracks)) {
    const file=text(row?.file);
    if(!/^[^/\\]+\.(?:wav|ogg|mp3)$/i.test(file)) continue;
    const ids=[...new Set(rows(row.edits).filter(Array.isArray).map(edit=>identifier(edit[0])))];
    const overflow=(fitting?ids:rows(row.sources)).length>32;
    const sources=fitting
      ? ids.slice(0,32)
          .map(id=>source(data.sources?.[id],id,''))
      : rows(row.sources).slice(0,32).map(s=>source(s,identifier(s?.id),''));
    if(!sources.length && text(data.license)) sources.push(source(row,'',text(data.license)));
    const warning = overflow ? 'More than 32 sources. Review the full manifest for credits.'
      : sources.some(s=>/deleted|index[ _-]+only|removed|unavailable/i.test(s.evidence))
      ? 'Source unavailable or index-only. Verify original rights.'
      : !sources.length || sources.some(s=>!s.license) ? 'Missing source or license evidence.'
      : sources.some(s=>!/^CC0(?:-1\.0)?$/i.test(s.license)) ? 'Review license conditions and attribution.' : '';
    records.set(join(folder,file),{manifest,description:text(row.description||row.intent),
      expected:digest(row.sha256),sources,warning});
  }
  return records;
}
