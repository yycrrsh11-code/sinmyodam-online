import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {loadGameDefinitions} from './game-definitions.js';
export async function initializeWorld(db,root){
  const files=(await readdir(resolve(root,'database'))).filter(x=>/^\d+.*\.sql$/.test(x)).sort();
  for(const file of files){const sql=await readFile(resolve(root,'database',file),'utf8');for(const statement of sql.split(';').map(x=>x.trim()).filter(Boolean)) await db.query(statement)}
  const defs=await loadGameDefinitions(root);
  for(let i=0;i<defs.profiles.length;i+=100){const rows=defs.profiles.slice(i,i+100),values=[],args=[];for(const p of rows){const n=args.length;args.push(p.id,p.hp,p.attack,p.defense,p.risk,p.intervalMs,p.rank,p.category);values.push(`($${n+1},$${n+2},$${n+3},$${n+4},$${n+5},$${n+6},$${n+7},$${n+8},now())`)}await db.query(`INSERT INTO smd_world_monster_templates(monster_id,max_hp,attack,defense,risk,interval_ms,rank,category,updated_at) VALUES ${values.join(',')} ON CONFLICT(monster_id) DO UPDATE SET max_hp=EXCLUDED.max_hp,attack=EXCLUDED.attack,defense=EXCLUDED.defense,risk=EXCLUDED.risk,interval_ms=EXCLUDED.interval_ms,rank=EXCLUDED.rank,category=EXCLUDED.category,updated_at=now()`,args)}
  for(let i=0;i<defs.spawns.length;i+=100){const rows=defs.spawns.slice(i,i+100),values=[],args=[];for(const s of rows){const n=args.length;args.push(s.zoneId,s.id,s.monsterId,s.name,s.x,s.y,s.respawnMs);values.push(`($${n+1},$${n+2},$${n+3},$${n+4},$${n+5},$${n+6},$${n+7})`)}await db.query(`INSERT INTO smd_world_monster_spawns(zone_id,entity_id,monster_id,name,x,y,respawn_ms) VALUES ${values.join(',')} ON CONFLICT(zone_id,entity_id) DO UPDATE SET monster_id=EXCLUDED.monster_id,name=EXCLUDED.name,x=EXCLUDED.x,y=EXCLUDED.y,respawn_ms=EXCLUDED.respawn_ms`,args)}
  for(let i=0;i<defs.spawns.length;i+=100){const rows=defs.spawns.slice(i,i+100),values=[],args=[];for(const s of rows){const p=defs.profiles.find(x=>x.id===s.monsterId);if(!p)continue;const n=args.length;args.push(s.zoneId,s.id,s.monsterId,s.name,s.x,s.y,p.hp);values.push(`($${n+1},$${n+2},$${n+3},$${n+4},$${n+5},$${n+6},$${n+7},$${n+7},0,NULL,now())`)}if(values.length)await db.query(`INSERT INTO smd_world_entities(zone_id,entity_id,monster_id,name,x,y,hp,max_hp,death_count,respawn_at,updated_at) VALUES ${values.join(',')} ON CONFLICT(zone_id,entity_id) DO NOTHING`,args)}
  if(!defs.profiles.length||!defs.spawns.length)throw Error('서버 몬스터 카탈로그가 비어 있습니다');
  return defs;
}
