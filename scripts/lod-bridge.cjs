// Runs inside the existing self-hosted app via docker compose exec.
// Only the host can publish a plan. The web client can approve a digest.
const {Client}=require('pg');
const db=new Client({connectionTimeoutMillis:5000});
async function main(){
  if((process.env.COPPER_DEPLOYMENT||'self-hosted')!=='self-hosted')throw Error('Local installations only');
  const {action,ticket}=JSON.parse(require('fs').readFileSync(0,'utf8'));
  const {project,asset,run,benchmark,original,candidate,take}=ticket.plan;
  const args=[project,asset,run,ticket.digest];
  await db.connect();
  if(action==='stage'){
    const result=await db.query(`UPDATE copper_runs SET job=jsonb_set(job,'{installation}',$5::jsonb)
      WHERE project=$1 AND asset=$2 AND id=$3 AND job->>'phase'='done'
      AND job->>'digest'=$6 AND job->'lod'->>'at'=$7 AND job->'lod'->>'status'='done'
      AND job->'attempts'->$8::int->>'digest'=$9 AND $4::text=$5::jsonb->>'digest'
      AND COALESCE(job->'installation'->>'status','none') IN ('none','declined','failed','reverted')`,
      [...args,JSON.stringify(ticket),original,benchmark,take-1,candidate]);
    if(!result.rowCount)throw Error('Review changed or already staged');
  }else if(action==='listen'){
    for(;;){
      const result=await db.query(`SELECT job->'installation'->>'status' AS state FROM copper_runs
        WHERE project=$1 AND asset=$2 AND id=$3 AND job->'installation'->>'digest'=$4
        AND job->'installation'->'plan'=$5::jsonb`,[...args,JSON.stringify(ticket.plan)]);
      const state=result.rows[0]?.state;
      if(state!=='pending'||Date.now()>=ticket.expires){
        console.log(state||'missing');
        break;
      }
      await new Promise(resolve=>setTimeout(resolve,2000));
    }
  }else{
    const from={failed:'approved',installed:'approved',reverted:'installed',declined:'pending'}[action];
    if(!from)throw Error('Unknown transition');
    const result=await db.query(`UPDATE copper_runs SET job=jsonb_set(job,'{installation,status}',to_jsonb($5::text))
      WHERE project=$1 AND asset=$2 AND id=$3 AND job->'installation'->>'digest'=$4
      AND job->'installation'->>'status'=$6`,[...args,action,from]);
    if(!result.rowCount)throw Error('Installation changed');
  }
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>db.end());
