// Preserve the foundation's PROC_TIMING138 table; fallback mirrors procTimes138.
export function skillImpactTimes(skill,distance,defs){
 const count=Math.max(1,Math.min(20,Math.floor(Number(skill.hits)||1))),t=defs.procTiming?.[skill.id],arena=defs.balance?.arena||{};
 const valid=v=>Number.isFinite(v)&&v>=0&&v<=15000;
 if(Array.isArray(t)&&t.length===count&&t.every(valid))return t.slice();
 if(t?.shots?.length===count&&t.shots.every(x=>valid(x.launch)&&Number.isFinite(x.speed)&&x.speed>0))return t.shots.map(x=>Math.min(15000,Math.round(x.launch+Math.max(0,distance)/x.speed*1000)));
 if(count===1&&valid(t?.launch)&&Number.isFinite(t.speed)&&t.speed>0)return [Math.min(15000,Math.round(t.launch+Math.max(0,distance)/t.speed*1000))];
 const delay=(skill.projectile?Number(arena.testProjectileDelayMs)||0:0)+Math.max(0,Number(skill.castMs)||0),interval=Number(arena.testHitIntervalMs)||180;
 return Array.from({length:count},(_,i)=>Math.min(15000,Math.round(delay+i*interval)));
}
export function planSkillHits(skill,effect,mastery,distance,defs,now){
 const times=skillImpactTimes(skill,distance,defs),jobs=[],rolls=effect.hitDetails||[];
 for(let i=0;i<rolls.length;i++){
  const hit=rolls[i];if(!hit.damage)continue;
  jobs.push({index:i+1,damage:hit.damage,dueAt:now+times[i],crit:!!hit.crit});
 }
 const dot=skill.damageOverTime,last=jobs.at(-1);
 if(dot&&last){
  const interval=Math.max(100,Number(dot.intervalMs)||1000),duration=Math.min(15000,Math.max(0,Number(dot.durationMs)||0)),ratio=Number.isFinite(dot.perHitCoefficient)?dot.perHitCoefficient:Math.max(0,Math.min(100,Number(mastery)||0))/100*(Number(dot.maxPerTickRatio)||0),amount=Math.max(0,Math.round(last.damage*ratio));
  if(amount>0)for(let tick=1;tick<=Math.min(20-times.length,Math.floor(duration/interval));tick++)jobs.push({index:times.length+tick,damage:amount,dueAt:last.dueAt+interval*tick,crit:false,dot:true});
 }
 return jobs;
}
