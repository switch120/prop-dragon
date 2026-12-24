import type { MetricsReport, Stage, Summary, Totals, UsageEvent, UsageTask } from './metrics-data';

export type TaskRow = Omit<UsageTask, keyof Totals>;

// Money arrives in USD at ledger precision. Do arithmetic in integer microdollars,
// including the difference between an old monthly balance and the new event log.
const micros = (usd: number) => Math.round(usd * 1e6);
const usd = (microdollars: number) => microdollars / 1e6;

function totals(): Totals {
  return {cost:0, held:0, localMs:0, cloudMs:0, input:0, cached:0, output:0,
    reasoning:0, calls:0, renders:0, bytes:0, failures:0, retries:0};
}

function summary(): Summary {
  return {...totals(), tasks:0, completed:0, failed:0, cancelled:0, running:0,
    candidates:0, approved:0, rejected:0, average:null};
}

function count(target: Summary, job: TaskRow) {
  target.tasks++;
  if (job.phase === 'done') target.completed++;
  else if (job.phase === 'failed') target.failed++;
  else if (job.phase === 'working') target.running++;
  else if (job.phase === 'cancelled') target.cancelled++;
  target.candidates += job.candidates;
  target.approved += job.approved;
  target.rejected += job.rejected;
}

function accumulate(target: Totals, event: UsageEvent, revision: boolean) {
  target.cost = usd(micros(target.cost) + micros(event.cost));
  target.held = usd(micros(target.held) + micros(event.held));
  target.input += event.input;
  target.output += event.output;
  target.cached += event.cached;
  target.reasoning += event.reasoning;
  target.bytes += event.bytes;
  if (revision) target.retries++;
  if (event.status === 'failed' || event.status === 'interrupted') target.failures++;
  if (event.location === 'cloud') {
    target.cloudMs += event.durationMs;
    if (event.status !== 'blocked') target.calls++;
  } else {
    target.localMs += event.durationMs;
    if (event.status !== 'blocked' && ['baseline','edit','render'].includes(event.stage)) target.renders++;
  }
}

function group<K,T>(map: Map<K,T>, key: K, create: () => T): T {
  const existing = map.get(key);
  if (existing) return existing;
  const entry = create();
  map.set(key, entry);
  return entry;
}

function rank<T extends Totals>(groups: Map<unknown,T>): T[] {
  return [...groups.values()].sort((a,b) =>
    b.cost - a.cost || b.held - a.held || b.calls - a.calls || b.renders - a.renders);
}

function forecast(daily: MetricsReport['daily'], cost: number, prior: number,
                  current: boolean, today: number): MetricsReport['forecast'] {
  const days = daily.length;
  const active = daily.filter(item => item.cost > 0);
  const sampleDays = active.length;
  if (!current || !sampleDays || daily.indexOf(active[sampleDays-1]) >= today) {
    return {days, sampleDays, dailyRate:null, monthEnd:null, confidence:'none'};
  }
  // Start the observation window at the first reconciled charge. Include idle
  // days and count the partial current day once. Only forecast future dates.
  const observed = today - daily.indexOf(active[0]);
  const rate = micros(cost) / observed;
  return {
    days, sampleDays,
    dailyRate:usd(Math.round(rate)),
    monthEnd:usd(micros(prior) + micros(cost) + Math.round(rate * (days - today))),
    confidence:sampleDays < 4 ? 'low' : sampleDays < 14 ? 'medium' : 'high',
  };
}

/**
 * The caller supplies the authorized installation's tasks active in this UTC
 * month, with their events in chronological order. A task can span months.
 * Unmounted projects and pre-ledger charges affect the shared budget only.
 */
export function report(rows: TaskRow[], month: string, scope: string|null, asOf: Date,
                       limit: number, spentAndHeld: number, offset: number, hiddenHolds=0): MetricsReport {
  const [year, number] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const iso = asOf.toISOString();
  const daily = Array.from({length:days}, (_,i) => ({
    date:month+'-'+String(i+1).padStart(2,'0'), ...totals(),
  }));
  const tasks: UsageTask[] = [];
  const projects = new Map<string,MetricsReport['projects'][number]>();
  const assets = new Map<string,MetricsReport['assets'][number]>();
  const providers=new Map<string,MetricsReport['providers'][number]>();
  const models = new Map<string,MetricsReport['models'][number]>();
  const stages = new Map<Stage,MetricsReport['stages'][number]>();
  const all = summary();
  const meteredCompletions = new Map<Summary,number>();
  let measured = 0, held = micros(hiddenHolds);

  for (const row of rows) {
    const events = row.events.filter(event => event.at.startsWith(month+'-'));
    for (const event of events) {
      measured += micros(event.cost);
      held += micros(event.held);
    }
    if (scope !== null && scope !== row.project) continue;
    if (!events.length && !row.at.startsWith(month+'-')) continue;
    const project = group(projects, row.project, () => ({
      ...summary(), id:row.project, name:row.projectName,
    }));
    const asset = group(assets, JSON.stringify([row.project,row.asset]), () => ({
      ...summary(), id:row.asset, name:row.assetName,
      project:row.project, projectName:row.projectName,
    }));
    const task = {...row, events, ...totals()};
    tasks.push(task);
    for (const target of [all,project,asset]) {
      count(target, row);
      if (events.length && row.phase === 'done') {
        meteredCompletions.set(target,(meteredCompletions.get(target) ?? 0) + 1);
      }
    }

    // A retry typically runs both Blender and a visual review. Count it once
    // per task and on the date it started, even when a review crosses midnight.
    const revisions = new Set<number>();
    const stageRevisions = new Set<string>();
    const modelRevisions = new Set<string>();
    for (const event of events) {
      const day = daily[Number(event.at.slice(8,10))-1];
      const retry = event.retry && event.status !== 'blocked';
      const first = retry && !revisions.has(event.pass);
      if (first) revisions.add(event.pass);
      for (const target of [all,project,asset,task,day]) accumulate(target,event,first);

      const stage = group(stages,event.stage,() => ({...totals(), stage:event.stage}));
      const key = event.stage + ':' + event.pass;
      accumulate(stage,event,retry && !stageRevisions.has(key));
      if (retry) stageRevisions.add(key);
      const provider=event.provider??(event.location==='cloud'?'openai':event.stage==='benchmark'?'godot':'blender');
      accumulate(group(providers,provider,()=>({...totals(),provider})),event,first);
      if (event.location === 'cloud' && event.status !== 'blocked') {
        const model = group(models,event.model,() => ({...totals(), model:event.model}));
        const id = event.model + ':' + event.pass;
        accumulate(model,event,retry && !modelRevisions.has(id));
        if (retry) modelRevisions.add(id);
      }
    }
  }

  // Include failed work in the numerator. Legacy tasks with no usage records
  // remain in the history and completion counts, but cannot dilute this average.
  for (const [target,completed] of meteredCompletions) {
    target.average = usd(Math.round(micros(target.cost)/completed));
  }
  const prior = Math.max(0, micros(spentAndHeld) - measured - held);
  const budget = {
    limit, spent:usd(prior + measured), held:usd(held), prior:usd(prior),
    remaining:usd(Math.max(0, micros(limit) - prior - measured - held)),
  };
  tasks.sort((a,b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
  return {
    month, scope, asOf:iso, budget, summary:all, daily,
    forecast:forecast(daily,all.cost,scope === null ? budget.prior : 0,
      month === iso.slice(0,7),asOf.getUTCDate()),
    providers:rank(providers),projects:rank(projects), assets:rank(assets), models:rank(models), stages:rank(stages),
    tasks:tasks.slice(offset,offset+25), offset,
  };
}
