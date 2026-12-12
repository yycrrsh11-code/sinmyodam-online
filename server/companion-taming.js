import {companionCapacity,companionRoster} from './companion-runtime.js';
import {loadCompanionAuthority,projectCompanionAuthority,validateOwned} from './companion-storage.js';
const copy=v=>JSON.parse(JSON.stringify(v)),pos=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function tameChance(skill,c){return Math.max(0,Math.min(.95,c.chance+Math.max(0,skill-c.required)*.005))}
export function tameEligible(save,defs,a,m,reach,ch=null){
 const s=save?.s,c=defs.companions?.[m?.monsterId],skill=s?.skills?.['요괴술'];
 if(!s||!c||!pos(a)||!pos(m)||!Number.isFinite(skill)||!(a.hp>0)||!(m.hp>0)||s.weapon!=='test_gourd'||a.weapon!=='test_gourd'||a.zoneId!==m.zoneId||a.zoneId==='village'||a.busy||dist(a,m)>3||typeof reach!=='function'||!reach(a,m))return false;
 if(!Number.isFinite(c.chance)||c.chance<0||c.chance>1||!Number.isFinite(c.seconds)||c.seconds<=0||skill<c.required)return false;
 if(ch&&(a.hp<ch.hp||dist(a,ch)>.08||a.zoneId!==ch.zoneId||m.id!==ch.targetId||m.monsterId!==ch.monsterId||Number(m.deathCount)!==ch.deathCount))return false;
 return Object.values(s.tamingV32?.owned||{}).filter(p=>!p.stabled&&p.hp>0).reduce((n,p)=>n+(defs.companions?.[p.monsterId]?.slots||0),0)+c.slots<=companionCapacity(save);
}
export function startTame(save,defs,a,m,reach,now){
 if(!tameEligible(save,defs,a,m,reach))return null;
 return {zoneId:a.zoneId,targetId:m.id,monsterId:m.monsterId,deathCount:Number(m.deathCount),started:now,due:now+defs.companions[m.monsterId].seconds*1000,x:a.x,y:a.y,hp:a.hp};
}
export function finishTame(save,defs,a,m,reach,ch,now,id,rng=Math.random){
 if(!ch||!tameEligible(save,defs,a,m,reach,ch))return {status:'aborted',cooldownUntil:now+10000};
 if(now<ch.due)return {status:'channeling'};
 const c=defs.companions[m.monsterId],roll=rng();
 if(!Number.isFinite(roll)||roll<0||roll>=1)throw Error('invalid random');
 if(roll>=tameChance(save.s.skills['요괴술'],c))return {status:'failed',cooldownUntil:now+10000};
 if(!/^animal_[A-Za-z0-9-]{1,80}$/.test(id||'')||Object.hasOwn(save.s.tamingV32?.owned||{},id))throw Error('invalid generated animal id');
 const next=copy(save),s=next.s,name=a.name||'모험가',p={id,ownerId:String(a.id),monsterId:m.monsterId,name:name+'의 '+c.name,baseNameV57:c.name,ownerNameV57:name,slots:c.slots,x:m.x,y:m.y,dir:0,hp:1,maxHP:1,loyalty:100,mode:'follow',stabled:false,nextAttack:now+c.base.intervalMs,nextFeed:now+300000,capturedAt:now,state:'idle'};
 s.tamingV32??={};s.tamingV32.owned??={};s.tamingV32.owned[id]=p;
 const derived=companionRoster(next,defs,now).companions.find(v=>v.id===id);
 if(!derived?.active)throw Error('capture roster mismatch');
 p.hp=p.maxHP=derived.maxHp;
 return {status:'captured',save:next,pet:p,cooldownUntil:now+10000};
}
// Open transaction; caller holds character-save lock, supplies trusted actor and collision predicate.
// Tick/abort must be invoked continuously and on disconnect before enabling this module.
export async function advanceTameChannel(tx,characterId,save,defs,actor,request,reach,now,newId,rng=Math.random){
 if(String(actor?.id)!==String(characterId)||!['start','tick','abort'].includes(request?.kind))throw Error('invalid command');
 const auth=await loadCompanionAuthority(tx,characterId,true);if(!auth)throw Error('not enrolled');
 const current=projectCompanionAuthority(save,auth);
 await tx.query('INSERT INTO smd_companion_tame_channels(character_id) VALUES($1) ON CONFLICT DO NOTHING',[characterId]);
 const row=(await tx.query('SELECT * FROM smd_companion_tame_channels WHERE character_id=$1 FOR UPDATE',[characterId])).rows[0];
 const clear=async result=>{await tx.query('UPDATE smd_companion_tame_channels SET zone_id=NULL,entity_id=NULL,attempt_id=NULL,channel=NULL,cooldown_until=$2 WHERE character_id=$1',[characterId,result.cooldownUntil]);await tx.query('INSERT INTO smd_companion_actions(character_id,action_id,result) VALUES($1,$2,$3::jsonb)',[characterId,'tame:'+row.attempt_id,JSON.stringify(result)]);return result};
 if(request.kind==='start'){
  if(!/^[A-Za-z0-9_-]{1,100}$/.test(request.attemptId||'')||typeof request.targetId!=='string'||request.targetId.length>100)throw Error('invalid start');
  const prior=(await tx.query('SELECT result FROM smd_companion_actions WHERE character_id=$1 AND action_id=$2',[characterId,'tame:'+request.attemptId])).rows[0];if(prior)return {...prior.result,replayed:true};
  if(row.channel)return {status:'channeling',due:row.channel.due};
  if(Number(row.cooldown_until)>now)return {status:'cooldown'};
 }else if(!row.channel)return {status:'idle'};
 if(request.kind==='abort')return clear({status:'aborted',cooldownUntil:now+10000});
 const zone=request.kind==='start'?actor.zoneId:row.zone_id,target=request.kind==='start'?request.targetId:row.entity_id;
 const m=(await tx.query('SELECT e.entity_id AS id,e.zone_id AS "zoneId",e.monster_id AS "monsterId",e.hp,e.x,e.y,e.death_count AS "deathCount",s.respawn_ms AS "respawnMs" FROM smd_world_entities e JOIN smd_world_monster_spawns s ON s.zone_id=e.zone_id AND s.entity_id=e.entity_id WHERE e.zone_id=$1 AND e.entity_id=$2 FOR UPDATE OF e',[zone,target])).rows[0];
 if(m){m.hp=Number(m.hp);m.x=Number(m.x);m.y=Number(m.y)}
 if(request.kind==='start'){
  const ch=startTame(current,defs,actor,m,reach,now);if(!ch)return {status:'ineligible'};
  if((await tx.query('SELECT character_id FROM smd_companion_tame_channels WHERE zone_id=$1 AND entity_id=$2',[zone,target])).rows.length)return {status:'occupied'};
  await tx.query('UPDATE smd_companion_tame_channels SET zone_id=$2,entity_id=$3,attempt_id=$4,channel=$5::jsonb WHERE character_id=$1',[characterId,zone,target,request.attemptId,JSON.stringify(ch)]);return {status:'channeling',due:ch.due};
 }
 const r=finishTame(current,defs,actor,m,reach,row.channel,now,newId,rng);if(r.status==='channeling')return r;
 if(r.status!=='captured')return clear(r);
 const owned=validateOwned(r.save.s.tamingV32.owned,defs);
 const updated=(await tx.query('UPDATE smd_world_entities SET hp=0,death_count=death_count+1,respawn_at=to_timestamp($4/1000.0),updated_at=now() WHERE zone_id=$1 AND entity_id=$2 AND death_count=$3 AND hp>0 RETURNING death_count',[zone,target,row.channel.deathCount,now+Math.max(5000,Math.min(120000,Number(m.respawnMs)||15000))])).rows[0];
 if(!updated)throw Error('capture target changed');
 await tx.query('UPDATE smd_companion_authority SET owned=$2::jsonb,revision=revision+1,updated_at=now() WHERE character_id=$1',[characterId,JSON.stringify(owned)]);
 return clear({status:r.status,pet:r.pet,cooldownUntil:r.cooldownUntil,deathCount:Number(updated.death_count)});
}
