import {recordCompanionKill} from './companion-rewards.js';
import {materializeCompanionRewards} from './companion-drop-delivery.js';
// Durable, once-only server hit queue. Damage and removal commit together.
export function bladeComboHits(activation,now){
 if(activation?.id!=='blade_combo'||![4,5].includes(activation.count)||activation.intervalMs!==240||!Number.isFinite(activation.damagePerHit)||activation.damagePerHit<=0)return [];
 return Array.from({length:activation.count-1},(_,i)=>({index:i+2,damage:activation.damagePerHit,dueAt:now+(i+1)*240}));
}
export function timedHitResult(job,target,now){
 if(!target||Number(target.hp)<=0||Number(target.deathCount)!==Number(job.deathCount)||!(Number(job.damage)>0))return null;
 const hp=Math.max(0,Number(target.hp)-Number(job.damage)),killed=hp===0,deathCount=Number(target.deathCount)+(killed?1:0),respawnAt=killed?now+Math.max(5000,Math.min(120000,Number(target.respawnMs)||15000)):null;
 return {...target,hp,deathCount,respawnAt,damage:Number(target.hp)-hp,timedHit:true,sourceCharacterId:String(job.characterId),requestId:job.requestId.split(':skill:')[0],skillId:job.skillId,hitIndex:Number(job.hitIndex)};
}
export async function enqueueBladeCombo(tx,{characterId,requestId,zoneId,targetId,deathCount,activation,now}){
 const jobs=bladeComboHits(activation,now);
 if(!jobs.length)return 0;
 await tx.query(`INSERT INTO smd_world_timed_hits(character_id,request_id,hit_index,zone_id,entity_id,death_count,skill_id,damage,due_at)
 SELECT $1,$2,v.index,$3,$4,$5,'blade_combo',v.damage,to_timestamp(v."dueAt"/1000.0)
 FROM jsonb_to_recordset($6::jsonb) AS v(index integer,damage double precision,"dueAt" double precision)
 ON CONFLICT DO NOTHING`,[characterId,requestId,zoneId,targetId,deathCount,JSON.stringify(jobs)]);
 return jobs.length;
}
export async function enqueueSkillHits(tx,{characterId,requestId,zoneId,targetId,deathCount,skillId,jobs,paralysisMs=0}){
 if(!jobs.length)return 0;
 const queueId=requestId+':skill:'+skillId+':'+targetId;
 await tx.query(`INSERT INTO smd_world_timed_hits(character_id,request_id,hit_index,zone_id,entity_id,death_count,skill_id,damage,due_at,critical,paralysis_ms,is_dot)
 SELECT $1,$2,v.index,$3,$4,$5,$7,v.damage,to_timestamp(v."dueAt"/1000.0),COALESCE(v.crit,false),CASE WHEN v.index=$8 THEN $9 ELSE 0 END,COALESCE(v.dot,false)
 FROM jsonb_to_recordset($6::jsonb) AS v(index integer,damage double precision,"dueAt" double precision,crit boolean,dot boolean)
 ON CONFLICT DO NOTHING`,[characterId,queueId,zoneId,targetId,deathCount,JSON.stringify(jobs),skillId,jobs[0].index,paralysisMs]);
 return jobs.length;
}
export async function applyNextTimedHit(db,world,now=Date.now()){
 const tx=await db.connect();let result=null,job=null;
 try{
  await tx.query('BEGIN');
  job=(await tx.query(`SELECT character_id AS "characterId",request_id AS "requestId",hit_index AS "hitIndex",zone_id AS "zoneId",entity_id AS "entityId",death_count AS "deathCount",skill_id AS "skillId",damage,critical,paralysis_ms AS "paralysisMs",is_dot AS "isDot",companion_meta AS "companionMeta",EXTRACT(EPOCH FROM due_at)*1000 AS "dueAt"
 FROM smd_world_timed_hits WHERE due_at<=to_timestamp($1/1000.0) ORDER BY due_at,hit_index LIMIT 1 FOR UPDATE SKIP LOCKED`,[now])).rows[0];
  if(!job){await tx.query('COMMIT');return false}
  const actor=world.combatActor?.(job.characterId);
  // Do not replay stale combo animations after an interruption or across zones.
  if(now-Number(job.dueAt)<=5000&&actor&&actor.zoneId===job.zoneId&&Number(actor.hp)>0&&(!job.companionMeta||world.companionActive?.(job.characterId,job.companionMeta.id))){
   const target=(await tx.query(`SELECT e.zone_id AS "zoneId",e.entity_id AS id,e.monster_id AS "monsterId",e.name,e.x,e.y,e.hp,e.max_hp AS "maxHp",e.death_count AS "deathCount",EXTRACT(EPOCH FROM e.paralyzed_until)*1000 AS "paralyzedUntil",s.respawn_ms AS "respawnMs"
 FROM smd_world_entities e JOIN smd_world_monster_spawns s ON s.zone_id=e.zone_id AND s.entity_id=e.entity_id WHERE e.zone_id=$1 AND e.entity_id=$2 FOR UPDATE OF e`,[job.zoneId,job.entityId])).rows[0];
   result=timedHitResult(job,target,now);if(result&&job.companionMeta)result.companionId=job.companionMeta.id;if(result)result.lifeStealEligible=!job.companionMeta&&!job.isDot&&job.skillId!=='fan_spirit';if(result&&Number(job.paralysisMs)>0&&result.hp>0)result.paralyzedUntil=Math.max(Number(result.paralyzedUntil)||0,now+Number(job.paralysisMs));
   if(result){await tx.query(`UPDATE smd_world_entities SET hp=$3,death_count=$4,respawn_at=to_timestamp($5/1000.0),paralyzed_until=to_timestamp($6/1000.0),updated_at=now() WHERE zone_id=$1 AND entity_id=$2`,[job.zoneId,job.entityId,result.hp,result.deathCount,result.respawnAt,result.paralyzedUntil||null]);}
  }
  if(result?.hp===0&&job.companionMeta){const receipt=await recordCompanionKill(tx,job,result,world.rewardProfiles?.());if(receipt?.created&&process.env.SMD_COMPANION_REWARD_DROPS==='1')await materializeCompanionRewards(tx,{zoneId:result.zoneId,entityId:result.id,deathCount:result.deathCount},world.rewardEquipment?.(),now);}
  await tx.query('DELETE FROM smd_world_timed_hits WHERE character_id=$1 AND request_id=$2 AND hit_index=$3',[job.characterId,job.requestId,job.hitIndex]);
  await tx.query('COMMIT');
 }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
 if(result){
  const live=world.combatPosition?.(result.zoneId,result.id);if(live&&Number.isFinite(live.x)&&Number.isFinite(live.y)){result.x=live.x;result.y=live.y}
  try{world.publishEntity(result);world.publishCombatEvent(result.zoneId,{id:job.skillId,phase:'impact',sourceCharacterId:String(job.characterId),requestId:job.requestId,eventId:String(job.characterId)+':'+job.requestId+':'+job.hitIndex,hit:job.hitIndex,at:now,target:{x:Number(result.x),y:Number(result.y)},targetId:String(result.id),damage:result.damage,plannedDamage:Number(job.damage),critical:!!job.critical,dot:!!job.isDot,companion:job.companionMeta||undefined})}catch(e){console.warn('Timed hit broadcast failed',e.code||e.name)}
 }
 return true;
}
export function createTimedHitWorker(db,world,ready){
 let timer=null,busy=false,until=0;
 function schedule(ms){if(timer)clearTimeout(timer);timer=setTimeout(run,ms);timer.unref?.()}
 async function run(){timer=null;if(busy)return;busy=true;try{if(ready())for(let i=0;i<16;i++){if(!await applyNextTimedHit(db,world))break}}catch(e){console.error('Timed hit worker failed',e.code||e.name)}finally{busy=false;schedule(Date.now()<until?60:4000)}}
 schedule(4000);
 return {wake(duration=1500){until=Math.max(until,Date.now()+Math.min(32000,Math.max(1500,duration)));if(!busy&&!timer)schedule(60);else if(!busy)schedule(60)}};
}
