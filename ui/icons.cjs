const fs = require('node:fs');
const icons = ['plus','sparkles','scan-search','folder-plus','monitor','settings','user-round','chevron-up','sliders-horizontal','gauge',
  'bell','search','boxes','folder','box','audio-lines','clapperboard','file-code','chevrons-up-down',
  'circle-check','refresh-cw','triangle-alert','x','lock-keyhole','database','activity','check',
  'chevron-down','pencil-off','layers','hard-drive','expand','shrink','rotate-ccw','axis-3d','move-3d',
  'play','pause','volume-2','eye','waypoints','grid-3x3','mouse','orbit','circle-dot','image',
  'panel-right','network','panels-top-left','list-filter','copy','cpu','clock','sun','moon','book-open',
  'chart-column','chevron-left','chevron-right','download'];
const symbols=icons.map(id => {
  const svg=fs.readFileSync('node_modules/lucide-static/icons/'+id+'.svg','utf8');
  return '<symbol id="'+id+'" viewBox="0 0 24 24">'+svg.substring(svg.indexOf('>',svg.indexOf('<svg'))+1,svg.lastIndexOf('</svg>'))+'</symbol>';
});
fs.writeFileSync('ui/public/icons.svg','<svg xmlns="http://www.w3.org/2000/svg">'+symbols.join('')+'</svg>');
for (const lib of ['lucide-static','@fontsource-variable/dm-sans','@fontsource-variable/jetbrains-mono']) {
  const dir='node_modules/'+lib;
  fs.copyFileSync(dir+'/'+fs.readdirSync(dir).find(name=>name.startsWith('LICENSE')), 'ui/public/'+lib.split('/').pop()+'-license.txt');
}
