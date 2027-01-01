const fs = require('node:fs');
const icons = ['house','gamepad-2','arrow-up-right','sparkles','arrow-right','package-open','lightbulb','history','newspaper','flag','heart','bookmark','cloud','coins','plus','scan-search','folder-plus','monitor','settings','user-round','chevron-up','sliders-horizontal','gauge',
  'bell','search','mountain','boxes','folder','box','audio-lines','clapperboard','file-code','chevrons-up-down',
  'circle-check','refresh-cw','triangle-alert','x','lock-keyhole','database','activity','check',
  'chevron-down','pencil-off','layers','hard-drive','expand','shrink','rotate-ccw','axis-3d','move-3d',
  'play','pause','square','volume-2','eye','waypoints','grid-3x3','mouse','orbit','circle-dot','image',
  'panel-right','network','panels-top-left','list-filter','copy','cpu','clock','sun','moon','book-open',
  'users-round','rows-2','pen-line','chart-column','chevron-left','chevron-right','download'];
const symbols=icons.map(id => {
  const svg=fs.readFileSync('node_modules/lucide-static/icons/'+id+'.svg','utf8');
  return '<symbol id="'+id+'" viewBox="0 0 24 24">'+svg.substring(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.lastIndexOf('</svg>'))+'</symbol>';
});
// A speech bubble with the two horns of Copper's dragon avatar.
symbols.push('<symbol id="copper-chat" viewBox="0 0 24 24">'+
  '<path d="M4 8 3 2l6 3h6l6-3-1 6a8 8 0 0 1 1.5 4.5C21.5 17 17 20 12 20c-1.3 0-2.5-.2-3.6-.5L3 22l1.1-5.3A7 7 0 0 1 2.5 12.5 8 8 0 0 1 4 8Z"/>'+
  '<path d="M8 12.5h.01m3.99 0h.01m3.99 0h.01" stroke-width="2.4"/></symbol>');
fs.writeFileSync('ui/public/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+symbols.join('')+'</svg>');
for (const lib of ['lucide-static','@fontsource-variable/dm-sans','@fontsource-variable/jetbrains-mono']) {
  const dir='node_modules/'+lib;
  fs.copyFileSync(dir+'/'+fs.readdirSync(dir).find(name=>name.startsWith('LICENSE')), 'ui/public/'+lib.split('/').pop()+'-license.txt');
}
