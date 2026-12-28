'use strict';
const still=matchMedia('(prefers-reduced-motion: reduce)'),image=document.querySelector('img');
let paused=false,rest,settle;
function wake(curious=false){
  clearTimeout(rest);clearTimeout(settle);
  if(paused||still.matches||document.hidden){image.src='still.webp';return;}
  image.src=curious?'curious.webp':'idle.webp';
  if(curious)settle=setTimeout(()=>wake(),2000);
  else rest=setTimeout(()=>{image.src='rest.webp';},60000);
}
document.querySelector('#ask').onclick=()=>{document.body.classList.remove('ready');window.perch.ask();};
document.querySelector('#dock').onclick=()=>window.perch.dock();
document.body.onmouseenter=()=>wake(true);
document.addEventListener('visibilitychange',()=>wake());
still.onchange=()=>wake();
window.perch.onStill(value=>{paused=value;wake();});
window.perch.onReady(()=>{document.body.classList.add('ready');wake(true);});
