/** Monthly unit economics for one hypothetical membership, all values in USD. */
export type Basis={ai:number;hours:number};
export type Scenario={
  price:number;allowance:number;percent:number;flat:number;hosting:number;
  multiplier:number;cloud:boolean;hourly:number;overhead:number;
};
export function projectBasis(actual:Basis,monthEnd:number|null,unattributed:number):Basis|null {
  if(monthEnd===null || actual.ai<=0 || monthEnd<unattributed)return null;
  // The installation forecast carries unattributed costs forward once. Exclude
  // those costs before extrapolating this workload's observed compute mix.
  const ai=Math.round((monthEnd-unattributed)*1e6)/1e6;
  return {ai,hours:actual.hours*ai/actual.ai};
}

export function simulate(basis:Basis,plan:Scenario) {
  const {price,allowance,percent,flat,hosting,multiplier,cloud,hourly,overhead}=plan;
  const valid=(value:number,max=1e6)=>Number.isFinite(value)&&value>=0&&value<=max;
  if(![basis.ai,basis.hours,price,allowance,flat,hosting].every(n=>valid(n))||
    !valid(percent,100)||!valid(multiplier,1000)||
    cloud&&(!valid(hourly,10000)||!valid(overhead,100)||overhead<1))return null;

  const fees=price>0 ? price*percent/100 + flat : 0;
  const ai=basis.ai*multiplier;
  const billedHours=cloud?basis.hours*multiplier*overhead:0;
  const compute=cloud?billedHours*hourly:0;
  const demand=ai+compute;
  const contribution=(covered:number)=>{
    const amount=price-fees-hosting-covered;
    return {covered,amount,margin:price>0?100*amount/price:null};
  };
  return {fees,ai,billedHours,compute,demand,
    capped:contribution(Math.min(allowance,demand)),full:contribution(demand),
    unused:Math.max(0,allowance-demand),excess:Math.max(0,demand-allowance)};
}
