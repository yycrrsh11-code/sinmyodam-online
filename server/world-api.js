import {hashToken,cookieToken} from '../auth/session.js';
import {calculateBasicDamage,calculateProcDamage,mitigateBasicDamage,rollParalysis} from './combat-basic.js';
import {derivePlayerMaxHp} from './combat-runtime.js';

const json=(res,code,data)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data))};
const readJson=async(req,maxBytes=32768)=>{let s='';for await(const c of req){s+=c;if(s.length>maxBytes){const e=Error('요청 크기 초과');e.code=413;throw e}}try{return JSON.parse(s||'{}')}catch{const e=Error('JSON 오류');e.code=400;throw e}};
const cookie=(req,name='smd_session')=>new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie||'')?.[1]||null;
async function user(db,req){const t=cookie(req);if(!t)return null;const r=await db.query('SELECT s.account_id,s.selected_character,a.email FROM smd_sessions s JOIN smd_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (a.banned_until IS NULL OR a.banned_until<now())',[hashToken(t)]);return r.rows[0]||null}
const err=(message,code=400)=>Object.assign(Error(message),{code});
async function character(db,u){if(!u?.selected_character)throw err('캐릭터를 선택하세요.',409);const r=await db.query('SELECT id,name,account_id FROM smd_characters WHERE id=$1 AND account_id=$2',[u.selected_character,u.account_id]);if(!r.rowCount)throw err('캐릭터 세션이 없습니다.',401);return r.rows[0]}
async function partyState(db,c){const r=await db.query(`SELECT p.id,p.leader_character_id,m.character_id,c2.name,pr.online,pr.zone_id,pr.x,pr.y,rt.hp,rt.max_hp,rt.mp,rt.max_mp,rt.combat_state
 FROM smd_world_party_members m JOIN smd_world_parties p ON p.id=m.party_id JOIN smd_characters c2 ON c2.id=m.character_id
 LEFT JOIN smd_character_presence pr ON pr.character_id=m.character_id LEFT JOIN smd_character_runtime rt ON rt.character_id=m.character_id WHERE m.party_id=(SELECT party_id FROM smd_world_party_members WHERE character_id=$1) ORDER BY m.joined_at`,[c.id]);const invites=await db.query(`SELECT i.id,i.party_id,c.name AS from_name FROM smd_world_party_invites i JOIN smd_characters c ON c.id=i.from_character_id WHERE i.to_character_id=$1 AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC`,[c.id]);return {partyId:r.rows[0]?.id||null,selfId:c.id,members:r.rows.map(x=>({id:x.character_id,name:x.name,leader:String(x.leader_character_id)===String(x.character_id),online:x.online,zoneId:x.zone_id,x:Number(x.x)||0,y:Number(x.y)||0,hp:Number(x.hp)||0,maxHp:Number(x.max_hp)||0,mp:Number(x.mp)||0,maxMp:Number(x.max_mp)||0,combatState:x.combat_state||'idle'})),invites:invites.rows.map(x=>({id:x.id,partyId:x.party_id,fromName:x.from_name}))}}

export async function worldApi(req,res,u,db,defs=null,worldServer=null){
  if(!u.pathname.startsWith('/api/world/')&&!u.pathname.startsWith('/api/party'))return false;
  try{
    const expected=process.env.PUBLIC_ORIGIN||`http://localhost:${process.env.PORT||8080}`;
    if(req.method==='POST'&&req.headers.origin&&req.headers.origin!==expected)return json(res,403,{success:false,error:'출처 검증 실패'});
    const me=await user(db,req);if(!me){json(res,401,{success:false,error:'로그인이 필요합니다.'});return true}
    const c=await character(db,me);
    if(req.method==='POST'&&u.pathname==='/api/world/combat/basic'){
      if(!defs?.catalog||!worldServer)throw err('전투 서버가 준비되지 않았습니다.',503);
      const x=await readJson(req),requestId=typeof x.requestId==='string'?x.requestId:'' ,targetId=typeof x.targetId==='string'?x.targetId:'';
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(requestId)||!targetId||targetId.length>100)throw err('공격 요청 정보가 올바르지 않습니다.');
      const tx=await db.connect();let entity=null,extraEntities=[],result=null;
      try{
        await tx.query('BEGIN');
        const prior=(await tx.query('SELECT result FROM smd_world_combat_requests WHERE character_id=$1 AND request_id=$2',[c.id,requestId])).rows[0];
        if(prior){result=prior.result;await tx.query('COMMIT');return json(res,200,result)}
        const saved=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1 FOR UPDATE',[c.id])).rows[0];if(!saved)throw err('캐릭터 저장 데이터를 먼저 동기화하세요.',409);
        const state=(await tx.query('SELECT zone_id,x,y FROM smd_character_presence WHERE character_id=$1 AND online=true',[c.id])).rows[0];if(!state)throw err('월드 위치를 확인할 수 없습니다.',409);
        if(state.zone_id==='village')throw err('마을 안전 구역에서는 공격할 수 없습니다.',409);
        const row=(await tx.query(`SELECT e.zone_id AS "zoneId",e.entity_id AS id,e.monster_id AS "monsterId",e.name,e.x,e.y,e.hp,e.max_hp AS "maxHp",e.death_count AS "deathCount",EXTRACT(EPOCH FROM e.respawn_at)*1000 AS "respawnAt",EXTRACT(EPOCH FROM e.paralyzed_until)*1000 AS "paralyzedUntil",sp.respawn_ms AS "respawnMs",t.max_hp AS "templateMaxHp",t.defense
          FROM smd_world_entities e JOIN smd_world_monster_spawns sp ON sp.zone_id=e.zone_id AND sp.entity_id=e.entity_id JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.entity_id=$2 FOR UPDATE OF e`,[state.zone_id,targetId])).rows[0];
        if(!row)throw err('공격 대상을 찾을 수 없습니다.',404);
        const weapon=defs.catalog.weapons?.[saved.save_data.s?.weapon];if(!weapon)throw err('장착 무기를 확인할 수 없습니다.',409);
        if(Math.hypot(Number(state.x)-Number(row.x),Number(state.y)-Number(row.y))>Number(weapon.range))throw err('공격 사거리를 벗어났습니다.',409);
        const calc=calculateBasicDamage(saved.save_data,defs);if(calc.error)throw err('캐릭터 전투 수치를 확인할 수 없습니다.',409);
        await tx.query('INSERT INTO smd_character_combat_cooldowns(character_id) VALUES($1) ON CONFLICT(character_id) DO NOTHING',[c.id]);
        const cd=(await tx.query('SELECT last_basic_at AS "lastBasicAt" FROM smd_character_combat_cooldowns WHERE character_id=$1 FOR UPDATE',[c.id])).rows[0];
        const now=Date.now(),last=cd?.lastBasicAt?new Date(cd.lastBasicAt).getTime():0;
        if(now-last<calc.intervalMs)throw err('기본 공격 대기 중입니다.',429);
        await tx.query('UPDATE smd_character_combat_cooldowns SET last_basic_at=to_timestamp($2/1000.0) WHERE character_id=$1',[c.id,now]);
        let hp=Number(row.hp),maxHp=Number(row.maxHp),deathCount=Number(row.deathCount)||0;
        if(hp<=0){if(Number(row.respawnAt)>now)throw err('대상이 아직 재생성되지 않았습니다.',409);hp=Number(row.templateMaxHp);maxHp=hp}
        const baseDamage=calc.hit?mitigateBasicDamage(calc.damage,Number(row.defense),defs.balance):0,damageMap=new Map([[String(row.id),baseDamage]]),entityMap=new Map([[String(row.id),{...row,hp,maxHp,deathCount}]]),procIds=[];let spirit=null;
        if(calc.hit){
          const savedData=saved.save_data,sv=savedData.s||{},active=new Set(sv.slots?.active||[]),learned=sv.learned||{},rules=defs.procRules||{};
          if(weapon.group==='fan'){const mastery=Math.max(0,Math.min(100,Number(sv.skills?.[weapon.training])||0)),chance=.07+.08*mastery/100;if(Math.random()<chance){const count=1+Math.floor(Math.random()*5),perSpiritDamage=Math.max(1,Math.round(baseDamage*(.10+.05*mastery/100)));damageMap.set(String(row.id),baseDamage+count*perSpiritDamage);spirit={count,perSpiritDamage,multiplier:.10+.05*mastery/100}}}
          for(const group of ['attack','support']){
            const candidates=(defs.catalog.skills||[]).filter(k=>{const p=rules[k.id],m=Number(learned[k.id]?.value);if(!p||p.trigger!=='basicHit'||p.group!==group||!active.has(k.id)||!learned[k.id]||sv.proc138?.enabled?.[k.id]===false||group==='attack'&&(k.effect!=='damage'||sv.pending)||group==='support'&&(k.effect!=='buff'||!k.effectKey||!Number.isFinite(Number(k.amount)))||!Number.isFinite(m)||m<0||m>100)return false;if(sv.cooldowns?.[k.id]>now)return false;if((k.weapons||[]).length&&!k.weapons.includes(weapon.group))return false;if(Object.entries(k.requiredTraining||{}).some(([n,v])=>(Number(sv.skills?.[n])||0)<v))return false;if(Object.entries(k.requiredStats||{}).some(([n,v])=>(Number(sv.stats?.[n])||0)<v))return false;if((k.prerequisites||[]).some(id=>!learned[id]))return false;if(k.effect==='buff'&&sv.effects?.[k.effectKey]?.until>now)return false;return true});
            const ids=candidates.map(k=>k.id),cooldowns=ids.length?(await tx.query('SELECT skill_id AS id,next_at AS "nextAt" FROM smd_character_skill_cooldowns WHERE character_id=$1 AND skill_id=ANY($2::text[])',[c.id,ids])).rows:[],cooldownMap=new Map(cooldowns.map(z=>[z.id,new Date(z.nextAt).getTime()]));
            const ready=candidates.filter(k=>{const p=rules[k.id],m=Number(learned[k.id]?.value)||0,rate=Math.max(0,Math.min(.95,p.initial+(p.max-p.initial)*m/100)),probability=['rapid_arrows','focus','piercing_arrow','swift','meteor_arrows'].includes(k.id)?rate:1-Math.pow(1-rate,Math.max(.1,calc.intervalMs/1000));return (cooldownMap.get(k.id)||0)<=now&&Math.random()<probability});
            if(!ready.length)continue;const skill=ready[Math.floor(Math.random()*ready.length)],p=rules[skill.id];
            if(group==='attack'){
              let targets=[entityMap.get(String(row.id))];
              if(skill.target!=='single'){
                const nearby=(await tx.query(`SELECT e.zone_id AS "zoneId",e.entity_id AS id,e.monster_id AS "monsterId",e.name,e.x,e.y,e.hp,e.max_hp AS "maxHp",e.death_count AS "deathCount",EXTRACT(EPOCH FROM e.respawn_at)*1000 AS "respawnAt",EXTRACT(EPOCH FROM e.paralyzed_until)*1000 AS "paralyzedUntil",sp.respawn_ms AS "respawnMs",t.defense FROM smd_world_entities e JOIN smd_world_monster_spawns sp ON sp.zone_id=e.zone_id AND sp.entity_id=e.entity_id JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.hp>0 AND hypot(e.x-$2,e.y-$3)<=$4 ORDER BY hypot(e.x-$2,e.y-$3) LIMIT 120 FOR UPDATE OF e`,[row.zoneId,state.x,state.y,Number(skill.range)||0])).rows;
                const all=new Map([...nearby.map(v=>[String(v.id),v]),[String(row.id),entityMap.get(String(row.id))]]),vx=Number(row.x)-Number(state.x),vy=Number(row.y)-Number(state.y),length=Math.max(.0001,Math.hypot(vx,vy)),ux=vx/length,uy=vy/length;
                targets=[...all.values()].filter(v=>{const dx=Number(v.x)-Number(state.x),dy=Number(v.y)-Number(state.y),dist=Math.hypot(dx,dy);if(String(v.id)===String(row.id))return true;if(skill.target==='line'){const along=dx*ux+dy*uy,cross=Math.abs(dx*uy-dy*ux);return along>=0&&along<=Number(skill.range)&&cross<=Number(skill.width||.8)}if(skill.target==='cone'){const dot=(dx*vx+dy*vy)/(Math.max(.0001,dist*length));return dist<=Number(skill.range)&&dot>=Math.cos(Number(skill.angle||90)*Math.PI/360)}if(skill.target==='circleTarget')return Math.hypot(Number(v.x)-Number(row.x),Number(v.y)-Number(row.y))<=Number(skill.radius||2);return dist<=Number(skill.range)}).sort((a,b)=>Math.hypot(Number(a.x)-Number(state.x),Number(a.y)-Number(state.y))-Math.hypot(Number(b.x)-Number(state.x),Number(b.y)-Number(state.y))).slice(0,Math.max(1,Math.min(20,Number(skill.maxTargets)||1)));
              }
              for(const target of targets){const id=String(target.id),current=entityMap.get(id)||target,effect=calculateProcDamage(savedData,skill,defs,Number(current.defense));if(effect.error)continue;damageMap.set(id,(damageMap.get(id)||0)+effect.damage);if(skill.id==='lightning'&&rollParalysis(Number(learned[skill.id]?.value)||0).paralyzed)current.paralyzedUntil=now+2000;entityMap.set(id,current)}
            }else{sv.effects??={};sv.effects[skill.effectKey]={amount:Number(skill.amount),source34:skill.id,until:now+Math.max(1000,Math.min(120000,Number(skill.durationMs)||1000))};savedData.s=sv}
            procIds.push(skill.id);await tx.query('INSERT INTO smd_character_skill_cooldowns(character_id,skill_id,next_at) VALUES($1,$2,to_timestamp($3/1000.0)) ON CONFLICT(character_id,skill_id) DO UPDATE SET next_at=EXCLUDED.next_at',[c.id,skill.id,now+Number(p.cooldownMs)]);
          }
          if(procIds.some(id=>rules[id]?.group==='support'))await tx.query('UPDATE smd_character_saves SET save_data=$2::jsonb,updated_at=now() WHERE character_id=$1',[c.id,JSON.stringify(savedData)]);
        }
        const targetUpdates=[];
        for(const [id,target] of entityMap){const previous=Number(target.hp),nextHp=Math.max(0,previous-(damageMap.get(id)||0));let nextDeathCount=Number(target.deathCount)||0,nextRespawnAt=null;if(nextHp===0&&previous>0){nextDeathCount++;nextRespawnAt=now+Math.max(5000,Math.min(120000,Number(target.respawnMs)||15000))}await tx.query(`UPDATE smd_world_entities SET hp=$3,max_hp=$4,death_count=$5,respawn_at=CASE WHEN $6::double precision IS NULL THEN NULL ELSE to_timestamp($6/1000.0) END,paralyzed_until=CASE WHEN $7::double precision IS NULL THEN NULL ELSE to_timestamp($7/1000.0) END,updated_at=now() WHERE zone_id=$1 AND entity_id=$2`,[target.zoneId,target.id,nextHp,Number(target.maxHp)||Number(target.templateMaxHp)||previous,nextDeathCount,nextRespawnAt,target.paralyzedUntil||null]);const update={id:target.id,zoneId:target.zoneId,monsterId:target.monsterId,name:target.name,x:Number(target.x),y:Number(target.y),hp:nextHp,maxHp:Number(target.maxHp)||Number(target.templateMaxHp)||previous,deathCount:nextDeathCount,respawnAt:nextRespawnAt,paralyzedUntil:target.paralyzedUntil||null,damage:previous-nextHp};targetUpdates.push(update);if(id===String(row.id))entity=update;else extraEntities.push(update)}
        result={success:true,requestId,targetId:row.id,zoneId:row.zoneId,monsterId:row.monsterId,damage:targetUpdates.find(v=>String(v.id)===String(row.id))?.damage||0,hp:entity?.hp,maxHp:entity?.maxHp,deathCount:entity?.deathCount,respawnAt:entity?.respawnAt,crit:calc.crit,hit:calc.hit,basicHit:calc.hit,basicCrit:calc.crit,basicDamage:baseDamage,procIds,spirit,targetUpdates};
        await tx.query('INSERT INTO smd_world_combat_requests(character_id,request_id,result) VALUES($1,$2,$3::jsonb)',[c.id,requestId,JSON.stringify(result)]);
        await tx.query('COMMIT');
        entity={id:row.id,zoneId:row.zoneId,monsterId:row.monsterId,name:row.name,x:Number(row.x),y:Number(row.y),hp,maxHp,deathCount,respawnAt,paralyzedUntil:entityMap.get(String(row.id))?.paralyzedUntil||null};
      }catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
      if(entity)worldServer.publishEntity(entity);for(const e of extraEntities)worldServer.publishEntity(e);if(result.spirit)worldServer.publishCombatEvent?.(result.zoneId,{id:'fan_spirit',phase:'impact',at:Date.now(),target:{x:Number(row.x),y:Number(row.y)},count:result.spirit.count,perSpiritDamage:result.spirit.perSpiritDamage});return json(res,200,result);
    }
    if(req.method==='POST'&&u.pathname==='/api/world/combat/revive'){
      if(!defs?.balance)throw err('전투 서버가 준비되지 않았습니다.',503);
      const tx=await db.connect();let revived=null;
      try{await tx.query('BEGIN');const row=(await tx.query('SELECT hp,max_hp AS "maxHp" FROM smd_character_runtime WHERE character_id=$1 FOR UPDATE',[c.id])).rows[0];if(!row)throw err('서버 생명력 기록이 없습니다.',409);if(Number(row.hp)>0)throw err('사망 상태가 아닙니다.',409);const saved=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1',[c.id])).rows[0]?.save_data,maxHp=derivePlayerMaxHp(saved,defs)||Number(row.maxHp);await tx.query("UPDATE smd_character_runtime SET hp=$2,max_hp=$3,combat_state='idle',target_id=NULL,updated_at=now() WHERE character_id=$1",[c.id,maxHp,maxHp]);await tx.query('COMMIT');revived={success:true,hp:maxHp,maxHp}}catch(e){await tx.query('ROLLBACK');throw e}finally{tx.release()}
      worldServer?.message(c.id,{type:'playerCombatApplied',characterId:c.id,hp:revived.hp,maxHp:revived.maxHp,damage:0,revived:true});return json(res,200,revived)
    }
    if(u.pathname==='/api/world/save'){
      if(req.method==='GET'){
        const r=await db.query('SELECT save_data AS save,save_version AS version,updated_at AS "updatedAt" FROM smd_character_saves WHERE character_id=$1',[c.id]);
        return json(res,200,{success:true,save:r.rows[0]?.save??null,version:r.rows[0]?.version??null,updatedAt:r.rows[0]?.updatedAt??null});
      }
      if(req.method==='PUT'){
        const x=await readJson(req,2*1024*1024),s=x.save;
        if(!s||s.format!=='sinmyodam-local'||s.version!==1||!s.s||typeof s.s!=='object'||Array.isArray(s.s)||!s.s.character||typeof s.s.stats!=='object'||typeof s.s.skills!=='object'||typeof s.s.inventory!=='object'||typeof s.s.items!=='object'||!s.s.life?.pos||!Array.isArray(s.monsters)||s.monsters.length>500)throw err('캐릭터 저장 데이터 형식이 올바르지 않습니다.');
        if(s.monsters.some(m=>!m||typeof m.id!=='string'||m.id.length>100||!Number.isFinite(Number(m.hp))||!Number.isFinite(Number(m.maxHP))||Number(m.maxHP)<1||Number(m.hp)<0||Number(m.hp)>Number(m.maxHP)))throw err('몬스터 저장 데이터가 올바르지 않습니다.');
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
      const id=pickup[1],px=await db.connect();try{await px.query('BEGIN');const d=(await px.query('SELECT * FROM smd_world_drops WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!d)throw err('아이템이 없습니다.',404);if(d.picked_at)throw err('이미 다른 이용자가 습득했습니다.',409);const pres=(await px.query('SELECT zone_id,x,y FROM smd_character_presence WHERE character_id=$1',[c.id])).rows[0];if(!pres||pres.zone_id!==d.zone_id||Math.hypot(pres.x-d.x,pres.y-d.y)>1.5)throw err('아이템에 더 가까이 이동하세요.',409);if(d.priority_until&&new Date(d.priority_until)>new Date()&&d.owner_character_id!==c.id){const same=await px.query('SELECT 1 FROM smd_world_party_members a JOIN smd_world_party_members b ON b.party_id=a.party_id WHERE a.character_id=$1 AND b.character_id=$2',[c.id,d.owner_character_id]);if(!same.rowCount)throw err('아직 다른 이용자의 드롭 우선권입니다.',409)}const inv=(await px.query('SELECT COALESCE(sum(quantity),0)::int AS total,count(*)::int AS kinds FROM smd_character_inventory WHERE character_id=$1',[c.id])).rows[0];if(inv.kinds>=100||inv.total>=9999)throw err('인벤토리가 가득 찼습니다.',409);const party=d.owner_party_id?(await px.query('SELECT m.character_id FROM smd_world_party_members m JOIN smd_character_presence p ON p.character_id=m.character_id WHERE m.party_id=$1 AND p.online=true AND p.zone_id=$2 AND hypot(p.x-$3,p.y-$4)<=12 ORDER BY m.joined_at',[d.owner_party_id,d.zone_id,d.x,d.y])).rows:[];const receivers=party.length?party:[{character_id:c.id}];const counts=new Map(receivers.map(x=>[x.character_id,0]));for(let i=0;i<d.quantity;i++){const receiver=receivers[i%receivers.length].character_id;counts.set(receiver,(counts.get(receiver)||0)+1)}for(const [receiver,n] of counts){if(n>0)await px.query('INSERT INTO smd_character_inventory(character_id,item_key,quantity) VALUES($1,$2,$3) ON CONFLICT(character_id,item_key) DO UPDATE SET quantity=smd_character_inventory.quantity+EXCLUDED.quantity,updated_at=now()',[receiver,d.item_key,n])}await px.query('UPDATE smd_world_drops SET picked_by=$1,picked_at=now() WHERE id=$2',[c.id,id]);await px.query('COMMIT');return json(res,200,{success:true,itemKey:d.item_key,quantity:d.quantity,receivers:[...counts.entries()].filter(([,n])=>n>0).map(([characterId,n])=>({characterId,quantity:n}))})}catch(e){await px.query('ROLLBACK');throw e}finally{px.release()}
    }
    if(req.method==='GET'&&u.pathname==='/api/party')return json(res,200,await partyState(db,c));
    if(req.method==='POST'&&u.pathname==='/api/party/invite'){const x=await readJson(req);if(!x.name)throw err('캐릭터 이름을 입력하세요.');const target=(await db.query('SELECT id FROM smd_characters WHERE lower(name)=lower($1)',[x.name])).rows[0];if(!target||target.id===c.id)throw err('초대할 캐릭터를 찾을 수 없습니다.',404);let p=(await db.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[c.id])).rows[0];if(!p){p=(await db.query('INSERT INTO smd_world_parties(leader_character_id) VALUES($1) RETURNING id',[c.id])).rows[0];await db.query('INSERT INTO smd_world_party_members(party_id,character_id) VALUES($1,$2)',[p.id,c.id])}const n=(await db.query('SELECT count(*)::int AS n FROM smd_world_party_members WHERE party_id=$1',[p.party_id||p.id])).rows[0].n;if(n>=2)throw err('파티 정원이 찼습니다.',409);await db.query('INSERT INTO smd_world_party_invites(party_id,from_character_id,to_character_id) VALUES($1,$2,$3)',[p.party_id||p.id,c.id,target.id]);return json(res,200,await partyState(db,c))}
    if(req.method==='POST'&&u.pathname==='/api/party/accept'){const x=await readJson(req),i=(await db.query('SELECT * FROM smd_world_party_invites WHERE id=$1 AND to_character_id=$2 AND accepted_at IS NULL AND expires_at>now()',[x.id,c.id])).rows[0];if(!i)throw err('유효한 초대가 없습니다.',404);const n=(await db.query('SELECT count(*)::int AS n FROM smd_world_party_members WHERE party_id=$1',[i.party_id])).rows[0].n;if(n>=2)throw err('파티 정원이 찼습니다.',409);await db.query('INSERT INTO smd_world_party_members(party_id,character_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[i.party_id,c.id]);await db.query('UPDATE smd_world_party_invites SET accepted_at=now() WHERE id=$1',[i.id]);return json(res,200,await partyState(db,c))}
    if(req.method==='POST'&&u.pathname==='/api/party/decline'){const x=await readJson(req);await db.query('UPDATE smd_world_party_invites SET accepted_at=now() WHERE id=$1 AND to_character_id=$2',[x.id,c.id]);return json(res,200,await partyState(db,c))}
    if(req.method==='POST'&&u.pathname==='/api/party/leave'){const p=(await db.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[c.id])).rows[0];if(p){await db.query('DELETE FROM smd_world_party_members WHERE character_id=$1',[c.id]);if((await db.query('SELECT count(*)::int AS n FROM smd_world_party_members WHERE party_id=$1',[p.party_id])).rows[0].n===0)await db.query('DELETE FROM smd_world_parties WHERE id=$1',[p.party_id])}return json(res,200,await partyState(db,c))}
    json(res,404,{success:false,error:'월드 API를 찾을 수 없습니다.'});return true;
  }catch(e){json(res,Number.isInteger(e.code)?e.code:500,{success:false,error:e.message||'월드 API 오류'});return true}
}
