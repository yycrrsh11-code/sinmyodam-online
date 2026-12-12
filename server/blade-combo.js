// Sequential follow-up hits use the server-reserved plan, never client damage.
const response=(status,body)=>({status,body});
const cancel=async(tx,id)=>{await tx.query('UPDATE smd_character_blade_combo SET remaining=0 WHERE character_id=$1',[id]);};
export async function applyBladeComboHit(db,world,defs,id,input,clock=Date.now){
  if(typeof input?.comboId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(input.comboId))return response(400,{success:false,error:'연참 요청 오류'});
  if(input.cancel===true){await db.query('UPDATE smd_character_blade_combo SET remaining=0 WHERE character_id=$1 AND combo_id=$2',[id,input.comboId]);return response(200,{success:true,done:true});}
  if(!Number.isInteger(input.step)||input.step<2||input.step>5)return response(400,{success:false,error:'연참 요청 오류'});
  const tx=await db.connect();let committed=false,entity=null,out;
  try{
    await tx.query('BEGIN');
    const p=(await tx.query('SELECT * FROM smd_character_blade_combo WHERE character_id=$1 AND combo_id=$2 FOR UPDATE',[id,input.comboId])).rows[0];
    if(!p){out=response(409,{success:false,error:'연참 정보 없음'});}
    else if(Number(p.step)===input.step&&p.last_result){out=response(200,p.last_result);}
    else if(Number(p.remaining)<=0||Number(p.expires_at_ms)<=clock()||Number(p.step)+1!==input.step){out=response(409,{success:false,error:'연참 종료 또는 순서 오류'});}
    else if(Number(p.next_at_ms)>clock()){out=response(429,{success:false,retryAfterMs:Number(p.next_at_ms)-clock(),error:'연참 대기 중'});}
    else {
      const player=world?.comboPlayer?.(id),weapon=defs?.catalog?.weapons?.[p.weapon_id];
      const save=(await tx.query("SELECT save_data->'s'->>'weapon' AS weapon FROM smd_character_saves WHERE character_id=$1",[id])).rows[0];
      if(!player||player.reviving||!(player.hp>0)||player.zoneId!==p.zone_id||weapon?.group!=='blade'||save?.weapon!==p.weapon_id){await cancel(tx,id);out=response(200,{success:true,done:true});}
      else{
        const row=(await tx.query(`SELECT e.entity_id AS id,e.zone_id AS "zoneId",e.monster_id AS "monsterId",e.name,e.x,e.y,e.hp,e.max_hp AS "maxHp",e.death_count AS "deathCount",EXTRACT(EPOCH FROM e.paralyzed_until)*1000 AS "paralyzedUntil",sp.respawn_ms AS "respawnMs" FROM smd_world_entities e JOIN smd_world_monster_spawns sp ON sp.zone_id=e.zone_id AND sp.entity_id=e.entity_id WHERE e.zone_id=$1 AND e.entity_id=$2 FOR UPDATE OF e`,[p.zone_id,p.target_id])).rows[0];
        const live=world?.combatPosition?.(p.zone_id,p.target_id)||row;
        if(!row||Number(row.hp)<=0||Number(row.deathCount)!==Number(p.death_count)||!live||Math.hypot(Number(live.x)-player.x,Number(live.y)-player.y)>Number(weapon.range)){await cancel(tx,id);out=response(200,{success:true,done:true});}
        else{
          const now=clock(),hp=Math.max(0,Number(row.hp)-Number(p.damage)),dead=hp===0,deathCount=Number(row.deathCount)+(dead?1:0),respawnAt=dead?now+Math.max(5000,Math.min(120000,Number(row.respawnMs)||15000)):null,remaining=dead?0:Math.max(0,Number(p.remaining)-1);
          entity={id:String(row.id),zoneId:row.zoneId,monsterId:row.monsterId,name:row.name,x:Number(live.x),y:Number(live.y),hp,maxHp:Number(row.maxHp),deathCount,respawnAt,paralyzedUntil:Number(row.paralyzedUntil)||0,damage:Number(row.hp)-hp};
          await tx.query('UPDATE smd_world_entities SET hp=$3,death_count=$4,respawn_at=to_timestamp($5/1000.0),updated_at=now() WHERE zone_id=$1 AND entity_id=$2',[p.zone_id,p.target_id,hp,deathCount,respawnAt]);
          const body={success:true,step:input.step,done:remaining===0,entity};await tx.query('UPDATE smd_character_blade_combo SET remaining=$2,step=$3,next_at_ms=$4,last_result=$5::jsonb WHERE character_id=$1',[id,remaining,input.step,now+240,JSON.stringify(body)]);
          out=response(200,body);
        }
      }
    }
    await tx.query('COMMIT');committed=true;
  }catch(e){if(!committed)await tx.query('ROLLBACK');throw e}finally{tx.release()}
  if(entity)try{world?.publishEntity?.(entity,id)}catch(e){console.warn('Blade combo broadcast failed',e.message)}
  return out;
}
