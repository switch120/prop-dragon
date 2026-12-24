'use strict';
const byId = id=>document.getElementById(id);
const setText = (id,text)=>{byId(id).textContent=text;};
const api = window.dragon;
let working = false;

function status(text, error=false) {
  byId('activity').hidden = !text;
  byId('activity').classList.toggle('error',error);
  setText('activity',text);
}
api.progress(text=>status(text));
function element(tag,text,cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}
function comparison(tool,state) {
  const card = byId(tool);
  const name = tool.toLowerCase();
  const ready = state[name] && state.python && state.docker && state[name+'Image'];
  const badge = card.querySelector('.pill');
  badge.textContent = state[name]?'● Installed':'Missing native app';
  badge.classList.toggle('yes',state[name]);
  const report = state.reports[tool];
  const results = card.querySelector('.results');
  results.replaceChildren();
  if (report) {
    const values = report.results.map(r=>r.median);
    const best = Math.min(...values.slice(1));
    const ratio = values[0]/best;
    const base = report.results[0].median;
    results.append(element('b',ratio>=1 ? (ratio.toFixed(2)+'× native speedup') :
      ((best/base).toFixed(2)+'× Docker speedup')));
    for (const [index,row] of report.results.entries()) {
      const line = element('div','',index?'row':'row baseline');
      const bar = document.createElement('meter');
      bar.max = Math.max(...values);bar.value = row.median;
      line.append(element('span',row.backend),bar,element('span',row.median.toFixed(3)+' '+report.unit));
      results.append(line);
    }
    card.querySelector('.time').textContent = report.runs+' runs · '+new Date(report.measuredAt).toLocaleDateString();
  } else {
    results.textContent = !state[name] ? 'Install '+tool+' in Applications to compare.' :
      !ready ? 'Start the Desktop service to prepare the Docker worker.' :
      tool==='Blender' ? 'Measure import, two previews and validation. The first Metal run may take several minutes.' :
      'Measure frame time on the Mac GPU and Docker software renderer, without opening a game.';
    card.querySelector('.time').textContent = 'No runs yet';
  }
  const button = card.querySelector('button');
  button.disabled = !ready;
  button.textContent = report?'Run again':'Run comparison';
}

async function refresh() {
  const {value:s,error} = await api.status();
  if (error) {status(error,true);byId('refresh').disabled=false;return;}
  setText('status',s.desktop?'Desktop online':!s.docker?'Docker unavailable':!s.python?'Python unavailable':'Ready to start');
  document.querySelector('.kicker').classList.toggle('live',s.desktop);
  setText('summary',s.desktop?'Your projects are mounted read-only. Open the studio to browse assets and work with Copper.':
    !s.docker?'Start Docker Desktop on this Mac, then refresh.':
    !s.python?'Install Python 3.11 or newer, then refresh.':
    'Start a private studio on this Mac. First launch downloads tools and builds the Workshop.');
  setText('studio',s.desktop?'Open studio ↗':'Start studio');
  byId('studio').disabled = !(s.desktop || (s.docker && s.python));
  byId('add').hidden = !s.desktop;
  byId('add').disabled = !s.python;
  byId('stop').hidden = !s.desktop;
  byId('stop').disabled = !s.python;
  byId('legacy').hidden = !s.existing;
  byId('connect').disabled = false;
  byId('render').disabled = !(s.python && s.blender);
  byId('save').disabled = !Object.keys(s.reports).length;
  byId('refresh').disabled = false;
  comparison('Blender',s);
  comparison('Godot',s);
}

async function task(message,fn) {
  if (working) return;
  working = true;
  document.querySelectorAll('button').forEach(b=>b.disabled=true);
  status(message);
  try {
    const data = fn ? await fn() : {};
    if (data.error) status(data.error,true);
    else if (data.value?.triangles) status('Saved '+data.value.triangles.toLocaleString()+' triangles in '+data.value.seconds+' s. See the new folder in Finder.');
    else status('');
  } finally {
    await refresh();
    working = false;
  }
}
byId('refresh').onclick = ()=>task('Checking services…');
byId('studio').onclick = ()=>task('Opening the studio… First startup can take several minutes.',api.start);
byId('connect').onclick = ()=>task('Connecting to the existing studio…',()=>api.open('existing'));
byId('add').onclick = ()=>task('Preparing the project…',api.add);
byId('stop').onclick = ()=>task('Stopping the Desktop service…',api.stop);
byId('render').onclick = ()=>task('Preparing the Blender previews…',api.render);
byId('save').onclick = ()=>task('Exporting measurements…',api.save);
for (const tool of ['Blender','Godot']) byId(tool).querySelector('button').onclick =
  ()=>task('Starting '+tool+'…',()=>api.compare(tool));
task('');
