import type {Pool,PoolClient} from 'pg';
import type {Stage} from './metrics-data';

// Non-billable cloud equivalents for BYO providers and local renders.
// This ledger has no payment authority, including when a personal API costs money.
export const units: Record<Stage,number> = {
  discuss:2, labels:1, plan:4, review:3, baseline:1, edit:5, render:5, benchmark:0
};
const stages = ['discuss','labels','plan','review','baseline','edit','render'] as const;

export async function initPilot(db:Pool) {
  await db.query(`CREATE TABLE IF NOT EXISTS pilot_profile (
      singleton boolean PRIMARY KEY CHECK (singleton), device uuid NOT NULL DEFAULT gen_random_uuid());
    INSERT INTO pilot_profile(singleton) VALUES (true) ON CONFLICT DO NOTHING;
    CREATE TABLE IF NOT EXISTS pilot_ledger (
      event uuid PRIMARY KEY, day date NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')::date,
      stage text NOT NULL, units integer NOT NULL CHECK(units>0));
    CREATE INDEX IF NOT EXISTS pilot_day ON pilot_ledger(day,stage)`);
}

export async function recordPilot(db:PoolClient|Pool, event:string, stage:Stage) {
  if (!units[stage]) return;
  await db.query(`INSERT INTO pilot_ledger(event,stage,units) VALUES ($1,$2,$3)
    ON CONFLICT (event) DO NOTHING`,[event,stage,units[stage]]);
}

// Keep the reporting boundary narrow. No run IDs, file or project data, costs,
// provider keys, member details or individual timestamps leave this database.
export async function pilotReport(db:Pool) {
  const result = await db.query(`SELECT device, to_char(day,'YYYY-MM-DD') AS date,
    jsonb_object_agg(stage,n) FILTER (WHERE stage IS NOT NULL) AS amounts FROM pilot_profile
    LEFT JOIN (SELECT day,stage,sum(units) AS n FROM pilot_ledger
      WHERE day BETWEEN (now() AT TIME ZONE 'UTC')::date-37 AND (now() AT TIME ZONE 'UTC')::date
      GROUP BY day,stage) totals ON true GROUP BY device,day ORDER BY day`);
  return {device:result.rows[0].device,days:result.rows.filter(r=>r.date)
    .map(r=>[r.date,...stages.map(stage=>r.amounts[stage]??0)])};
}
