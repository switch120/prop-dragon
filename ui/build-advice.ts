// The gallery can read the saved brief and review outcome locally. It cannot
// see the game camera or predict the quality of a future generation.
export function buildAdvice(brief:string,hasMesh:boolean,stalled:boolean,alreadyBuilt:boolean){
  const text=brief.toLowerCase().replace(/[-‐‑–_]+/g,' ');
  const simple=/\b(low poly|blockout|placeholder|background prop|distant|simplified|local only|offline|copper only|no (?:external services|uploads)|(?:no|without|avoid|skip|don['’]t use|do not use) meshy)\b/.test(text);
  const detail=/\b(close ?ups?|hero (prop|asset|character)|cinematic|photo ?real(?:ism|istic)?|high (?:fidelity|resolution|res|poly|detail)|highly detailed|intricate (?:carving|engraving|ornament|detail)s?|[48]k textures?)\b/.test(text);
  const specialist=!simple&&detail;
  if(stalled)return {
    title:'Keep the preferred version',
    next:'The last revision didn’t improve the match. Inspect the preferred mesh before paying for another pass.',
    alternative:specialist?'If important shapes are still missing up close, consider a separate Meshy build.':''
  };
  if(!hasMesh&&alreadyBuilt)return {
    title:'Reopen a saved mesh first',
    next:'Inspect your saved versions for free before paying for a new build.',
    alternative:''
  };
  if(hasMesh)return {
    title:'Try the mesh in your game',
    next:'Check the silhouette from the player’s camera. For a finish change, edit the existing mesh first.',
    alternative:specialist?'If key details are missing up close, consider a separate Meshy build from the approved art.':''
  };
  if(specialist)return {
    title:'Choose one build for this view',
    next:'Copper gives you an editable mesh. For fine detail visible up close, consider a separate Meshy build directly from this art.',
    alternative:'You can skip the Copper build. Meshy uses its own credits and download limits.'
  };
  return {
    title:'Start with an editable mesh',
    next:'Build once with Copper, then check the silhouette from the player’s camera before refining.',
    alternative:''
  };
}
