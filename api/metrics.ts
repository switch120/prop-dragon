import {pilotReport,recordPilot} from './pilot';
import {policy} from './hosted-credits';
import {BadRequestException, Body, Post, Controller, Get, NotFoundException, OnApplicationShutdown, Query} from '@nestjs/common';
import {Pool} from 'pg';
import {z} from 'zod';
import {Catalog} from './catalog';
import {balance} from './hosted-credits';
import {routes} from './providers';
import {report,type TaskRow} from './rollup';
import {limit,month,taskLimit,projectLimit} from './usage';

const request=z.object({month:z.string().regex(/^20\d\d-(?:0[1-9]|1[012])$/).optional(),
  project:z.string().regex(/^(?:workshop|[a-f0-9]{16})$/).optional(),
  offset:z.string().regex(/^(?:0|[1-9]\d{0,7})$/).optional()}).strict();

@Controller('api/metrics')
export class MetricsController implements OnApplicationShutdown {
  private db=new Pool({max:2,connectionTimeoutMillis:5000});
  constructor(private catalog:Catalog){this.db.on('error',()=>console.error('Usage database unavailable.'));}
  async onApplicationShutdown(){await this.db.end();}

  @Get('usage')
  usage(){
    if(policy)throw new NotFoundException();
    return pilotReport(this.db);
  }

  @Post('render')
  async render(@Body() input:unknown){
    if(policy)throw new NotFoundException();
    const parsed=z.object({event:z.string().uuid()}).strict().safeParse(input);
    if(!parsed.success)throw new BadRequestException('Invalid render receipt.');
    await recordPilot(this.db,parsed.data.event,'render');
    return {recorded:true};
  }

  @Get()
  async read(@Query() query:unknown){
    const parsed=request.safeParse(query);
    if(!parsed.success)throw new BadRequestException('Invalid usage filter.');
    const now=new Date();
    const {month:period=month(now),project,offset='0'}=parsed.data;
    if(period>month(now))throw new BadRequestException('Select this month or an earlier month.');
    // The server owns the visible mount list. Never query cached catalogs as a source
    // of permission. Reading metrics must not wake any inactive game's scanner.
    const visible=[...this.catalog.entries.keys()];
    if(project&&!visible.includes(project))throw new NotFoundException('Project unavailable.');
    // A single MVCC snapshot includes both the ledger and the shared budget.
    // Project names are resolved on this server. Never project the prompts, model
    // instructions, render paths or raw job JSON into the reporting layer.
    const result=await this.db.query(`WITH events AS (
      SELECT run_id,project,asset,jsonb_agg(detail ORDER BY started,id) AS steps
      FROM copper_usage WHERE month=$1 AND project=ANY($2::text[]) GROUP BY run_id,project,asset
    ), tasks AS (
      SELECT r.id,r.project,r.asset,r.created,r.job->>'phase' AS phase,r.job->>'assetName' AS name,
        jsonb_array_length(r.job->'attempts') AS passes,
        jsonb_array_length(jsonb_path_query_array(r.job,'$.attempts[*] ? (@.accepted == true)')) AS candidates,
        jsonb_array_length(jsonb_path_query_array(r.job,'$.attempts[*] ? (@.decision == "approved")')) AS approved,
        jsonb_array_length(jsonb_path_query_array(r.job,'$.attempts[*] ? (@.decision == "rejected")')) AS rejected,
        e.steps FROM copper_runs r LEFT JOIN events e ON (e.run_id,e.project,e.asset)=(r.id,r.project,r.asset)
      WHERE r.project=ANY($2::text[]) AND
        ((r.created>=$3::timestamptz AND r.created<$4::timestamptz) OR e.run_id IS NOT NULL)
    ) SELECT t.*,b.amount,b.hidden FROM (SELECT
      COALESCE((SELECT amount FROM copper_budget WHERE month=$1),0) AS amount,
      COALESCE((SELECT sum((detail->>'held')::numeric) FROM copper_usage
        WHERE month=$1 AND NOT (project=ANY($2::text[]))),0) AS hidden) b
      LEFT JOIN tasks t ON true`,[period,visible,new Date(period+'-01T00:00:00Z'),
        new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),1))]);
    const rows:TaskRow[]=result.rows.filter(r=>r.id).map(r=>{
      const mount=this.catalog.entries.get(r.project)!;
      return {id:r.id,project:r.project,asset:r.asset,projectName:mount.name,
        assetName:r.name??mount.assets.find(a=>a.id===r.asset)?.name??'Former asset',
        at:r.created.toISOString(),phase:r.phase,passes:r.passes,candidates:r.phase==='done'?r.candidates:0,
        approved:r.approved,rejected:r.rejected,events:r.steps??[]};
    });
    return {wallet:await balance(this.db,period),routing:await routes(),...report(rows,period,project??null,now,limit,Number(result.rows[0].amount)/1e6,Number(offset),Number(result.rows[0].hidden)),
      projectLimit:project?projectLimit(project):null,taskLimit};
  }
}
