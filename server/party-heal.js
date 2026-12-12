// Server-side target selection. No HP or position is supplied by the heal request.
export function eligibleHealTarget(caster,target,range){
  return !!(caster?.authenticated&&target?.authenticated&&!caster.reviving&&!target.reviving&&Number(caster.state?.hp)>0&&Number(target.state?.hp)>0&&Number(target.state?.maxHp)>0&&caster.zoneId===target.zoneId&&[caster.x,caster.y,target.x,target.y].every(Number.isFinite)&&Math.hypot(caster.x-target.x,caster.y-target.y)<=range);
}
export function chooseHealTarget(caster,members){
  const valid=members.filter(p=>eligibleHealTarget(caster,p,6)&&Number(p.state.hp)<Number(p.state.maxHp));
  const ratio=p=>p.state.hp/p.state.maxHp;
  return valid.filter(p=>p.id!==caster.id).sort((a,b)=>ratio(a)-ratio(b))[0]||valid.find(p=>p.id===caster.id)||null;
}
export function healAmount(hp,maxHp,amount){
  if(![hp,maxHp,amount].every(Number.isFinite)||hp<=0||maxHp<=0||amount<=0)return 0;
  return Math.max(0,Math.min(maxHp-hp,amount,Math.max(1,maxHp*.5)));
}
