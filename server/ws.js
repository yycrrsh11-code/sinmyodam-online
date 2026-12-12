import {WebSocketServer} from 'ws';
import {hashToken,cookieToken} from '../auth/session.js';
import {calculateMonsterHit,deriveHpRegenPerSecond,derivePlayerMaxHp} from './combat-runtime.js';
import {eligibleHealTarget,chooseHealTarget,healAmount} from './party-heal.js';
import {deriveCombatStats,deriveCombatBonuses} from './combat-stats.js';
import {lifeStealAmount} from './life-recovery-effects.js';
import {reconcileMana} from './mana-runtime.js';
import {calculateHealSkill} from './combat-skills.js';
import {skillWeaponFit} from './combat-basic.js';
import {createCompanionAggro} from './companion-combat.js';
import {queueCompanionStrike} from './companion-strike-service.js';
import {companionRoster} from './companion-runtime.js';

export function attachWorld(server,db,getDefinitions=()=>null){
  const wss=new WebSocketServer({noServer:true}),peers=new Map(),entities=new Map(),companionAggro=createCompanionAggro();
  const send=(p,m)=>{if(p?.ws.readyState===1)p.ws.send(JSON.stringify(m))};
  const zonePeers=(zone,fn,except)=>{for(const p of peers.values())if(p.authenticated&&p.zoneId===zone&&p.id!==except)fn(p)};
  const sameParty=async(a,b)=>{const r=await db.query('SELECT 1 FROM smd_world_party_members a JOIN smd_world_party_members b ON b.party_id=a.party_id WHERE a.character_id=$1 AND b.character_id=$2',[a,b]);return r.rowCount>0};
  const snapshot=p=>({type:'presence',playerId:p.playerId,characterId:p.characterId,name:p.name,gender:p.gender,weapon:p.weapon||p.saveData?.s?.weapon||null,zoneId:p.zoneId,x:p.x,y:p.y,direction:p.direction,connectedAt:p.connectedAt,state:p.state});
  // Private lightweight state packets go only to members of the current party.
  function partyPresence(p,online=true,force=false){
    if(!p.partyId)return;const now=Date.now();
    if(!force&&now-(p.lastPartyPresence||0)<200)return;p.lastPartyPresence=now;
    const m={type:'partyPresence',partyId:String(p.partyId),characterId:String(p.id),online,zoneId:p.zoneId,x:p.x,y:p.y,state:p.state,at:now};
    for(const q of peers.values())if(q!==p&&q.authenticated&&q.partyId===p.partyId)send(q,m);
  }
  const loadedZones=new Set();
  // Coalesce position-only persistence per zone; live movement remains immediate.
  const movementWrites=new Map();
  function queueMovement(zone,delta){
    let job=movementWrites.get(zone);if(!job){job={pending:new Map(),timer:null,busy:false};movementWrites.set(zone,job)}
    for(const {id,x,y,deathCount} of delta)job.pending.set(id,{id,x,y,deathCount:Number(deathCount)||0});
    if(!job.busy&&!job.timer)job.timer=setTimeout(()=>flushMovement(zone,job),250);
  }
  async function flushMovement(zone,job){
    job.timer=null;if(job.busy)return;
    if(!job.pending.size){movementWrites.delete(zone);return}
    job.busy=true;const rows=[...job.pending.values()];job.pending.clear();
    try{await db.query(`UPDATE smd_world_entities e SET x=v.x,y=v.y,updated_at=now() FROM jsonb_to_recordset($2::jsonb) AS v(id text,x double precision,y double precision,"deathCount" integer) WHERE e.zone_id=$1 AND e.entity_id=v.id AND e.hp>0 AND e.death_count=v."deathCount"`,[zone,JSON.stringify(rows)])}
    catch(e){console.warn('world movement persist failed',e.code||e.name)}
    finally{job.busy=false;if(job.pending.size)job.timer=setTimeout(()=>flushMovement(zone,job),250);else movementWrites.delete(zone)}
  }

  const entityMap=zone=>{let m=entities.get(zone);if(!m){m=new Map();entities.set(zone,m)}return m};
  const loadZoneEntities=async zone=>{const room=entityMap(zone);if(loadedZones.has(zone))return room;const r=await db.query('SELECT entity_id AS id,monster_id AS "monsterId",name,x,y,hp,max_hp AS "maxHp",death_count AS "deathCount",EXTRACT(EPOCH FROM respawn_at)*1000 AS "respawnAt",EXTRACT(EPOCH FROM paralyzed_until)*1000 AS "paralyzedUntil" FROM smd_world_entities WHERE zone_id=$1',[zone]);for(const q of r.rows)room.set(String(q.id),{...q,x:Number(q.x),y:Number(q.y),hp:Number(q.hp),maxHp:Number(q.maxHp),deathCount:Number(q.deathCount)||0,respawnAt:Number(q.respawnAt)||0,paralyzedUntil:Number(q.paralyzedUntil)||0,region:zone});loadedZones.add(zone);return room};
  server.on('upgrade',async(req,socket,head)=>{
    if(new URL(req.url,'http://localhost').pathname!=='/ws')return socket.destroy();
    const token=cookieToken(req);if(!token){socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return socket.destroy()}
    let session;try{const r=await db.query(`SELECT s.account_id AS "playerId",s.selected_character AS "characterId",c.name,c.gender,a.email,a.chat_banned_until AS "chatBannedUntil" FROM smd_sessions s JOIN smd_characters c ON c.id=s.selected_character JOIN smd_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (a.banned_until IS NULL OR a.banned_until<now())`,[hashToken(token)]);session=r.rows[0]}catch{socket.destroy();return}
    if(!session){socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');return socket.destroy()}
    wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws,session));
  });
  wss.on('connection',(ws,session)=>{
    const id=String(session.characterId),peer={ws,id,playerId:String(session.playerId),characterId:id,name:session.name,gender:session.gender,zoneId:'field',x:0,y:0,direction:0,authenticated:false,chatBannedUntil:session.chatBannedUntil,connectedAt:Date.now(),state:null,lastStateSave:0,combatWindow:0,combatCount:0,worldSnapshotSent:false,enemyCooldowns:new Map(),saveData:null,lastSaveReadAt:0,lastHpProcessAt:0,lastRespawnCheck:0};
    if(peers.has(id)){peers.get(id).ws.close(4009,'duplicate character');peers.delete(id)}peers.set(id,peer);
    const broadcast=(m,zone=peer.zoneId)=>zonePeers(zone,p=>send(p,m),peer.id);
    const initialized=(async()=>{try{const r=await db.query('SELECT zone_id AS "zoneId",x,y,direction FROM smd_character_presence WHERE character_id=$1',[id]);if(r.rows[0])Object.assign(peer,r.rows[0]);const s=await db.query('SELECT hp,max_hp AS "maxHp",mp,max_mp AS "maxMp",combat_state AS "combatState",target_id AS "targetId" FROM smd_character_runtime WHERE character_id=$1',[id]);if(s.rows[0])peer.state={...s.rows[0],hp:Number(s.rows[0].hp),maxHp:Number(s.rows[0].maxHp),mp:Number(s.rows[0].mp),maxMp:Number(s.rows[0].maxMp)};await db.query(`INSERT INTO smd_character_presence(character_id,account_id,zone_id,x,y,direction,online,connected_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,false,now(),now()) ON CONFLICT(character_id) DO UPDATE SET account_id=EXCLUDED.account_id,zone_id=EXCLUDED.zone_id,x=EXCLUDED.x,y=EXCLUDED.y,direction=EXCLUDED.direction,connected_at=now(),updated_at=now()`,[id,peer.playerId,peer.zoneId,peer.x,peer.y,peer.direction])}catch{}})();
    ws.on('message',async raw=>{try{
      const m=JSON.parse(raw);
      if(m.type==='auth'){
        await initialized;
        if(m.playerId&&String(m.playerId)!==peer.playerId||m.characterId&&String(m.characterId)!==peer.characterId)return ws.close(1008,'identity mismatch');
        if(m.zoneId)peer.zoneId=String(m.zoneId).slice(0,64);peer.authenticated=true;
        peer.partyId=(await db.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[id])).rows[0]?.party_id||null;
        await db.query('UPDATE smd_character_presence SET zone_id=$1,online=true,connected_at=now(),updated_at=now() WHERE character_id=$2',[peer.zoneId,id]);
        send(peer,{type:'ready',playerId:peer.playerId,characterId:peer.characterId,zoneId:peer.zoneId,x:peer.x,y:peer.y,direction:peer.direction,state:peer.state});
        for(const other of peers.values())if(other!==peer&&other.authenticated&&other.zoneId===peer.zoneId)send(peer,{type:'join',...snapshot(other)});
        try{await loadZoneEntities(peer.zoneId)}catch(e){console.error('world zone hydrate failed',e)}
        send(peer,{type:'worldSnapshot',zoneId:peer.zoneId,entities:[...entityMap(peer.zoneId).values()]});peer.worldSnapshotSent=true;
        broadcast({type:'join',...snapshot(peer)});return;
      }
      if(!peer.authenticated)return;
      if(m.type==='move'&&Number.isFinite(m.x)&&Number.isFinite(m.y)){
        const oldZone=peer.zoneId;peer.x=Math.max(-100000,Math.min(100000,m.x));peer.y=Math.max(-100000,Math.min(100000,m.y));peer.direction=Number.isInteger(m.direction)?Math.max(0,Math.min(7,m.direction)):peer.direction;peer.zoneId=String(m.zoneId||peer.zoneId||'field').slice(0,64);
        const moveNow=Date.now();if(!peer.moveWrite&&(oldZone!==peer.zoneId||moveNow-(peer.lastMoveWrite||0)>=750)){peer.lastMoveWrite=moveNow;const write=db.query('UPDATE smd_character_presence SET zone_id=$1,x=$2,y=$3,direction=$4,online=true,updated_at=now() WHERE character_id=$5',[peer.zoneId,peer.x,peer.y,peer.direction,id]);peer.moveWrite=write;write.catch(e=>console.warn('presence persist failed',e.code||e.name)).finally(()=>{if(peer.moveWrite===write)peer.moveWrite=null})}
        if(oldZone!==peer.zoneId){try{await loadZoneEntities(peer.zoneId)}catch(e){console.error('world zone hydrate failed',e)}zonePeers(oldZone,p=>send(p,{type:'leave',playerId:peer.playerId,characterId:peer.characterId,zoneId:oldZone}),peer.id);for(const other of peers.values())if(other!==peer&&other.authenticated&&other.zoneId===peer.zoneId)send(peer,{type:'join',...snapshot(other)});send(peer,{type:'worldSnapshot',zoneId:peer.zoneId,entities:[...entityMap(peer.zoneId).values()]});peer.worldSnapshotSent=false}
        broadcast(snapshot(peer),peer.zoneId);partyPresence(peer,true,oldZone!==peer.zoneId);return;
      }
      if(m.type==='partySync'){const now=Date.now();if(now-(peer.lastPartySync||0)<500)return;peer.lastPartySync=now;peer.partyId=(await db.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[id])).rows[0]?.party_id||null;send(peer,{type:'partySynced',partyId:peer.partyId});partyPresence(peer,true,true);return;}
      if(m.type==='state'&&m.state&&typeof m.state==='object'){
        if(typeof m.state.weapon==='string'&&Object.hasOwn(getDefinitions()?.catalog?.weapons||{},m.state.weapon))peer.weapon=m.state.weapon;
        const movementNow=Date.now(),room=entityMap(peer.zoneId),delta=[],assignments=[],list=Array.isArray(m.entities)?m.entities.slice(0,Math.max(1,room.size)):[];
        for(const e of list){
          if(!e||typeof e.id!=='string'||e.id.length>100||!Number.isFinite(Number(e.x))||!Number.isFinite(Number(e.y)))continue;
          const q=room.get(e.id);if(!q)continue;
          if(q.hp>0&&(q.controllerId===id||!peers.get(q.controllerId)?.authenticated||peers.get(q.controllerId)?.zoneId!==peer.zoneId)){const newController=q.controllerId!==id;q.controllerId=id;if(Math.hypot(q.x-Number(e.x),q.y-Number(e.y))>.05||newController){q.x=Number(e.x);q.y=Number(e.y);q.updatedAt=movementNow;delta.push({...q});if(newController)assignments.push({id:q.id,controllerId:id})}}
        }
        if(delta.length){const zone=peer.zoneId;queueMovement(zone,delta);broadcast({type:'worldEntities',zoneId:zone,entities:delta});if(assignments.length)send(peer,{type:'worldEntities',zoneId:zone,entities:assignments})}
        if(peer.reviving||peer.recovering||peer.stateTask)return;const task=(async()=>{
        const v=m.state,now=Date.now();if(now-peer.lastRespawnCheck>=1000){peer.lastRespawnCheck=now;const rows=(await db.query(`UPDATE smd_world_entities SET hp=max_hp,respawn_at=NULL,paralyzed_until=NULL,updated_at=now() WHERE zone_id=$1 AND hp<=0 AND respawn_at IS NOT NULL AND respawn_at<=to_timestamp($2/1000.0) RETURNING entity_id AS id,monster_id AS \"monsterId\",name,x,y,hp,max_hp AS \"maxHp\",death_count AS \"deathCount\"`,[peer.zoneId,now])).rows;if(rows.length){const alive=rows.map(q=>({...q,zoneId:peer.zoneId,x:Number(q.x),y:Number(q.y),hp:Number(q.hp),maxHp:Number(q.maxHp),deathCount:Number(q.deathCount)||0,respawnAt:0,paralyzedUntil:0,region:peer.zoneId}));const room=entityMap(peer.zoneId);for(const e of alive)room.set(String(e.id),e);zonePeers(peer.zoneId,p=>send(p,{type:'worldEntities',zoneId:peer.zoneId,entities:alive}))}}const reportedMaxHp=Math.max(1,Math.min(100000000,Number(v.maxHp)||1)),reportedHp=Math.max(0,Math.min(reportedMaxHp,Number(v.hp)||0));
        if(now-peer.lastSaveReadAt>=2000){const saved=(await db.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1',[id])).rows[0]?.save_data;if(saved)peer.saveData=saved;peer.lastSaveReadAt=now}
        const defs=getDefinitions(),derivedMaxHp=derivePlayerMaxHp(peer.saveData,defs);
        let maxHp=derivedMaxHp|| (peer.state?Math.max(1,Math.min(100000000,Number(peer.state.maxHp)||reportedMaxHp)):reportedMaxHp);
        let hp=peer.state?Math.min(maxHp,Math.max(0,Number(peer.state.hp)||0)):Math.min(maxHp,reportedHp);
        const elapsed=peer.lastHpProcessAt?Math.max(0,Math.min(2,(now-peer.lastHpProcessAt)/1000)):0;if(peer.state&&hp>0)hp=Math.min(maxHp,hp+deriveHpRegenPerSecond(peer.saveData,defs)*elapsed);peer.lastHpProcessAt=now;
        const pendingSteal=peer.pendingLifeSteal||0;peer.pendingLifeSteal=0;const lifeSteal=lifeStealAmount(pendingSteal,0.03,hp,maxHp);hp+=lifeSteal;
        const mana=reconcileMana(peer.saveData,defs,peer.state,v,elapsed,hp>0,Number(v.mpRecoveryAt||0)<(peer.lastManaRecoveryAt||0)&&now-(peer.lastManaRecoveryAt||0)<5000,now),{mp,maxMp}=mana,combatState=['idle','combat','dead','moving'].includes(v.combatState)?v.combatState:'idle',targetId=typeof v.targetId==='string'?v.targetId.slice(0,100):null,stance=['dodge','block'].includes(v.stance)?v.stance:'none';
        const incomingHits=[];if(peer.zoneId!=='village'&&peer.state&&hp>0&&combatState==='combat'&&defs?.balance){
          const mobs=(await db.query(`SELECT e.entity_id AS id,e.x,e.y,t.attack,t.interval_ms AS "intervalMs",t.attack_range AS "attackRange",t.attack_type AS "attackType" FROM smd_world_entities e JOIN smd_world_monster_templates t ON t.monster_id=e.monster_id WHERE e.zone_id=$1 AND e.hp>0 AND (e.paralyzed_until IS NULL OR e.paralyzed_until<=to_timestamp($4/1000.0)) AND sqrt(power(e.x-$2,2)+power(e.y-$3,2))<=t.attack_range ORDER BY sqrt(power(e.x-$2,2)+power(e.y-$3,2)) LIMIT 12`,[peer.zoneId,peer.x,peer.y,now])).rows;
          let stanceUsed=false;if(peer.enemyCooldowns.size>128)peer.enemyCooldowns.clear();
          for(const mob of mobs){const nextAt=peer.enemyCooldowns.get(String(mob.id))||0;if(now<nextAt)continue;const result=calculateMonsterHit(mob,peer.saveData,defs,stanceUsed?'none':stance);peer.enemyCooldowns.set(String(mob.id),now+Math.max(500,Math.min(30000,Number(mob.intervalMs)||2400)));if(stance!=='none')stanceUsed=true;if(result.error)continue;hp=Math.max(0,hp-result.damage);incomingHits.push({attackerId:String(mob.id),damage:result.damage,dodged:result.dodged,blocked:result.blocked,attackType:result.attackType});if(hp<=0)break}
        }
        peer.state={hp,maxHp,mp,maxMp,combatState:hp<=0?'dead':combatState,targetId,updatedAt:now};
        broadcast({type:'playerState',playerId:peer.playerId,characterId:peer.characterId,name:peer.name,gender:peer.gender,weapon:peer.weapon||peer.saveData?.s?.weapon||null,zoneId:peer.zoneId,x:peer.x,y:peer.y,direction:peer.direction,state:peer.state});
        partyPresence(peer,true,incomingHits.length>0);
        const incomingDamage=incomingHits.reduce((n,x)=>n+x.damage,0);if(incomingHits.length&&Date.now()-now>=150)console.info('incoming combat latency',JSON.stringify({elapsedMs:Date.now()-now,hits:incomingHits.length}));send(peer,{type:'playerCombatApplied',characterId:peer.characterId,hp,maxHp,at:now,mp,maxMp,reportedMp:mana.reportedMp,mpRecoveryAt:peer.lastManaRecoveryAt||0,lifeSteal,damage:incomingDamage,hits:incomingHits});
        for(const hit of incomingHits)zonePeers(peer.zoneId,p=>send(p,{type:'playerCombatEvent',characterId:id,name:peer.name,...hit,hp,maxHp}),peer.id);
        if(!peer.runtimeWrite&&now-peer.lastStateSave>2000){peer.lastStateSave=now;const write=db.query(`INSERT INTO smd_character_runtime(character_id,zone_id,hp,max_hp,mp,max_mp,combat_state,target_id,x,y,direction,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now()) ON CONFLICT(character_id) DO UPDATE SET zone_id=EXCLUDED.zone_id,hp=EXCLUDED.hp,max_hp=EXCLUDED.max_hp,mp=EXCLUDED.mp,max_mp=EXCLUDED.max_mp,combat_state=EXCLUDED.combat_state,target_id=EXCLUDED.target_id,x=EXCLUDED.x,y=EXCLUDED.y,direction=EXCLUDED.direction,updated_at=now()`,[id,peer.zoneId,hp,maxHp,mp,maxMp,peer.state.combatState,targetId,peer.x,peer.y,peer.direction]);peer.runtimeWrite=write;write.catch(e=>console.warn('runtime persist failed',e.code||e.name)).finally(()=>{if(peer.runtimeWrite===write)peer.runtimeWrite=null})}
        if(!peer.worldSnapshotSent){send(peer,{type:'worldSnapshot',zoneId:peer.zoneId,entities:[...room.values()]});peer.worldSnapshotSent=true}
        })();peer.stateTask=task;try{await task}finally{if(peer.stateTask===task)peer.stateTask=null}return;
      }
      if(m.type==='companionStrike'){
        // Never accept the experimental combat path on the production client before the full authority cutover.
        if(process.env.SMD_COMPANION_COMBAT!=='1'||peer.companionStrikeBusy||!peer.state||peer.state.hp<=0)return;
        peer.companionStrikeBusy=true;
        try{const result=await queueCompanionStrike(db,worldApiBridge,getDefinitions(),id,m);send(peer,{type:'companionStrikeResult',...result})}finally{peer.companionStrikeBusy=false}
        return;
      }
      if(m.type==='combatEvent'&&m.event&&typeof m.event.id==='string'){
        const now=Date.now();if(now-peer.combatWindow>1000){peer.combatWindow=now;peer.combatCount=0}if(peer.combatCount++>18)return;
        const e=m.event;if(!['start','impact'].includes(e.phase)||e.id.length>80||['bow_weakness','blade_combo','fan_spirit','pacheon_ilseomchang','wind_blade','fire_talisman','lightning','whirlwind','thunder_seal'].includes(e.id))return;
        broadcast({type:'combatEvent',characterId:peer.characterId,name:peer.name,zoneId:peer.zoneId,event:{...e,sourceCharacterId:peer.characterId,sourceName:peer.name}});return;
      }
      if(m.type==='partyHeal'&&Number.isFinite(Number(m.amount))){
        if(peer.healRequestBusy||peer.recovering||!peer.state||peer.state.hp<=0||peer.reviving)return;
        const skillId=m.skillId==='divine_ring'?'divine_ring':m.skillId==='heal'?'heal':null;
        if(!skillId)return;// Client amount is a visual hint only; calculate actual healing from server definitions.
        peer.healRequestBusy=true;
        try{
          const saved=(await db.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1',[id])).rows[0]?.save_data||peer.saveData;
          const defs=getDefinitions(),s=saved?.s,skill=defs?.catalog?.skills?.find(k=>k.id===skillId),weapon=defs?.catalog?.weapons?.[s?.weapon];
          if(!skill||!skillWeaponFit(skill,weapon,defs.catalog)||s?.proc138?.enabled?.[skillId]===false||!s.learned?.[skillId]||!(s.slots?.active||[]).includes(skillId)||Object.entries(skill.requiredTraining||{}).some(([k,v])=>Number(s.skills?.[k]||0)<v)||Object.entries(skill.requiredStats||{}).some(([k,v])=>Number(s.stats?.[k]||0)<v))return;
          const amount=calculateHealSkill(saved,skill,defs,deriveCombatStats(saved,defs));if(!amount)return;
          const membership=(await db.query('SELECT b.character_id,b.party_id FROM smd_world_party_members a JOIN smd_world_party_members b ON a.party_id=b.party_id WHERE a.character_id=$1',[id])).rows;
          const partyId=membership[0]?.party_id||null;
          const members=[peer,...membership.map(r=>peers.get(String(r.character_id))).filter(p=>p&&p!==peer)];
          const target=skillId==='heal'?chooseHealTarget(peer,members):null;
          const group=skillId==='divine_ring'?members.filter(p=>eligibleHealTarget(peer,p,2.5)):target?[target]:[];
          if(!group.length||!group.some(p=>Number(p.state.hp)<Number(p.state.maxHp)))return;
          const now=Date.now(),cooldownMs=skillId==='divine_ring'?50000:8000;
          const claim=await db.query(`INSERT INTO smd_character_skill_cooldowns(character_id,skill_id,next_at) VALUES($1,$2,to_timestamp($3/1000.0)) ON CONFLICT(character_id,skill_id) DO UPDATE SET next_at=EXCLUDED.next_at WHERE smd_character_skill_cooldowns.next_at<=to_timestamp($4/1000.0) RETURNING skill_id`,[id,skillId,now+cooldownMs,now]);if(!claim.rowCount)return;
          const initialZone=peer.zoneId;
          const apply=async p=>{
            // Await existing incoming damage before reading HP. Recheck after awaits.
            try{await p.stateTask}catch{}
            if(peers.get(id)!==peer||peers.get(p.id)!==p||peer.zoneId!==initialZone||p.recovering||p.reviving||!eligibleHealTarget(peer,p,skillId==='divine_ring'?2.5:6))return;
            if(p!==peer){if(!partyId||!await sameParty(id,p.id))return;}
            if(peers.get(id)!==peer||peers.get(p.id)!==p||peer.zoneId!==initialZone||p.recovering||p.reviving||!eligibleHealTarget(peer,p,skillId==='divine_ring'?2.5:6))return;
            // Wait for a newly started incoming combat transaction too.
            try{await p.stateTask}catch{}
            if(peers.get(id)!==peer||peers.get(p.id)!==p||peer.zoneId!==initialZone||p.recovering||p.reviving||!eligibleHealTarget(peer,p,skillId==='divine_ring'?2.5:6))return;
            const previous=Number(p.state.hp),delta=healAmount(previous,Number(p.state.maxHp),amount);if(!delta)return;
            const hp=previous+delta;p.state={...p.state,hp,updatedAt:Date.now()};
            send(p,{type:'partyHealApplied',skillId,sourceCharacterId:peer.id,sourceName:peer.name,targetCharacterId:p.id,amount:delta,hp,maxHp:p.state.maxHp,at:p.state.updatedAt});
            zonePeers(p.zoneId,q=>send(q,{type:'playerState',playerId:p.playerId,characterId:p.id,name:p.name,zoneId:p.zoneId,x:p.x,y:p.y,direction:p.direction,state:p.state}),p.id);
            partyPresence(p,true,true);
          };
          if(skillId==='divine_ring'){for(let n=0;n<4;n++)setTimeout(()=>{for(const p of group)apply(p).catch(e=>console.warn('party heal tick failed',e.code||e.name))},n*1000)}
          else await apply(target);
        }finally{peer.healRequestBusy=false}
        return;
      }
      if(m.type==='chat'&&typeof m.text==='string'){
        if(peer.chatBannedUntil&&new Date(peer.chatBannedUntil)>new Date()){send(peer,{type:'system',text:'채팅 이용이 제한되어 있습니다.'});return}
        const text=m.text.trim().slice(0,300);if(text)broadcast({type:'chat',playerId:peer.playerId,characterId:peer.characterId,name:peer.name,zoneId:peer.zoneId,text});
      }
    }catch(e){console.error('world ws message error',e)}});
    ws.on('close',async()=>{if(peers.get(id)!==peer)return;try{await peer.stateTask;await peer.reviveTask;await peer.recoveryTask;await peer.runtimeWrite;await peer.moveWrite}catch{}if(peers.get(id)!==peer)return;partyPresence(peer,false,true);peers.delete(id);try{await db.query('UPDATE smd_character_presence SET online=false,updated_at=now() WHERE character_id=$1',[id]);if(peer.state)await db.query(`INSERT INTO smd_character_runtime(character_id,zone_id,hp,max_hp,mp,max_mp,combat_state,target_id,x,y,direction,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now()) ON CONFLICT(character_id) DO UPDATE SET zone_id=EXCLUDED.zone_id,hp=EXCLUDED.hp,max_hp=EXCLUDED.max_hp,mp=EXCLUDED.mp,max_mp=EXCLUDED.max_mp,combat_state=EXCLUDED.combat_state,target_id=EXCLUDED.target_id,x=EXCLUDED.x,y=EXCLUDED.y,direction=EXCLUDED.direction,updated_at=now()`,[id,peer.zoneId,peer.state.hp,peer.state.maxHp,peer.state.mp,peer.state.maxMp,peer.state.combatState,peer.state.targetId,peer.x,peer.y,peer.direction])}catch{}if(peer.authenticated)zonePeers(peer.zoneId,p=>send(p,{type:'leave',playerId:peer.playerId,characterId:peer.characterId,zoneId:peer.zoneId}),peer.id)});
  });
  const worldApiBridge={
    rewardProfiles:()=>getDefinitions()?.rewardProfiles,
    rewardEquipment:()=>getDefinitions()?.equipment,
    combatActor:characterId=>{const p=peers.get(String(characterId));return p?.authenticated&&!p.reviving&&p.state?{zoneId:p.zoneId,hp:p.state.hp,mp:p.state.mp,x:Number(p.x),y:Number(p.y),weapon:p.weapon||p.saveData?.s?.weapon}:null},
    companionActive:(characterId,companionId)=>{const p=peers.get(String(characterId));return !!(p?.authenticated&&p.state?.hp>0&&(p.weapon||p.saveData?.s?.weapon)==='test_gourd'&&companionRoster(p.saveData,getDefinitions()).companions.some(v=>v.id===companionId&&v.active))},
    companionAggroTarget:(zone,target,death,owner,candidates,now=Date.now())=>companionAggro.choose(zone,target,death,owner,candidates,now),
    combatPosition:(zoneId,targetId)=>{const e=entityMap(String(zoneId)).get(String(targetId));if(!e||!Number.isFinite(e.x)||!Number.isFinite(e.y))return null;return {x:e.x,y:e.y,updatedAt:e.updatedAt}},
    snapshot:()=>[...peers.values()].filter(p=>p.authenticated).map(p=>({...snapshot(p),type:'presence'})),
    broadcast:message=>{let count=0;for(const p of peers.values())if(p.authenticated&&p.ws.readyState===1){p.ws.send(JSON.stringify(message));count++}return count},
    withPlayerRecovery:async(characterId,operation)=>{
      const p=peers.get(String(characterId)),reject=()=>Object.assign(Error('캐릭터 회복 대기 중'),{code:409});
      if(!p?.authenticated||!p.state||p.reviving||p.recovering)throw reject();
      p.recovering=true;
      const task=(async()=>{
        await p.stateTask;await p.runtimeWrite;
        if(peers.get(String(characterId))!==p||p.ws.readyState!==1||p.reviving||!p.state)throw reject();
        const {result,save}=await operation(p.state);
        p.saveData=save;p.lastSaveReadAt=Date.now();
        p.state={...p.state,hp:result.hp,maxHp:result.maxHp,mp:result.mp,maxMp:result.maxMp,updatedAt:result.at};
        p.lastHpProcessAt=result.at;p.lastStateSave=result.at;if(result.group==='mp'||result.group==='food'||result.group==='pill')p.lastManaRecoveryAt=result.at;
        zonePeers(p.zoneId,q=>send(q,{type:'playerState',playerId:p.playerId,characterId:p.id,name:p.name,zoneId:p.zoneId,x:p.x,y:p.y,direction:p.direction,state:p.state}),p.id);
        partyPresence(p,true,true);return result;
      })();
      p.recoveryTask=task;try{return await task}finally{p.recovering=false;p.recoveryTask=null}
    },
    withPlayerRevival:async(characterId,operation)=>{const p=peers.get(String(characterId));if(!p)return operation();if(p.recovering)throw Object.assign(Error('회복 처리 중'),{code:409});if(p.reviveTask)return p.reviveTask;p.reviving=true;const task=(async()=>{try{await p.stateTask;await p.runtimeWrite}catch{}const result=await operation(p.state);if(result.alreadyAlive)return result;p.state={...p.state,hp:result.hp,maxHp:result.maxHp,combatState:'idle',targetId:null,updatedAt:Date.now()};p.lastHpProcessAt=Date.now();p.lastStateSave=Date.now();p.enemyCooldowns.clear();p.pendingLifeSteal=0;return result})();p.reviveTask=task;try{return await task}finally{p.reviving=false;p.reviveTask=null}},
    message:(characterId,message)=>{const p=peers.get(String(characterId));if(!p?.authenticated||p.ws.readyState!==1)return false;p.ws.send(JSON.stringify(message));return true},
    kick:(characterId,reason)=>{const p=peers.get(String(characterId));if(!p)return false;p.ws.close(4001,String(reason||'관리자 접속 종료').slice(0,100));return true},
    kickAccount:(accountId,reason)=>{let n=0;for(const p of peers.values())if(p.playerId===String(accountId)){p.ws.close(4001,String(reason||'관리자 접속 종료').slice(0,100));n++}return n},
    setChatBan:(accountId,until)=>{for(const p of peers.values())if(p.playerId===String(accountId))p.chatBannedUntil=until||null},
    publishEntity:e=>{if(!e?.zoneId||!e?.id)return false;const q={...e,id:String(e.id),zoneId:String(e.zoneId)};const room=entityMap(q.zoneId),previous=room.get(q.id);if(q.damage>0&&q.sourceCharacterId){const actor=peers.get(String(q.sourceCharacterId));if(actor?.state?.hp>0&&actor.zoneId===q.zoneId&&!actor.reviving&&!q.companionId&&(q.lifeStealEligible||Number(q.lifeStealRatio)>0)){const ratio=Number.isFinite(q.lifeStealRatio)?q.lifeStealRatio:(deriveCombatBonuses(actor.saveData,getDefinitions()).lifeStealV31||0);actor.pendingLifeSteal=(actor.pendingLifeSteal||0)+q.damage*Math.max(0,Math.min(.03,ratio))/.03;}companionAggro.add(q.zoneId,q.id,Number(q.deathCount)-(q.hp<=0?1:0),String(q.sourceCharacterId),q.companionId||'player',q.damage,Date.now())}if(q.hp<=0&&Number.isFinite(Number(q.deathCount)))companionAggro.clear(q.zoneId,q.id,Number(q.deathCount)-1);if(previous?.controllerId)q.controllerId=previous.controllerId;room.set(q.id,q);let sent=false;for(const p of peers.values())if(p.authenticated&&p.zoneId===q.zoneId){send(p,{type:'worldEntities',zoneId:q.zoneId,entities:[q]});sent=true}return sent},
    publishCombatEvent:(zoneId,event)=>{if(!zoneId||!event)return 0;let n=0;for(const p of peers.values())if(p.authenticated&&p.zoneId===String(zoneId)){send(p,{type:'combatEvent',characterId:null,event});n++}return n}
  };
  return worldApiBridge;
}
