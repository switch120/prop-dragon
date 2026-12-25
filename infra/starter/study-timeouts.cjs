'use strict';
// The worker may claim a queued job up to 30s after creation. Leave enough
// room for both claim and settlement before another job can take the lock.
const meshMs=480000,workerSeconds=meshMs/1000+30,claimMs=30000;
// Max requests use independent short-lived polls. Leave a final settlement
// window after the deadline and before the project can be removed.
const backgroundMs=60*60*1000;
const projectMs=job=>job.maximum?backgroundMs+180000:job.type==='image'?270000:workerSeconds*1000+claimMs+20000;
module.exports={backgroundMs,meshMs,workerSeconds,claimMs,projectMs};
