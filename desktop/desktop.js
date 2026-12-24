'use strict';
const message=document.querySelector('p');
const start=document.querySelector('button');
function stopped(text){
  message.textContent=text;
  start.hidden=false;
  start.focus();
}
// Reloading an intentionally stopped window must leave a way to resume.
window.startup.message(stopped);
if(performance.getEntriesByType('navigation')[0]?.type==='reload')stopped('Open your local studio.');
start.addEventListener('click',()=>{
  start.hidden=true;
  message.textContent='Opening your local studio…';
  void window.startup.start();
});
