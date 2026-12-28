import catalog from './memberships.json';

export const plans=catalog.plans;
export type Plan=typeof plans[number];
export type Cycle='monthly'|'annual';
export type BillingMode='off'|'test';
export const price=(p:Plan,c:Cycle)=>c==='annual'&&p.annual?(p.annual/12).toFixed(2):String(p.monthly);
export const intent=(p:Plan,c:Cycle)=>p.name+'-'+(p.monthly?c:'monthly');
export const projectCount=(p:Plan)=>p.projects===null?'Unlimited projects':p.projects+(p.projects===1?' project':' projects');
type Campaign={from:string;until:string;cycle:Cycle;tiers:string[];code:string;percent:number};
export function promotion(plan:Plan,cycle:Cycle,now=Date.now()){
  const campaign=(catalog.campaigns as Campaign[]).find(c=>c.cycle===cycle&&c.tiers.includes(plan.name)
    &&Date.parse(c.from)<=now&&now<Date.parse(c.until));
  if(!campaign)return '';
  const first=(plan[cycle]*(100-campaign.percent)/100).toFixed(2);
  return 'New subscribers · $'+first+' for the first '+(cycle==='annual'?'year':'month')+' with '+campaign.code+
    '. Then $'+plan[cycle]+' per '+(cycle==='annual'?'year':'month')+'. Ends '+new Date(campaign.until).toUTCString()+'.';
}
