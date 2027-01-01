import type {Cached} from './project-files';
import type {StudioItem} from './studio-library';

// Describe this particular copy. A private workspace can contain an import
// from elsewhere or a separate copy of something already published.
export function projectLocation(row:Cached,cloud:boolean){
  if(!cloud)return row.entry.file||row.deviceFile?'Private · On this device':'Private · Local catalog';
  if(row.conflict)return 'Conflict · Cloud version differs';
  if(row.paused)return 'Sync paused · Changes on this device';
  if(row.pending)return 'On this device · Sync pending';
  if(!row.version)return row.entry.file||row.deviceFile?'On this device':'Local catalog';
  if(!row.entry.file)return row.deviceFile?'File on this device · Catalog in Cloud':'Catalog only in Cloud';
  return 'Private Cloud · Synced';
}

export function studioLocation(item:Pick<StudioItem,'cloudAttachment'|'id'>){
  if(item.cloudAttachment)return 'Private · Part of model history';
  if(item.id.startsWith('project-'))return 'On this device · Project copy separate';
  return 'This device only';
}
