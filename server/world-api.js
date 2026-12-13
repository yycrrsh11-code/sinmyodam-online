import {hashToken,cookieToken} from '../auth/session.js';
import {calculateBasicDamage,calculateProcDamage,mitigateBasicDamage,rollParalysis,rollWeaponPassive,resolveChargedWeapon,resolveBellCharge,skillWeaponFit} from './combat-basic.js';
import {derivePlayerMaxHp} from './combat-runtime.js';
import {deriveCombatStats} from './combat-stats.js';
import {consumePotion} from './recovery-potions.js';
import {availableSkillMp} from './mana-runtime.js';
import {companionRoster,companionSupportTargets,COMPANION_SUPPORT} from './companion-runtime.js';
import {enqueueBladeCombo,enqueueSkillHits} from './timed-hits.js';
import {planSkillHits} from './skill-impact-plan.js';
import {skillEligibility,skillMpCost,skillTargets,skillSearchRadius} from './combat-skills.js';
import {splitPartyDrop,partyMasteryMultiplier} from './party-rewards.js';
import {prepareCompanionSave,readCompanionSync} from './companion-save-sync.js';
import {gunzip} from 'node:zlib';
import {promisify} from 'node:util';

const json=(res,code,data)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));return true};
const readJson=async(req,maxBytes=32768)=>{let s='';for await(const c of req){s+=c;if(s.length>maxBytes){const e=Error('요청 크기 초과');e.code=413;throw e}}try{return JSON.parse(s||'{}')}catch{const e=Error('JSON 오류');e.code=400;throw e}};
const unzipCombat=promisify(gunzip);
async function readCombatJson(req,maxBytes){
  const encoding=String(req.headers['content-encoding']||'identity').toLowerCase();
  if(encoding==='identity')return readJson(req,maxBytes);
  if(encoding!=='gzip')throw err('지원하지 않는 압축 형식입니다.',415);
  const chunks=[];let size=0;for await(const c of req){const b=Buffer.isBuffer(c)?c:Buffer.from(c);size+=b.length;if(size>maxBytes)throw err('요청 크기 초과',413);chunks.push(b)}
  let decoded;try{decoded=await unzipCombat(Buffer.concat(chunks),{maxOutputLength:maxBytes})}catch(e){throw err(e.code==='ERR_BUFFER_TOO_LARGE'?'요청 크기 초과':'압축 데이터 오류',e.code==='ERR_BUFFER_TOO_LARGE'?413:400)}
  try{return JSON.parse(decoded.toString('utf8')||'{}')}catch{throw err('JSON 오류',400)}
}
let nextRapidDiagnosticAt=0;
export function pickupRadius(weapon,ownerId,characterId,defs){return (weapon==='test_bow'||defs?.catalog?.weapons?.[weapon]?.group==='bow')&&characterId!=null&&String(ownerId)===String(characterId)?8:1.5}
const cookie=(req,name='smd_session')=>new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie||'')?.[1]||null;
async function user(db,req){const t=cookie(req);if(!t)return null;const r=await db.query('SELECT s.account_id,s.selected_character,a.email FROM smd_sessions s JOIN smd_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (a.banned_until IS NULL OR a.banned_until<now())',[hashToken(t)]);return r.rows[0]||null}
const err=(message,code=400)=>Object.assign(Error(message),{code});
async function character(db,u){if(!u?.selected_character)throw err('캐릭터를 선택하세요.',409);const r=await db.query('SELECT id,name,account_id FROM smd_characters WHERE id=$1 AND account_id=$2',[u.selected_character,u.account_id]);if(!r.rowCount)throw err('캐릭터 세션이 없습니다.',401);return r.rows[0]}
async function partyState(db,c){const r=await db.query(`SELECT p.id,p.leader_character_id,m.character_id,c2.name,pr.online,pr.zone_id,pr.x,pr.y,rt.hp,rt.max_hp,rt.mp,rt.max_mp,rt.combat_state
 FROM smd_world_party_members m JOIN smd_world_parties p ON p.id=m.party_id JOIN smd_characters c2 ON c2.id=m.character_id
 LEFT JOIN smd_character_presence pr ON pr.character_id=m.character_id LEFT JOIN smd_character_runtime rt ON rt.character_id=m.character_id WHERE m.party_id=(SELECT party_id FROM smd_world_party_members WHERE character_id=$1) ORDER BY m.joined_at`,[c.id]);const invites=await db.query(`SELECT i.id,i.party_id,c.name AS from_name FROM smd_world_party_invites i JOIN smd_characters c ON c.id=i.from_character_id WHERE i.to_character_id=$1 AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC`,[c.id]);const members=r.rows.map(x=>({id:x.character_id,name:x.name,leader:String(x.leader_character_id)===String(x.character_id),online:x.online,zoneId:x.zone_id,x:Number(x.x)||0,y:Number(x.y)||0,hp:Number(x.hp)||0,maxHp:Number(x.max_hp)||0,mp:Number(x.mp)||0,maxMp:Number(x.max_mp)||0,combatState:x.combat_state||'idle'}));return {partyId:r.rows[0]?.id||null,selfId:c.id,members,multiplier:partyMasteryMultiplier(members,c.id),invites:invites.rows.map(x=>({id:x.id,partyId:x.party_id,fromName:x.from_name}))}}

function validateSave(s,defs){const maxMonsters=Math.max(500,Math.min(10000,(defs?.spawns?.length||0)+256));
        if(!s||s.format!=='sinmyodam-local'||s.version!==1||!s.s||typeof s.s!=='object'||Array.isArray(s.s)||!s.s.character||typeof s.s.stats!=='object'||typeof s.s.skills!=='object'||typeof s.s.inventory!=='object'||typeof s.s.items!=='object'||!s.s.life?.pos||!Array.isArray(s.monsters)||s.monsters.length>maxMonsters)throw err('캐릭터 저장 데이터 형식이 올바르지 않습니다.');
        if(s.monsters.some(m=>!m||typeof m.id!=='string'||m.id.length>100||!Number.isFinite(Number(m.hp))||!Number.isFinite(Number(m.maxHP))||Number(m.maxHP)<1||Number(m.hp)<0||Number(m.hp)>Number(m.maxHP)))throw err('몬스터 저장 데이터가 올바르지 않습니다.');}

export async function worldApi(req,res,u,db,defs=null,worldServer=null){
  if(!u.pathname.startsWith('/api/world/')&&!u.pathname.startsWith('/api/party'))return false;
  try{
    const expected=process.env.PUBLIC_ORIGIN||`http://localhost:${process.env.PORT||8080}`;
    if(req.method==='POST'&&req.headers.origin&&req.headers.origin!==expected)return json(res,403,{success:false,error:'출처 검증 실패'});
    const isBasic=req.method==='POST'&&u.pathname==='/api/world/combat/basic';
    const requestStarted=Date.now();
    let me,c,basicBody;
    if(isBasic){
      const t=cookie(req);
      // Read the bounded attack payload while verifying the session, without using it until authentication succeeds.
      if(t&&defs?.catalog&&worldServer)basicBody=readCombatJson(req,8*1024*1024).then(value=>({value}),error=>({error}));
      if(t)me=(await db.query(`SELECT s.account_id,s.selected_character,a.email,c.id AS character_id,c.name AS character_name FROM smd_sessions s JOIN smd_accounts a ON a.id=s.account_id LEFT JOIN smd_characters c ON c.id=s.selected_character AND c.account_id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (a.banned_until IS NULL OR a.banned_until<now())`,[hashToken(t)])).rows[0]||null;
      if(!me)return json(res,401,{success:false,error:'로그인이 필요합니다.'});
      if(!me.selected_character)throw err('캐릭터를 선택하세요.',409);
      if(!me.character_id)throw err('캐릭터 세션이 없습니다.',401);
      c={id:me.character_id,name:me.character_name,account_id:me.account_id};
    }else{
      me=await user(db,req);if(!me)return json(res,401,{success:false,error:'로그인이 필요합니다.'});
      c=await character(db,me);
    }
    if(req.method==='POST'&&u.pathname==='/api/world/combat/basic'){
      if(!defs?.catalog||!worldServer)throw err('전투 서버가 준비되지 않았습니다.',503);
      const body=basicBody?await basicBody:{value:await readCombatJson(req,8*1024*1024)};if(body.error)throw body.error;
      const x=body.value,requestId=typeof x.requestId==='string'?x.requestId:'' ,targetId=typeof x.targetId==='string'?x.targetId:'';
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(requestId)||!targetId||targetId.length>100)throw err('공격 요청 정보가 올바르지 않습니다.');
      const bodyReadAt=Date.now();const tx=await db.connect();const poolAt=Date.now();let entity=null,extraEntities=[],result=null;
      try{
        await tx.query('BEGIN');
        const prior=(await tx.query('SELECT result FROM smd_world_combat_requests WHERE character_id=$1 AND request_id=$2',[c.id,requestId])).rows[0];
        if(prior){result=prior.result;await tx.query('COMMIT');return json(res,200,result)}
        if(x.save&&process.env.SMD_COMPANION_SYNC==='1'){validateSave(x.save,defs);x.save=await prepareCompanionSave(tx,c.id,x.save)}
        let saved,state;
        if(x.save&&x.position){
          validateSave(x.save,defs);const p=x.position;if(typeof p.zoneId!=='string'||p.zoneId.length>64||!Number.isFinite(p.x)||!Number.isFinite(p.y))throw err('위치가 올바르지 않습니다.');
          const prepared=(await tx.query(`WITH saved AS (INSERT INTO smd_character_saves(character_id,save_version,save_data,updated_at) VALUES($1,1,$2::jsonb,now()) ON CONFLICT(character_id) DO UPDATE SET save_version=1,save_data=EXCLUDED.save_data,updated_at=now() RETURNING character_id), pos AS (UPDATE smd_character_presence SET zone_id=$3,x=$4,y=$5,direction=$6,updated_at=now() WHERE character_id=$1 AND online=true RETURNING zone_id,x,y) SELECT saved.character_id,pos.zone_id,pos.x,pos.y FROM saved LEFT JOIN pos ON true`,[c.id,JSON.stringify(x.save),p.zoneId,p.x,p.y,Number.isInteger(p.direction)?Math.max(0,Math.min(7,p.direction)):0])).rows[0];
          saved=prepared?.character_id?{save_data:x.save}:null;state=prepared?.zone_id?prepared:null;
        }else{
        if(x.save){validateSave(x.save,defs);await tx.query('INSERT INTO smd_character_saves(character_id,save_version,save_data,updated_at) VALUES($1,1,$2::jsonb,now()) ON CONFLICT(character_id) DO UPDATE SET save_version=1,save_data=EXCLUDED.save_data,updated_at=now()',[c.id,JSON.stringify(x.save)])}
        if(x.position){const p=x.position;if(typeof p.zoneId!=='string'||p.zoneId.length>64||!Number.isFinite(p.x)||!Number.isFinite(p.y))throw err('위치가 올바르지 않습니다.');await tx.query('UPDATE smd_character_presence SET zone_id=$2,x=$3,y=$4,direction=$5,updated_at=now() WHERE character_id=$1 AND online=true',[c.id,p.zoneId,p.x,p.y,Number.isInteger(p.direction)?Math.max(0,Math.min(7,p.direction)):0])}
        saved=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1 FOR UPDATE',[c.id])).rows[0];if(!saved)throw err('캐릭터 저장 데이터를 먼저 동기화하세요.',409);
        state=(await tx.query('SELECT zone_id,x,y FROM smd_character_presence WHERE character_id=$1 AND online=true',[c.id])).rows[0];if(!state)throw err('월드 위치를 확인할 수 없습니다.',409);
        }
        if(!saved)throw err('캐릭터 저장 데이터를 먼저 동기화하세요.',409);if(!state)throw err('월드 위치를 확인할 수 없습니다.',409);
        if(state.zone_id==='village')throw err('마을 안전 구역에서는 공격할 수 없습니다.',409);
        const row=(await tx.query(`SELECT e.zone_id AS "zoneId",e.entity_id AS id,e.monster_id AS "monsterId",e.name,e.x,e.y,e.hp,e.max_hp AS "maxHp",e.death_count AS "deathCount",EXTRACT(EPOCH FROM e.respawn_at)*1000 AS "respawnAt",EXTRACT(EPOCH FROM e.paralyzed_until)*1000 AS "paralyzedUntil",sp.respawn_ms AS "respawnMs",t.max_hp AS "templateMaxHp",t.defense
          FROM smd_world_entities e JOIN smd_world_monster_spawns sp ON sp.zone_id=e.zone_id AND sp.entity_id=e.entity_id JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.entity_id=$2 FOR UPDATE OF e`,[state.zone_id,targetId])).rows[0];
        if(!row){console.warn('Combat target not found in zone',state.zone_id,targetId);throw err('공격 대상을 찾을 수 없습니다.',404)}
        const weapon=defs.catalog.weapons?.[saved.save_data.s?.weapon];if(!weapon)throw err('장착 무기를 확인할 수 없습니다.',409);
        const live=worldServer.combatPosition?.(state.zone_id,targetId);if(live&&Number.isFinite(live.x)&&Number.isFinite(live.y)){row.x=live.x;row.y=live.y}const distance=Math.hypot(Number(state.x)-Number(row.x),Number(state.y)-Number(row.y));if(distance>Number(weapon.range)){worldServer.message?.(c.id,{type:'worldEntities',zoneId:state.zone_id,entities:[{id:targetId,x:Number(row.x),y:Number(row.y)}]});console.warn('Combat range mismatch',state.zone_id,targetId,Math.round(distance*100)/100,Number(weapon.range));throw err('공격 사거리를 벗어났습니다.',409)}
        const calc=calculateBasicDamage(saved.save_data,defs,Math.random,Number(row.defense));if(calc.error)throw err('캐릭터 전투 수치를 확인할 수 없습니다.',409);
        const now=Date.now(),interval=Math.max(1,Number(calc.intervalMs)||1000);
        const cd=await tx.query(`INSERT INTO smd_character_combat_cooldowns(character_id,last_basic_at) VALUES($1,to_timestamp($2/1000.0)) ON CONFLICT(character_id) DO UPDATE SET last_basic_at=EXCLUDED.last_basic_at WHERE smd_character_combat_cooldowns.last_basic_at IS NULL OR smd_character_combat_cooldowns.last_basic_at<=to_timestamp(($2-$3)/1000.0) RETURNING character_id`,[c.id,now,interval]);if(!cd.rows.length)throw err('기본 공격 대기 중입니다.',429);
        let hp=Number(row.hp),maxHp=Number(row.maxHp),deathCount=Number(row.deathCount)||0;
        if(hp<=0){if(Number(row.respawnAt)>now)throw err('대상이 아직 재생성되지 않았습니다.',409);hp=Number(row.templateMaxHp);maxHp=hp}
        let passive=null;
        if(calc.hit){
          const roll=rollWeaponPassive(weapon.group,saved.save_data.s?.skills?.[weapon.training]);
          if(roll){
            const claim=await tx.query(`INSERT INTO smd_character_skill_cooldowns(character_id,skill_id,next_at) VALUES($1,$2,to_timestamp($3/1000.0)) ON CONFLICT(character_id,skill_id) DO UPDATE SET next_at=EXCLUDED.next_at WHERE smd_character_skill_cooldowns.next_at<=to_timestamp($4/1000.0) RETURNING skill_id`,[c.id,roll.id,now+roll.cooldownMs,now]);
            if(claim.rows.length)passive=roll;
          }
        }
        const basicDamage=calc.hit?calc.damage:0;
        const baseDamage=passive?.id==='bow_weakness'?Math.round(basicDamage*passive.multiplier):basicDamage,damageMap=new Map([[String(row.id),baseDamage]]),entityMap=new Map([[String(row.id),{...row,hp,maxHp,deathCount}]]),procIds=[],timedSkillIds=[],procVisuals=[];let timedUntil=0,spirit=null,chargeResult=null,chargeSkillHits=0,bellState=null,bellBonus=0;
        if(weapon.group==='bell'){
          bellState=(await tx.query(`INSERT INTO smd_character_bell_charge(character_id) VALUES($1) ON CONFLICT(character_id) DO UPDATE SET charge=smd_character_bell_charge.charge RETURNING charge,active_until_ms AS "activeUntil",cooldown_until_ms AS "cooldownUntil"`,[c.id])).rows[0];
          bellBonus=resolveBellCharge(bellState,saved.save_data.s?.skills?.[weapon.training],false,0,now).bonus;
        }
        if(calc.hit){
          const savedData=saved.save_data,sv=savedData.s||{},derived=deriveCombatStats(savedData,defs,now),active=new Set(sv.slots?.active||[]),learned=sv.learned||{},rules=defs.procRules||{};
          let remainingMp=availableSkillMp(Number(sv.mp),worldServer.combatActor?.(c.id)?.mp,derived.mp);const remainingMaterials={...(sv.inventory||{})};
          if(passive?.id==='fan_spirit'&&hp>baseDamage){const {count,multiplier,cooldownMs}=passive,perSpiritDamage=Math.max(1,Math.round(baseDamage*multiplier)),jobs=Array.from({length:count},(_,i)=>({index:i+1,damage:perSpiritDamage,dueAt:now+1600+i*65}));await enqueueSkillHits(tx,{characterId:c.id,requestId,zoneId:row.zoneId,targetId:row.id,deathCount,skillId:'fan_spirit',jobs});timedUntil=Math.max(timedUntil,...jobs.map(j=>j.dueAt));spirit={count,perSpiritDamage,multiplier,cooldownMs,caster:{x:Number(state.x),y:Number(state.y)},target:{x:Number(row.x),y:Number(row.y)},eventId:String(c.id)+':'+requestId+':fan_spirit'}}
          for(const group of ['attack','support']){
            const candidates=(defs.catalog.skills||[]).filter(k=>skillEligibility(k,rules[k.id],{s:{...sv,inventory:remainingMaterials}},defs,derived,weapon,group,now,distance,remainingMp));
            if(group==='attack'&&weapon.group==='bow'&&active.has('rapid_arrows')&&now>=nextRapidDiagnosticAt){nextRapidDiagnosticAt=now+10000;const rapid=defs.catalog.skills?.find(k=>k.id==='rapid_arrows');console.info('archer rapid eligibility',JSON.stringify({defined:!!rapid,rule:!!rules.rapid_arrows,effect:rapid?.effect,learned:!!learned.rapid_arrows,mastery:Number(learned.rapid_arrows?.value)||0,enabled:sv.proc138?.enabled?.rapid_arrows!==false,pending:!!sv.pending,eligible:candidates.some(k=>k.id==='rapid_arrows')}))}
            const ids=candidates.map(k=>k.id),cooldowns=ids.length?(await tx.query('SELECT skill_id AS id,next_at AS "nextAt" FROM smd_character_skill_cooldowns WHERE character_id=$1 AND skill_id=ANY($2::text[])',[c.id,ids])).rows:[],cooldownMap=new Map(cooldowns.map(z=>[z.id,new Date(z.nextAt).getTime()]));
            const ready=candidates.filter(k=>{const p=rules[k.id],m=Number(learned[k.id]?.value)||0,rate=Math.max(0,Math.min(.95,p.initial+(p.max-p.initial)*m/100)),probability=['rapid_arrows','focus','piercing_arrow','swift','meteor_arrows'].includes(k.id)?Math.min(.25,rate*(1+(derived.b.procRateV32||0))):1-Math.pow(1-Math.min(.95,rate*(1+(derived.b.procRateV32||0))),Math.max(.1,calc.intervalMs/1000));return (cooldownMap.get(k.id)||0)<=now&&Math.random()<Math.min(.95,probability+bellBonus)});
            if(!ready.length)continue;const skill=ready[Math.floor(Math.random()*ready.length)],p=rules[skill.id];
            if(group==='attack'){
              let targets=skillTargets(skill,state,entityMap.get(String(row.id)),[]);
              if(skill.target!=='single'){
                const nearby=(await tx.query(`SELECT e.zone_id AS "zoneId",e.entity_id AS id,e.monster_id AS "monsterId",e.name,e.x,e.y,e.hp,e.max_hp AS "maxHp",e.death_count AS "deathCount",EXTRACT(EPOCH FROM e.respawn_at)*1000 AS "respawnAt",EXTRACT(EPOCH FROM e.paralyzed_until)*1000 AS "paralyzedUntil",sp.respawn_ms AS "respawnMs",t.defense FROM smd_world_entities e JOIN smd_world_monster_spawns sp ON sp.zone_id=e.zone_id AND sp.entity_id=e.entity_id JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.hp>0 AND sqrt(power(e.x-$2,2)+power(e.y-$3,2))<=$4 ORDER BY sqrt(power(e.x-$2,2)+power(e.y-$3,2)) LIMIT 120 FOR UPDATE OF e`,[row.zoneId,state.x,state.y,skillSearchRadius(skill)])).rows;
                targets=skillTargets(skill,state,entityMap.get(String(row.id)),nearby.map(v=>{const live=worldServer.combatPosition?.(row.zoneId,v.id);return live&&Number.isFinite(live.x)&&Number.isFinite(live.y)?{...v,x:live.x,y:live.y}:v}));
              }
              if(!targets.length)continue;let landed=false;for(const target of targets){const id=String(target.id),current=entityMap.get(id)||target,effect=calculateProcDamage(savedData,skill,defs,Number(current.defense));if(effect.error)continue;if(effect.damage>0)landed=true;const jobs=planSkillHits(skill,effect,Number(learned[skill.id]?.value)||0,Math.hypot(Number(current.x)-Number(state.x),Number(current.y)-Number(state.y)),defs,now);if(jobs.length){const paralysisMs=skill.id==='lightning'&&rollParalysis(Number(learned[skill.id]?.value)||0).paralyzed?Number(skill.paralysis?.durationMs)||2000:0;await enqueueSkillHits(tx,{characterId:c.id,requestId,zoneId:row.zoneId,targetId:id,deathCount:Number(current.deathCount)||0,skillId:skill.id,jobs,paralysisMs});timedUntil=Math.max(timedUntil,...jobs.map(j=>j.dueAt));}entityMap.set(id,current)}timedSkillIds.push(skill.id);if(landed)chargeSkillHits++;
            }else{sv.effects??={};const amount=skill.id==='cleanse'?.10+.08*Math.max(0,Math.min(100,Number(learned[skill.id]?.value)||0))/100:Number(skill.amount),effect={amount,source34:skill.id,until:now+Math.max(1000,Math.min(120000,Number(skill.durationMs)||1000))};sv.effects[skill.effectKey]=effect;if(skill.id==='cleanse')sv.effects.magicAttack={...effect};savedData.s=sv}
            remainingMp-=skillMpCost(skill,derived);for(const [id,count] of Object.entries(skill.materials||{}))remainingMaterials[id]-=count;
            procIds.push(skill.id);procVisuals.push({id:skill.id,phase:'start',at:now,eventId:String(c.id)+':'+requestId+':'+skill.id,caster:{x:Number(state.x),y:Number(state.y)},target:skill.effect==='buff'?{x:Number(state.x),y:Number(state.y)}:{x:Number(row.x),y:Number(row.y)}});if(skill.id==='rapid_arrows')console.info('archer rapid confirmed',JSON.stringify({hits:Number(skill.hits)||1,damage:damageMap.get(String(row.id))||0}));await tx.query('INSERT INTO smd_character_skill_cooldowns(character_id,skill_id,next_at) VALUES($1,$2,to_timestamp($3/1000.0)) ON CONFLICT(character_id,skill_id) DO UPDATE SET next_at=EXCLUDED.next_at',[c.id,skill.id,now+Math.round(Number(p.cooldownMs)*(1-derived.cooldownReduction/100)*(1-(derived.b.procCooldownV32||0)))]);
          }
          if(procIds.some(id=>rules[id]?.group==='support'))await tx.query('UPDATE smd_character_saves SET save_data=$2::jsonb,updated_at=now() WHERE character_id=$1',[c.id,JSON.stringify(savedData)]);
        }
        if(weapon.group==='blade'||weapon.group==='spear'){
          const gauge=(await tx.query(`INSERT INTO smd_character_weapon_charge(character_id,weapon_group,charge) VALUES($1,$2,0) ON CONFLICT(character_id,weapon_group) DO UPDATE SET charge=smd_character_weapon_charge.charge RETURNING charge`,[c.id,weapon.group])).rows[0];
          chargeResult=resolveChargedWeapon(weapon.group,gauge?.charge,saved.save_data.s?.skills?.[weapon.training],basicDamage,chargeSkillHits);
          if(chargeResult){
            // Spear resolves immediately; sword commits the remaining hits to the durable timed queue.
            if(chargeResult.activation?.id==='pacheon_ilseomchang'){damageMap.set(String(row.id),(damageMap.get(String(row.id))||0)+chargeResult.extraDamage);chargeResult.visual={id:'pacheon_ilseomchang',phase:'start',eventId:String(c.id)+':'+requestId+':pacheon',at:now,zoneId:String(row.zoneId),targetId:String(row.id),sourceCharacterId:String(c.id),caster:{x:Number(state.x),y:Number(state.y)},target:{x:Number(row.x),y:Number(row.y)}};}
            if(chargeResult.activation?.id==='blade_combo'){
              if(hp>(damageMap.get(String(row.id))||0)){
                await enqueueBladeCombo(tx,{characterId:c.id,requestId,zoneId:row.zoneId,targetId:row.id,deathCount,activation:chargeResult.activation,now});
                const extraWait=Math.max(0,(chargeResult.activation.count-1)*chargeResult.activation.intervalMs+80-interval);
                if(extraWait)await tx.query('UPDATE smd_character_combat_cooldowns SET last_basic_at=to_timestamp($2/1000.0) WHERE character_id=$1',[c.id,now+extraWait]);
              }
            }
          }
        }
        if(bellState){
          chargeResult=resolveBellCharge(bellState,saved.save_data.s?.skills?.[weapon.training],calc.hit,chargeSkillHits,now);
          // Persist bell charge together with the combat result below.
        }
        const targetUpdates=[];
        for(const [id,target] of entityMap){const previous=Number(target.hp),nextHp=Math.max(0,previous-(damageMap.get(id)||0));let nextDeathCount=Number(target.deathCount)||0,nextRespawnAt=null;if(nextHp===0&&previous>0){nextDeathCount++;nextRespawnAt=now+Math.max(5000,Math.min(120000,Number(target.respawnMs)||15000))}const update={id:target.id,zoneId:target.zoneId,monsterId:target.monsterId,name:target.name,x:Number(target.x),y:Number(target.y),hp:nextHp,maxHp:Number(target.maxHp)||Number(target.templateMaxHp)||previous,deathCount:nextDeathCount,respawnAt:nextRespawnAt,paralyzedUntil:target.paralyzedUntil||null,damage:previous-nextHp,sourceCharacterId:String(c.id),lifeStealRatio:deriveCombatStats(saved.save_data,defs,now).b.lifeStealV31||0};targetUpdates.push(update);if(id===String(row.id))entity=update;else extraEntities.push(update)}
        result={success:true,requestId,targetId:row.id,zoneId:row.zoneId,monsterId:row.monsterId,damage:targetUpdates.find(v=>String(v.id)===String(row.id))?.damage||0,hp:entity?.hp,maxHp:entity?.maxHp,deathCount:entity?.deathCount,respawnAt:entity?.respawnAt,crit:calc.crit,hit:calc.hit,basicHit:calc.hit,basicCrit:calc.crit,basicDamage:baseDamage,basicAppliedDamage:Math.max(0,Math.min(hp,baseDamage)),basicSkillId:weapon.basicId,basicWeaponGroup:weapon.group,procIds,procVisuals,timedSkillIds,timedUntil,spirit,weaponCharge:chargeResult,weakness:passive?.id==='bow_weakness'?{id:'bow_weakness',eventId:String(c.id)+':'+requestId,zoneId:String(row.zoneId),targetId:String(row.id),target:{x:Number(entity.x),y:Number(entity.y)},deathCount:entity.deathCount,at:now,multiplier:passive.multiplier,cooldownMs:passive.cooldownMs}:null,targetUpdates};
        await tx.query(`WITH charge_write AS (UPDATE smd_character_weapon_charge SET charge=$6 WHERE character_id=$1 AND weapon_group=$5), bell_write AS (UPDATE smd_character_bell_charge SET charge=$7,active_until_ms=$8,cooldown_until_ms=$9 WHERE character_id=$1 AND $10::boolean), changed AS (UPDATE smd_world_entities e SET hp=v.hp,max_hp=v."maxHp",death_count=v."deathCount",respawn_at=to_timestamp(v."respawnAt"/1000.0),paralyzed_until=to_timestamp(v."paralyzedUntil"/1000.0),updated_at=now() FROM jsonb_to_recordset($4::jsonb) AS v(id text,"zoneId" text,hp double precision,"maxHp" double precision,"deathCount" integer,"respawnAt" double precision,"paralyzedUntil" double precision) WHERE e.zone_id=v."zoneId" AND e.entity_id=v.id RETURNING e.entity_id) INSERT INTO smd_world_combat_requests(character_id,request_id,result) VALUES($1,$2,$3::jsonb)`,[c.id,requestId,JSON.stringify(result),JSON.stringify(targetUpdates),['blade','spear'].includes(weapon.group)&&chargeResult?weapon.group:null,['blade','spear'].includes(weapon.group)&&chargeResult?chargeResult.charge:null,bellState?chargeResult.charge:null,bellState?chargeResult.activeUntil:null,bellState?chargeResult.cooldownUntil:null,!!bellState]);
        await tx.query('COMMIT');
      }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
      try{if(result.weaponCharge?.activation?.id==='blade_combo'||result.timedUntil)worldServer.wakeTimedHits?.(Math.max(1500,(result.timedUntil||0)-Date.now()+1000));if(entity)worldServer.publishEntity(entity);for(const e of extraEntities)worldServer.publishEntity(e);for(const visual of result.procVisuals||[])if(['wind_blade','fire_talisman','lightning','whirlwind','thunder_seal'].includes(visual.id))worldServer.publishCombatEvent?.(result.zoneId,{...visual,serverConfirmed:true,sourceCharacterId:String(c.id)});if(result.weakness)worldServer.publishCombatEvent?.(result.zoneId,{...result.weakness,phase:'impact'});if(result.weaponCharge?.visual)worldServer.publishCombatEvent?.(result.zoneId,result.weaponCharge.visual);if(result.spirit&&entity)worldServer.publishCombatEvent?.(result.zoneId,{id:'fan_spirit',phase:'start',at:Date.now(),target:{x:entity.x,y:entity.y},count:result.spirit.count,eventId:result.spirit.eventId,perSpiritDamage:result.spirit.perSpiritDamage,caster:result.spirit.caster,sourceCharacterId:c.id})}catch(e){console.error('Committed combat broadcast failed',e)}const elapsed=Date.now()-requestStarted;if(elapsed>=150)console.info('combat latency',JSON.stringify({totalMs:elapsed,authAndBodyMs:bodyReadAt-requestStarted,poolWaitMs:poolAt-bodyReadAt,transactionAndBroadcastMs:Date.now()-poolAt}));return json(res,200,result);
    }
    if(req.method==='GET'&&u.pathname==='/api/world/combat/weapon-charge'){
      const rows=(await db.query(`SELECT weapon_group AS "group",charge,0::bigint AS "activeUntil",0::bigint AS "cooldownUntil" FROM smd_character_weapon_charge WHERE character_id=$1 UNION ALL SELECT 'bell',charge,active_until_ms,cooldown_until_ms FROM smd_character_bell_charge WHERE character_id=$1`,[c.id])).rows;
      return json(res,200,{success:true,serverNow:Date.now(),charges:rows.map(r=>({group:r.group,charge:Number(r.charge),activeUntil:Number(r.activeUntil),cooldownUntil:Number(r.cooldownUntil)}))});
    }
    if(req.method==='POST'&&u.pathname==='/api/world/combat/potion'){
      if(!defs?.balance||!worldServer?.withPlayerRecovery)throw err('회복 서버가 준비되지 않았습니다.',503);
      const request=await readJson(req);
      const result=await worldServer.withPlayerRecovery(c.id,live=>consumePotion(db,defs,c.id,request,live));
      return json(res,200,result);
    }
    if(req.method==='POST'&&u.pathname==='/api/world/combat/revive'){
      if(!defs?.balance)throw err('전투 서버가 준비되지 않았습니다.',503);
      const operation=async(liveState=null)=>{const tx=await db.connect();let revived=null;
      try{await tx.query('BEGIN');const row=(await tx.query('SELECT hp,max_hp AS "maxHp" FROM smd_character_runtime WHERE character_id=$1 FOR UPDATE',[c.id])).rows[0];if(!row)throw err('서버 생명력 기록이 없습니다.',409);const liveHp=liveState?.hp;if((Number.isFinite(liveHp)?liveHp:Number(row.hp))>0){await tx.query('COMMIT');return {success:true,hp:Number.isFinite(liveHp)?liveHp:Number(row.hp),maxHp:Number(liveState?.maxHp)||Number(row.maxHp),alreadyAlive:true}}const saved=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1',[c.id])).rows[0]?.save_data,maxHp=derivePlayerMaxHp(saved,defs)||Number(row.maxHp);await tx.query("UPDATE smd_character_runtime SET hp=$2,max_hp=$3,combat_state='idle',target_id=NULL,updated_at=now() WHERE character_id=$1",[c.id,maxHp,maxHp]);await tx.query('COMMIT');revived={success:true,hp:maxHp,maxHp}}catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}return revived};const revived=worldServer?.withPlayerRevival?await worldServer.withPlayerRevival(c.id,operation):await operation();
      // The requesting client must execute the original village-return action before applying restored HP.
      return json(res,200,revived)
    }
    if(req.method==='GET'&&u.pathname==='/api/world/companions'){
      const saved=(await db.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1',[c.id])).rows[0]?.save_data;
      if(!defs?.companions||!saved)return json(res,409,{success:false,error:'동행 데이터를 확인할 수 없습니다.'});
      const now=Date.now(),roster=companionRoster(saved,defs,now),support=Object.entries(COMPANION_SUPPORT).map(([id,cfg])=>({id,name:cfg.name,targets:companionSupportTargets(saved,defs,id,now)}));
      return json(res,200,{success:true,roster,support});
    }
    if(req.method==='GET'&&u.pathname==='/api/world/companion-sync'){
      if(process.env.SMD_COMPANION_SYNC!=='1')return json(res,200,{success:true,enabled:false});
      const tx=await db.connect();try{await tx.query('BEGIN');const result=await readCompanionSync(tx,c.id,u.searchParams.get('after'));await tx.query('COMMIT');return json(res,200,{...result,enabled:true})}catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
    }
    if(u.pathname==='/api/world/save'){
      if(req.method==='GET'){
        const r=await db.query('SELECT save_data AS save,save_version AS version,updated_at AS "updatedAt" FROM smd_character_saves WHERE character_id=$1',[c.id]);
        return json(res,200,{success:true,save:r.rows[0]?.save??null,version:r.rows[0]?.version??null,updatedAt:r.rows[0]?.updatedAt??null});
      }
      if(req.method==='PUT'){
        const x=await readJson(req,8*1024*1024),s=x.save;validateSave(s,defs);
        if(process.env.SMD_COMPANION_SYNC==='1'){const tx=await db.connect();try{await tx.query('BEGIN');const prepared=await prepareCompanionSave(tx,c.id,s);const result=await tx.query('INSERT INTO smd_character_saves(character_id,save_version,save_data,updated_at) VALUES($1,1,$2::jsonb,now()) ON CONFLICT(character_id) DO UPDATE SET save_version=1,save_data=EXCLUDED.save_data,updated_at=now() RETURNING updated_at AS "updatedAt"',[c.id,JSON.stringify(prepared)]);await tx.query('COMMIT');return json(res,200,{success:true,updatedAt:result.rows[0]?.updatedAt??null})}catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}}
        const r=await db.query('INSERT INTO smd_character_saves(character_id,save_version,save_data,updated_at) VALUES($1,1,$2::jsonb,now()) ON CONFLICT(character_id) DO UPDATE SET save_version=1,save_data=EXCLUDED.save_data,updated_at=now() RETURNING updated_at AS "updatedAt"',[c.id,JSON.stringify(s)]);
        return json(res,200,{success:true,updatedAt:r.rows[0]?.updatedAt??null});
      }
    }
    if(req.method==='GET'&&u.pathname==='/api/world/presence'){
      const r=await db.query('SELECT character_id AS "characterId",account_id AS "playerId",zone_id AS "zoneId",x,y,direction,online,updated_at AS "updatedAt" FROM smd_character_presence WHERE character_id=$1',[c.id]);return json(res,200,{success:true,presence:r.rows[0]||{characterId:c.id,playerId:c.account_id,zoneId:'field',x:0,y:0,direction:0,online:false}})
    }
    if(req.method==='POST'&&u.pathname==='/api/world/presence'){
      const x=await readJson(req),zone=typeof x.zoneId==='string'?x.zoneId.slice(0,64):'field',px=Number(x.x),py=Number(x.y),dir=Number.isInteger(x.direction)?Math.max(0,Math.min(7,x.direction)):0;if(!Number.isFinite(px)||!Number.isFinite(py))throw err('위치가 올바르지 않습니다.');
      await db.query(`INSERT INTO smd_character_presence(character_id,account_id,zone_id,x,y,direction,online,connected_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,COALESCE((SELECT connected_at FROM smd_character_presence WHERE character_id=$1),now()),now()) ON CONFLICT(character_id) DO UPDATE SET zone_id=EXCLUDED.zone_id,x=EXCLUDED.x,y=EXCLUDED.y,direction=EXCLUDED.direction,online=true,updated_at=now()`,[c.id,c.account_id,zone,px,py,dir,true]);return json(res,200,{success:true,playerId:c.account_id,characterId:c.id,zoneId:zone,x:px,y:py,direction:dir})
    }
    if(req.method==='POST'&&u.pathname==='/api/world/drops'){
      const x=await readJson(req),zone=typeof x.zoneId==='string'?x.zoneId.slice(0,64):'field',itemKey=typeof x.itemKey==='string'?x.itemKey.slice(0,80):'',quantity=Number(x.quantity),px=Number(x.x),py=Number(x.y);
      if(!itemKey||!Number.isSafeInteger(quantity)||quantity<1||quantity>9999||!Number.isFinite(px)||!Number.isFinite(py))throw err('드롭 정보가 올바르지 않습니다.');
      const party=(await db.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[c.id])).rows[0]?.party_id||null;
      const r=await db.query(`INSERT INTO smd_world_drops(zone_id,item_key,quantity,x,y,owner_character_id,owner_party_id,priority_until) VALUES($1,$2,$3,$4,$5,$6,$7,now()+interval '60 seconds') RETURNING id,item_key AS "itemKey",quantity,x,y,priority_until AS "priorityUntil"`,[zone,itemKey,quantity,px,py,c.id,party]);
      return json(res,201,{success:true,item:r.rows[0]});
    }
    if(req.method==='GET'&&u.pathname==='/api/world/drops'){
      const zone=(u.searchParams.get('zoneId')||'field').slice(0,64);const r=await db.query(`SELECT id,item_key AS "itemKey",quantity,x,y,owner_character_id AS "ownerCharacterId",owner_party_id AS "ownerPartyId",priority_until AS "priorityUntil" FROM smd_world_drops WHERE zone_id=$1 AND picked_at IS NULL ORDER BY created_at LIMIT 200`,[zone]);return json(res,200,{success:true,items:r.rows})
    }
    const pickup=u.pathname.match(/^\/api\/world\/drops\/([0-9a-f-]{36})\/pickup$/);
    if(req.method==='POST'&&pickup){
      const id=pickup[1],px=await db.connect();let result;
      try{
        await px.query('BEGIN');
        const d=(await px.query('SELECT * FROM smd_world_drops WHERE id=$1 FOR UPDATE',[id])).rows[0];
        if(!d)throw err('아이템이 없습니다.',404);
        if(d.picked_at)throw err('이미 다른 이용자가 습득했습니다.',409);
        if(d.companion_reward_kind)throw err('동행 보상 전용 습득 경로 준비 중입니다.',409);
        const pres=(await px.query(`SELECT p.zone_id,p.x,p.y,r.hp,s.save_data->'s'->>'weapon' AS weapon FROM smd_character_presence p JOIN smd_character_runtime r ON r.character_id=p.character_id LEFT JOIN smd_character_saves s ON s.character_id=p.character_id WHERE p.character_id=$1`,[c.id])).rows[0];
        const radius=pickupRadius(pres?.weapon,d.owner_character_id,c.id,defs);
        if(!pres||!(Number(pres.hp)>0)||pres.zone_id!==d.zone_id||Math.hypot(pres.x-d.x,pres.y-d.y)>radius)throw err('아이템에 더 가까이 이동하세요.',409);
        let party=null,receivers=[String(c.id)];
        if(d.owner_party_id){
          // Lock only this party's distribution cursor; no lock on combat.
          party=(await px.query('SELECT id,loot_cursor FROM smd_world_parties WHERE id=$1 FOR UPDATE',[d.owner_party_id])).rows[0];
          if(party){
            const all=(await px.query(`SELECT m.character_id,p.online,p.zone_id,p.x,p.y,r.hp FROM smd_world_party_members m LEFT JOIN smd_character_presence p ON p.character_id=m.character_id LEFT JOIN smd_character_runtime r ON r.character_id=m.character_id WHERE m.party_id=$1 ORDER BY m.joined_at,m.character_id`,[party.id])).rows;
            const eligible=all.filter(x=>x.online&&x.zone_id===d.zone_id&&Number(x.hp)>0&&Math.hypot(Number(x.x)-d.x,Number(x.y)-d.y)<=12).map(x=>String(x.character_id));
            if(all.some(x=>String(x.character_id)===String(d.owner_character_id))&&eligible.includes(String(c.id)))receivers=eligible.slice(0,2);
            else party=null;
          }
        }
        if(d.priority_until&&new Date(d.priority_until)>new Date()&&String(d.owner_character_id)!==String(c.id)&&!party)throw err('아직 다른 이용자의 드롭 우선권입니다.',409);
        const {shares,nextCursor}=splitPartyDrop(Number(d.quantity),receivers,party?.loot_cursor||0);
        // Acquire recipient locks in stable order, check each bag before writing.
        await px.query('SELECT id FROM smd_characters WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',[shares.map(v=>v.characterId)]);
        for(const share of shares){
          const inv=(await px.query('SELECT COALESCE(sum(quantity),0)::int AS total,count(*) FILTER (WHERE quantity>0)::int AS kinds,COALESCE(max(quantity) FILTER (WHERE item_key=$2),0)::int AS existing FROM smd_character_inventory WHERE character_id=$1',[share.characterId,d.item_key])).rows[0];
          if(Number(inv.total)+share.quantity>9999||(!Number(inv.existing)&&Number(inv.kinds)>=100))throw err('분배받을 파티원의 인벤토리가 가득 찼습니다.',409);
        }
        for(const share of shares)await px.query('INSERT INTO smd_character_inventory(character_id,item_key,quantity) VALUES($1,$2,$3) ON CONFLICT(character_id,item_key) DO UPDATE SET quantity=smd_character_inventory.quantity+EXCLUDED.quantity,updated_at=now()',[share.characterId,d.item_key,share.quantity]);
        if(party&&receivers.length===2)await px.query('UPDATE smd_world_parties SET loot_cursor=$2 WHERE id=$1',[party.id,nextCursor]);
        await px.query('UPDATE smd_world_drops SET picked_by=$1,picked_at=now() WHERE id=$2',[c.id,id]);await px.query('COMMIT');
        result={success:true,dropId:id,itemKey:d.item_key,quantity:d.quantity,receivers:shares};
      }catch(e){await px.query('ROLLBACK');throw e}finally{px.release()}
      for(const share of result.receivers)if(String(share.characterId)!==String(c.id))try{worldServer?.message(share.characterId,{type:'partyLootReceived',dropId:result.dropId,itemKey:result.itemKey,quantity:share.quantity})}catch{}
      return json(res,200,result);
    }
    if(req.method==='GET'&&u.pathname==='/api/party')return json(res,200,await partyState(db,c));
    if(req.method==='POST'&&['/api/party/invite','/api/party/accept','/api/party/decline','/api/party/leave'].includes(u.pathname)){
      const x=await readJson(req),action=u.pathname.split('/').pop(),tx=await db.connect(),affected=new Set([String(c.id)]);
      try{
        await tx.query('BEGIN');
        // Serialize only membership mutations, not combat or movement queries.
        await tx.query('SELECT pg_advisory_xact_lock(482091,2)');
        const membership=async id=>(await tx.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[id])).rows[0]?.party_id;
        const members=async id=>(await tx.query('SELECT character_id FROM smd_world_party_members WHERE party_id=$1 ORDER BY joined_at,character_id',[id])).rows.map(r=>String(r.character_id));
        let p=await membership(c.id);
        if(action==='invite'){
          const name=typeof x.name==='string'?x.name.trim():'';
          if(!name||name.length>64)throw err('캐릭터 이름을 입력하세요.');
          const target=(await tx.query('SELECT id FROM smd_characters WHERE lower(name)=lower($1)',[name])).rows[0];
          if(!target||String(target.id)===String(c.id))throw err('초대할 캐릭터를 찾을 수 없습니다.',404);
          if(await membership(target.id))throw err('이미 파티에 가입한 캐릭터입니다.',409);
          if(!p){p=(await tx.query('INSERT INTO smd_world_parties(leader_character_id) VALUES($1) RETURNING id',[c.id])).rows[0].id;await tx.query('INSERT INTO smd_world_party_members(party_id,character_id) VALUES($1,$2)',[p,c.id])}
          if((await members(p)).length>=2)throw err('파티 정원이 찼습니다.',409);
          const prior=(await tx.query('SELECT id FROM smd_world_party_invites WHERE party_id=$1 AND to_character_id=$2 AND accepted_at IS NULL AND expires_at>now()',[p,target.id])).rows[0];
          if(!prior)await tx.query('INSERT INTO smd_world_party_invites(party_id,from_character_id,to_character_id) VALUES($1,$2,$3)',[p,c.id,target.id]);
          affected.add(String(target.id));
        }else if(action==='accept'||action==='decline'){
          if(typeof x.id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.id))throw err('유효한 초대가 없습니다.',404);
          const i=(await tx.query('SELECT * FROM smd_world_party_invites WHERE id=$1 AND to_character_id=$2 AND accepted_at IS NULL AND expires_at>now() FOR UPDATE',[x.id,c.id])).rows[0];
          if(!i)throw err('유효한 초대가 없습니다.',404);
          if(action==='accept'){
            if(p)throw err('이미 파티에 가입했습니다.',409);
            const list=await members(i.party_id);
            if(!list.includes(String(i.from_character_id)))throw err('초대한 캐릭터가 파티를 떠났습니다.',409);
            if(list.length>=2)throw err('파티 정원이 찼습니다.',409);
            await tx.query('INSERT INTO smd_world_party_members(party_id,character_id) VALUES($1,$2)',[i.party_id,c.id]);
            await tx.query('UPDATE smd_world_party_invites SET accepted_at=now() WHERE accepted_at IS NULL AND (party_id=$1 OR to_character_id=$2)',[i.party_id,c.id]);
            list.forEach(id=>affected.add(id));
          }else await tx.query('UPDATE smd_world_party_invites SET accepted_at=now() WHERE id=$1',[i.id]);
          affected.add(String(i.from_character_id));
        }else if(p){
          const list=await members(p);list.forEach(id=>affected.add(id));
          await tx.query('UPDATE smd_world_party_invites SET accepted_at=now() WHERE party_id=$1 AND from_character_id=$2 AND accepted_at IS NULL',[p,c.id]);
          await tx.query('DELETE FROM smd_world_party_members WHERE character_id=$1',[c.id]);
          const rest=list.filter(id=>id!==String(c.id));
          if(!rest.length)await tx.query('DELETE FROM smd_world_parties WHERE id=$1',[p]);
          else await tx.query('UPDATE smd_world_parties SET leader_character_id=$2 WHERE id=$1',[p,rest[0]]);
        }
        await tx.query('COMMIT');
      }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
      for(const id of affected)try{worldServer?.message(id,{type:'partyChanged'})}catch{}
      return json(res,200,await partyState(db,c));
    }
    console.warn('Unmatched world API',req.method,u.pathname.slice(0,160));json(res,404,{success:false,error:'월드 API를 찾을 수 없습니다.'});return true;
  }catch(e){const code=Number.isInteger(e.code)?e.code:500;if(u.pathname==='/api/world/save'||u.pathname==='/api/world/combat/basic'){if(code!==429)console.warn('World request rejected',req.method,u.pathname,code,code<500?e.message:(e.stack||e.code||e.name))}json(res,code,{success:false,error:code<500?e.message:'월드 API 오류',...(e.companionSync?{companionSync:true}:{})});return true}
}
