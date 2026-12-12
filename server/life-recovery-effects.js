// Approved V64 consumable definitions, independent of client-supplied lifeBonus.
export const LIFE_BUFF_ITEMS=Object.freeze(Object.fromEntries([
 ['life_057','강력단','STR'],['life_058','경신단','DEX'],['life_059','보명단','VIT'],['life_060','영성단','SPI'],['life_061','청심단','WIS'],['life_062','명안단','SEN'],['life_063','붕어구이','hpPct'],['life_064','잉어탕','mpPct']
].map(([id,name,key],i)=>[id,Object.freeze({name,key,group:i<6?'pill':'food',amount:i<6?5:.05,durationMs:i<6?600000:1200000,cooldownMs:30000})])));
export function validLifeBuffs(save,now=Date.now()){
 const out={};
 for(const group of ['pill','food']){
  const b=save?.s?.life?.buffs?.[group];
  if(!b||!Number.isFinite(b.until)||b.until<=now)continue;
  const approved=Object.values(LIFE_BUFF_ITEMS).find(v=>v.group===group&&v.key===b.key&&v.amount===b.amount&&b.until<=now+v.durationMs);
  if(approved)out[group]={key:approved.key,amount:approved.amount,until:b.until};
 }
 return out;
}
export function lifeBuffBonuses(save,now=Date.now()){
 const out={};for(const v of Object.values(validLifeBuffs(save,now)))out[v.key]=(out[v.key]||0)+v.amount;return out;
}
export function lifeStealAmount(damage,ratio,hp,maxHp){
 if(![damage,ratio,hp,maxHp].every(Number.isFinite)||hp<=0||damage<=0||ratio<=0||hp>=maxHp)return 0;
 return Math.min(maxHp-hp,damage*Math.min(.03,ratio));
}
