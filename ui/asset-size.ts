// Use decimal units for file sizes in both the model list and A/B review.
// Storage limits and validation thresholds specified in MiB stay binary.
export function assetSize(bytes:number){
  if(bytes>=1_000_000)return (bytes/1_000_000).toFixed(2)+' MB';
  if(bytes>=1_000)return (bytes/1_000).toFixed(2)+' KB';
  return bytes+(bytes===1?' byte':' bytes');
}
