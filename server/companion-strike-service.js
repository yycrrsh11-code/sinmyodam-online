import {companionAttackBudget,eligibleCompanionStrike,planCompanionStrike} from './companion-combat.js';
// Experimental server entry point. The live client is not switched until companion HP and rewards have the same authority.
export async function queueCompanionStrike(db,world,defs,characterId,request,now=Date.now()){
 const {companionId,targetId,requestId,source}=request||{};
 if(!/^[A-Za-z0-9_-]{1,100}$/.test(requestId||'')||typeof companionId!=='string'||!companionId||companionId.length>100||typeof targetId!=='string'||!targetId||targetId.length>100||!Number.isFinite(source?.x)||!Number.isFinite(source?.y))return {success:false,reason:'invalid'};
 const actor=world.combatActor(characterId);if(!actor||!(actor.hp>0)||actor.zoneId==='village')return {success:false,reason:'actor'};
 const tx=await db.connect();
 try{
  await tx.query('BEGIN');
  const save=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1 FOR UPDATE',[characterId])).rows[0]?.save_data;
  const primary=(await tx.query('SELECT e.entity_id AS id,e.zone_id AS "zoneId",e.monster_id AS "monsterId",e.x,e.y,e.hp,e.death_count AS "deathCount",t.defense FROM smd_world_entities e JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.entity_id=$2 FOR UPDATE OF e',[actor.zoneId,targetId])).rows[0];
  const located=v=>{const live=world.combatPosition?.(actor.zoneId,v.id);return {...v,x:Number(live?.x??v.x),y:Number(live?.y??v.y),hp:Number(v.hp)}};
  const current=primary&&located(primary),eligible=eligibleCompanionStrike(save,defs,actor,companionId,source,current,now);
  if(!eligible){await tx.query('ROLLBACK');return {success:false,reason:'ineligible'}}
  const {companion,special,source:pet}=eligible;
  await tx.query('INSERT INTO smd_companion_attack_state(character_id,companion_id,monster_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[characterId,companionId,companion.monsterId]);
  const state=(await tx.query('SELECT monster_id AS "monsterId",attack_count AS count,reserve,next_special_ms AS "nextSpecial",next_attack_ms AS "nextAttack" FROM smd_companion_attack_state WHERE character_id=$1 AND companion_id=$2 FOR UPDATE',[characterId,companionId])).rows[0];
  // Check the request journal under the locked companion row, before the cooldown rejection.
  const key='companion:'+requestId+':'+companionId,prior=(await tx.query('SELECT result FROM smd_world_combat_requests WHERE character_id=$1 AND request_id=$2',[characterId,key])).rows[0];
  if(prior){await tx.query('ROLLBACK');return prior.result}
  if(!state||state.monsterId!==companion.monsterId||Number(state.nextAttack)>now){await tx.query('ROLLBACK');return {success:false,reason:'cooldown'}}
  const budget=companionAttackBudget(companion,special,state,now,Number(pet.furyUntil)>now?Number(pet.fury)||0:0);
  let nearby=[];
  if(budget.special&&special.kind==='area'){
   nearby=(await tx.query('SELECT e.entity_id AS id,e.zone_id AS "zoneId",e.monster_id AS "monsterId",e.x,e.y,e.hp,e.death_count AS "deathCount",t.defense FROM smd_world_entities e JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.hp>0 AND sqrt(power(e.x-$2,2)+power(e.y-$3,2))<=$4 ORDER BY e.entity_id LIMIT 100 FOR UPDATE OF e',[actor.zoneId,current.x,current.y,Number(special.radius)])).rows.map(located).filter(v=>Math.hypot(v.x-actor.x,v.y-actor.y)<=12);
  }
  const jobs=planCompanionStrike(companion,special,budget,current,nearby,defs.balance);
  const meta={id:companionId,monsterId:companion.monsterId,source:{x:source.x,y:source.y},name:budget.special?special.name:null,kind:budget.special?special.kind:'basic'};
  const result={success:true,requestId,companionId,special:budget.special,hits:jobs.length};
  for(const job of jobs)await tx.query('INSERT INTO smd_world_timed_hits(character_id,request_id,hit_index,zone_id,entity_id,death_count,skill_id,damage,due_at,companion_meta) VALUES($1,$2,$3,$4,$5,$6,\'animal_strike\',$7,to_timestamp($8/1000.0),$9::jsonb) ON CONFLICT DO NOTHING',[characterId,key,job.index,actor.zoneId,job.target.id,Number(job.target.deathCount)||0,job.damage,now+job.delay,JSON.stringify(meta)]);
  await tx.query('UPDATE smd_companion_attack_state SET attack_count=$3,reserve=$4,next_special_ms=$5,next_attack_ms=$6 WHERE character_id=$1 AND companion_id=$2',[characterId,companionId,budget.state.count,budget.state.reserve,budget.state.nextSpecial,now+Math.max(500,Number(companion.intervalMs)||2000)]);
  await tx.query('INSERT INTO smd_world_combat_requests(character_id,request_id,result) VALUES($1,$2,$3::jsonb)',[characterId,key,JSON.stringify(result)]);
  await tx.query('COMMIT');world.wakeTimedHits?.(Math.max(1500,...jobs.map(j=>j.delay+1000)));return result;
 }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
}
