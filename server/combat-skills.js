import {skillWeaponFit} from './combat-basic.js';
const n=(v,fallback=0)=>Number.isFinite(Number(v))?Number(v):fallback;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function skillMpCost(skill,derived){
 const b=derived.b||{},r=k=>clamp(n(b[k]),0,.9);
 return Math.max(0,n(skill.mp)*(1-(skill.training==='도술'&&skill.effect==='damage'?r('daoMpReduction'):0))*(1-r('skillMpReduction'))*(1-(skill.effect==='damage'?r('attackMpReductionV32'):0)));
}
export function skillEligibility(skill,rule,save,defs,derived,weapon,group,now,distance,availableMp){
 const s=save?.s||{},learned=s.learned||{},m=Number(learned[skill.id]?.value);
 if(!rule||rule.trigger!=='basicHit'||rule.group!==group||!(s.slots?.active||[]).includes(skill.id)||!learned[skill.id]||s.proc138?.enabled?.[skill.id]===false||!Number.isFinite(m)||m<0||m>100)return false;
 if(group==='attack'&&(skill.effect!=='damage'||s.pending)||group==='support'&&(skill.effect!=='buff'||!skill.effectKey||!Number.isFinite(Number(skill.amount))))return false;
 if(s.cooldowns?.[skill.id]>now||skill.specialConditions?.length||skill.requiresSummon&&!s.summon||s.statuses?.some?.(v=>v.actionDisabled===true&&v.until>now))return false;
 if(group==='attack'&&skill.target!=='circleSelf'&&distance>n(skill.range,weapon.range))return false;
 if(!Number.isFinite(availableMp)||availableMp<skillMpCost(skill,derived))return false;
 if(Object.entries(skill.materials||{}).some(([id,count])=>!Number.isSafeInteger(s.inventory?.[id])||s.inventory[id]<count))return false;
 if(!skillWeaponFit(skill,weapon,defs.catalog)||Object.entries(skill.requiredTraining||{}).some(([k,v])=>n(s.skills?.[k])<v)||Object.entries(skill.requiredStats||{}).some(([k,v])=>n(s.stats?.[k])<v)||(skill.prerequisites||[]).some(id=>!learned[id]))return false;
 if(skill.effect==='buff'&&s.effects?.[skill.effectKey]?.until>now)return false;
 return true;
}
export function skillTargets(skill,caster,primary,candidates){
 const range=Math.max(0,n(skill.range)),radius=Math.max(0,n(skill.radius,range)),max=clamp(Math.floor(n(skill.maxTargets,1)),1,20);
 const vx=n(primary.x)-n(caster.x),vy=n(primary.y)-n(caster.y),len=Math.max(.0001,Math.hypot(vx,vy)),ux=vx/len,uy=vy/len;
 const all=[...new Map([...candidates,primary].map(v=>[String(v.id),v])).values()];
 const fromCaster=v=>Math.hypot(n(v.x)-n(caster.x),n(v.y)-n(caster.y)),fromTarget=v=>Math.hypot(n(v.x)-n(primary.x),n(v.y)-n(primary.y));
 const valid=v=>{
  if(!(Number(v.hp)>0)||!Number.isFinite(Number(v.x))||!Number.isFinite(Number(v.y)))return false;
  const dx=n(v.x)-n(caster.x),dy=n(v.y)-n(caster.y),dist=Math.hypot(dx,dy);
  if(skill.target==='single')return String(v.id)===String(primary.id)&&dist<=range;
  if(skill.target==='circleTarget')return fromCaster(primary)<=range&&fromTarget(v)<=radius;
  if(skill.target==='circleSelf')return dist<=radius;
  if(skill.target==='line')return dx*ux+dy*uy>=0&&dx*ux+dy*uy<=range&&Math.abs(dx*uy-dy*ux)<=n(skill.width,.8);
  if(skill.target==='cone')return dist<=range&&(dist===0||(dx*ux+dy*uy)/dist>=Math.cos(n(skill.angle,90)*Math.PI/360));
  return dist<=range;
 };
 const distance=skill.target==='circleTarget'?fromTarget:fromCaster;
 return all.filter(valid).sort((a,b)=>Number(String(b.id)===String(primary.id))-Number(String(a.id)===String(primary.id))||distance(a)-distance(b)||String(a.id).localeCompare(String(b.id))).slice(0,max);
}
export function skillSearchRadius(skill){return skill.target==='circleTarget'?Math.max(0,n(skill.range))+Math.max(0,n(skill.radius)):skill.target==='circleSelf'?Math.max(0,n(skill.radius,n(skill.range))):Math.max(0,n(skill.range))}
export function calculateHealSkill(save,skill,defs,derived){
 const s=save?.s,weapon=defs.catalog?.weapons?.[s?.weapon],m=Number(s?.learned?.[skill?.id]?.value);
 if(!s||!skill||skill.effect!=='heal'||!Number.isFinite(m)||m<0||m>100)return 0;
 const fit=skillWeaponFit(skill,weapon,defs.catalog),f=defs.balance.formula,b=derived.b||{};
 const amount=derived.heal*n(skill.coefficient)*fit*Math.max(.1,n(f.skillBase)+n(s.skills?.[skill.training])*n(f.skillSlope))*(1+m*n(f.masterySlope,.002))*(1+n(b.uniqueHealPct))*(1+n(b.receivedHealV32));
 return Number.isFinite(amount)?Math.max(0,Math.round(amount)):0;
}
