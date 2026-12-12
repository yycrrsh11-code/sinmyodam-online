import {deriveCombatStats} from './combat-stats.js';
import {LIFE_BUFF_ITEMS,validLifeBuffs,lifeBuffBonuses} from './life-recovery-effects.js';
export const RECOVERY_POTIONS=Object.freeze({
 life_050:{name:'작은 회복약',group:'hp',ratio:.15},life_051:{name:'회복약',group:'hp',ratio:.25},life_052:{name:'큰 회복약',group:'hp',ratio:.4},
 life_053:{name:'작은 영력약',group:'mp',ratio:.15},life_054:{name:'영력약',group:'mp',ratio:.25},life_055:{name:'큰 영력약',group:'mp',ratio:.4}
});
const reject=(message,code=409)=>Object.assign(Error(message),{code});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function planPotion(save,defs,live,key,now,serverCooldown=0,reportedMp){
 const p=RECOVERY_POTIONS[key],s=save?.s;
 if(!p||!Object.hasOwn(RECOVERY_POTIONS,key))throw reject('회복약 종류 오류',400);
 if(!s||!defs?.balance?.formula||!live||!(Number(live.hp)>0))throw reject('사망 또는 캐릭터 상태 확인 불가');
 const count=s.inventory?.[key];if(!Number.isSafeInteger(count)||count<1)throw reject('보유 소비품 없음');
 const legacyCooldown=Number(s.life?.cooldowns?.[p.group])||0;
 const cooldown=Math.max(Number(serverCooldown)||0,legacyCooldown<=now+10000?legacyCooldown:0);
 if(cooldown>now)throw reject('소비품 재사용 대기',429);
 const d=deriveCombatStats(save,defs,now),maxHp=Math.max(1,Math.round(d.hp)),maxMp=Math.max(0,d.mp);
 if(!Number.isFinite(maxHp)||!Number.isFinite(maxMp))throw reject('최대 회복 수치 확인 불가');
 const hp=clamp(Number(live.hp),0,maxHp),mp=clamp(Math.min(Number(live.mp)||0,Number.isFinite(reportedMp)?Math.max(0,reportedMp):Infinity),0,maxMp);
 const before=p.group==='hp'?hp:mp,limit=p.group==='hp'?maxHp:maxMp;
 if(before>=limit)throw reject('회복할 수치 없음');
 const amount=Math.min(limit-before,limit*p.ratio*(p.group==='hp'?1+(d.b.receivedHealV32||0):1));
 if(!(amount>0)||!Number.isFinite(amount))throw reject('회복할 수치 없음');
 return {success:true,itemKey:key,name:p.name,group:p.group,amount,hp:p.group==='hp'?hp+amount:hp,maxHp,mp:p.group==='mp'?mp+amount:mp,maxMp,remaining:count-1,cooldownUntil:now+10000,at:now};
}
export function planLifeBuff(save,defs,live,key,now,serverCooldown=0,reportedMp){
 const item=LIFE_BUFF_ITEMS[key],s=save?.s;
 if(!Object.hasOwn(LIFE_BUFF_ITEMS,key)||!s||!defs?.balance?.formula||!live||!(Number(live.hp)>0))throw reject('소비품 사용 불가');
 const count=s.inventory?.[key];if(!Number.isSafeInteger(count)||count<1)throw reject('보유 소비품 없음');
 const legacy=Number(s.life?.cooldowns?.[item.group])||0;
 if(Math.max(Number(serverCooldown)||0,legacy<=now+item.cooldownMs?legacy:0)>now)throw reject('소비품 재사용 대기',429);
 const buffs={...validLifeBuffs(save,now),[item.group]:{key:item.key,amount:item.amount,until:now+item.durationMs}};
 const next={...save,s:{...s,life:{...s.life,buffs}}},d=deriveCombatStats(next,defs,now);
 const maxHp=Math.max(1,Math.round(d.hp)),maxMp=Math.max(0,d.mp);
 if(!Number.isFinite(maxHp)||!Number.isFinite(maxMp))throw reject('최대 회복 수치 확인 불가');
 return {success:true,itemKey:key,name:item.name,group:item.group,amount:0,hp:clamp(Number(live.hp),0,maxHp),maxHp,mp:clamp(Math.min(Number(live.mp)||0,Number.isFinite(reportedMp)?Math.max(0,reportedMp):Infinity),0,maxMp),maxMp,remaining:count-1,cooldownUntil:now+item.cooldownMs,at:now,buffs,lifeBonus:lifeBuffBonuses(next,now)};
}
export function planAntidote(save,defs,live,key,now,serverCooldown=0,reportedMp){
 const s=save?.s;
 if(key!=='life_056'||!s||!defs?.balance?.formula||!live||!(Number(live.hp)>0))throw reject('소비품 사용 불가');
 const count=s.inventory?.[key];if(!Number.isSafeInteger(count)||count<1)throw reject('보유 소비품 없음');
 const legacy=Number(s.life?.cooldowns?.antidote)||0;
 if(Math.max(Number(serverCooldown)||0,legacy<=now+15000?legacy:0)>now)throw reject('소비품 재사용 대기',429);
 const statuses=Array.isArray(s.statuses)?s.statuses.filter(v=>v&&Number.isFinite(v.until)&&v.until>now):[];
 const index=statuses.findIndex(v=>['poison','독'].includes(v.id||v.type||v.key)&&v.removable!==false);
 if(index<0)throw reject('해제할 독 없음');
 statuses.splice(index,1);
 const d=deriveCombatStats(save,defs,now),maxHp=Math.max(1,Math.round(d.hp)),maxMp=Math.max(0,d.mp);
 if(!Number.isFinite(maxHp)||!Number.isFinite(maxMp))throw reject('최대 회복 수치 확인 불가');
 return {success:true,itemKey:key,name:'해독약',group:'antidote',amount:0,hp:clamp(Number(live.hp),0,maxHp),maxHp,mp:clamp(Math.min(Number(live.mp)||0,Number.isFinite(reportedMp)?Math.max(0,reportedMp):Infinity),0,maxMp),maxMp,remaining:count-1,cooldownUntil:now+15000,at:now,statuses};
}
export async function consumePotion(db,defs,characterId,request,live,now=Date.now()){
 const {requestId,itemKey,mp}=request||{};
 if(typeof requestId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(requestId)||(!Object.hasOwn(RECOVERY_POTIONS,itemKey)&&!Object.hasOwn(LIFE_BUFF_ITEMS,itemKey)&&itemKey!=='life_056'))throw reject('물약 요청 오류',400);
 const tx=await db.connect(),journal='potion:'+requestId;
 try{
  await tx.query('BEGIN');
  const save=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1 FOR UPDATE',[characterId])).rows[0]?.save_data;
  const row=(await tx.query('SELECT hp,max_hp AS "maxHp",mp,max_mp AS "maxMp" FROM smd_character_runtime WHERE character_id=$1 FOR UPDATE',[characterId])).rows[0];
  if(!save?.s||!row||!live)throw reject('캐릭터 상태가 준비되지 않았습니다.');
  const previous=(await tx.query('SELECT result FROM smd_world_combat_requests WHERE character_id=$1 AND request_id=$2',[characterId,journal])).rows[0]?.result;
  if(previous){
   if(previous.itemKey!==itemKey)throw reject('중복 물약 요청 오류',400);
   const result={...previous,replayed:true,amount:0,hp:Number(live.hp),maxHp:Number(live.maxHp),mp:Number(live.mp),maxMp:Number(live.maxMp),remaining:Number(save.s.inventory?.[itemKey])||0,at:now,...(Object.hasOwn(LIFE_BUFF_ITEMS,itemKey)?{buffs:validLifeBuffs(save,now),lifeBonus:lifeBuffBonuses(save,now)}:{}),...(itemKey==='life_056'?{statuses:Array.isArray(save.s.statuses)?save.s.statuses:[]}: {})};
   await tx.query('COMMIT');return {result,save};
  }
  const group=itemKey==='life_056'?'antidote':(RECOVERY_POTIONS[itemKey]||LIFE_BUFF_ITEMS[itemKey]).group,skillId='potion:'+group;
  const cooldown=(await tx.query('SELECT EXTRACT(EPOCH FROM next_at)*1000 AS "nextAt" FROM smd_character_skill_cooldowns WHERE character_id=$1 AND skill_id=$2',[characterId,skillId])).rows[0]?.nextAt;
  const result=(itemKey==='life_056'?planAntidote:Object.hasOwn(LIFE_BUFF_ITEMS,itemKey)?planLifeBuff:planPotion)(save,defs,live,itemKey,now,Number(cooldown)||0,mp),s=save.s;
  s.inventory[itemKey]=result.remaining;s.life??={};s.life.cooldowns??={};s.life.cooldowns[group]=result.cooldownUntil;s.hp=result.hp;s.mp=result.mp;if(result.buffs){s.life.buffs=result.buffs;s.lifeBonus=result.lifeBonus}if(result.statuses)s.statuses=result.statuses;
  await tx.query('UPDATE smd_character_saves SET save_data=$2::jsonb,updated_at=now() WHERE character_id=$1',[characterId,JSON.stringify(save)]);
  await tx.query('UPDATE smd_character_runtime SET hp=$2,max_hp=$3,mp=$4,max_mp=$5,updated_at=now() WHERE character_id=$1',[characterId,result.hp,result.maxHp,result.mp,result.maxMp]);
  await tx.query('INSERT INTO smd_character_skill_cooldowns(character_id,skill_id,next_at) VALUES($1,$2,to_timestamp($3/1000.0)) ON CONFLICT(character_id,skill_id) DO UPDATE SET next_at=EXCLUDED.next_at',[characterId,skillId,result.cooldownUntil]);
  await tx.query('INSERT INTO smd_world_combat_requests(character_id,request_id,result) VALUES($1,$2,$3::jsonb)',[characterId,journal,JSON.stringify(result)]);
  await tx.query('COMMIT');return {result,save};
 }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
}
