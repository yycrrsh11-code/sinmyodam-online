// Open transaction. The unique death/index key and receipt lock prevent duplicate ground drops.
// Never enable until typed pickup (gold, gear and stackable) and client reward suppression are ready.
export async function materializeCompanionRewards(tx,key,equipment,now=Date.now()){
 const args=[key.zoneId,key.entityId,key.deathCount];
 const r=(await tx.query('SELECT * FROM smd_companion_kill_rewards WHERE zone_id=$1 AND entity_id=$2 AND death_count=$3 FOR UPDATE',args)).rows[0];
 if(!r)return {status:'missing'};
 if(r.delivered_at)return {status:'already-materialized'};
 if(r.drop_x==null||r.drop_y==null||!Number.isFinite(Number(r.drop_x))||!Number.isFinite(Number(r.drop_y))||!Array.isArray(r.rewards))throw Error('reward location unavailable');
 const party=(await tx.query('SELECT party_id FROM smd_world_party_members WHERE character_id=$1',[r.character_id])).rows[0]?.party_id||null,drops=[];
 for(let i=0;i<r.rewards.length;i++){
  const v=r.rewards[i];
  if(!Number.isSafeInteger(v.quantity)||v.quantity<1||!['gold','item','passive'].includes(v.kind)||v.kind!=='gold'&&typeof v.itemKey!=='string')throw Error('invalid reward');
  const kind=v.kind==='gold'?'gold':Object.hasOwn(equipment?.templates||{},v.itemKey)?'gear':'item';
  if(kind==='gear'&&v.quantity!==1)throw Error('invalid gear count');
  const itemKey=kind==='gold'?'__companion_gold__':v.itemKey;
  const row=(await tx.query('INSERT INTO smd_world_drops(zone_id,item_key,quantity,x,y,owner_character_id,owner_party_id,priority_until,companion_reward_kind,companion_reward_index,companion_reward_entity,companion_reward_death) VALUES($1,$2,$3,$4,$5,$6,$7,to_timestamp($8/1000.0),$9,$10,$11,$12) RETURNING id',[r.zone_id,itemKey,v.quantity,Number(r.drop_x),Number(r.drop_y),r.character_id,party,now+60000,kind,i,r.entity_id,r.death_count])).rows[0];
  if(!row)throw Error('drop insert failed');drops.push({id:row.id,kind,itemKey,quantity:v.quantity});
 }
 await tx.query('UPDATE smd_companion_kill_rewards SET delivered_at=now() WHERE zone_id=$1 AND entity_id=$2 AND death_count=$3',args);
 return {status:'materialized',drops};
}
