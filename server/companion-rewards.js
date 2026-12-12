// Mirrors reward123 and passiveRollV31. Receipt is a pending entitlement, not delivery.
const validInt=v=>Number.isSafeInteger(v)&&v>=0;
export function planMonsterKillRewards(profile,rng=Math.random){
 if(!profile||!Array.isArray(profile.drops))throw Error('missing original reward profile');
 const roll=()=>{const n=rng();if(!Number.isFinite(n)||n<0||n>=1)throw Error('invalid random draw');return n};
 const result=[];
 const g=profile.goldRule;let gold=profile.gold;
 if(g){if(!validInt(g.guaranteed)||!(g.extraOneChance>=0&&g.extraOneChance<=1))throw Error('invalid gold rule');gold=g.guaranteed+(roll()<g.extraOneChance?1:0)}
 if(!validInt(gold))throw Error('invalid gold');
 if(gold>0)result.push({kind:'gold',quantity:gold});
 for(const d of profile.drops){const max=d.maxQuantityV3??d.quantity;
  if(typeof d.item!=='string'||!d.item||!validInt(d.quantity)||d.quantity<1||!validInt(max)||max<d.quantity||!(d.chance>=0&&d.chance<=1))throw Error('invalid drop');
  if(d.chance===1||roll()<d.chance)result.push({kind:'item',itemKey:d.item,quantity:d.quantity+Math.floor(roll()*(max-d.quantity+1))});
 }
 const passives=profile.passiveDropsV31||[];if(passives.length){let n=roll();for(const d of passives){if(typeof d.item!=='string'||!(d.chance>=0&&d.chance<=1))throw Error('invalid passive drop');n-=d.chance;if(n<0){result.push({kind:'passive',itemKey:d.item,quantity:1});break}}}
 return result;
}
// The hit transaction already holds the monster row lock. Unique death key is global, not per owner.
export async function recordCompanionKill(tx,job,entity,profiles,rng=Math.random){
 if(!job?.companionMeta?.id||!entity||entity.hp!==0||!(entity.damage>0)||Number(entity.deathCount)!==Number(job.deathCount)+1||!Number.isSafeInteger(Number(entity.deathCount)))return null;
 const existing=(await tx.query('SELECT rewards FROM smd_companion_kill_rewards WHERE zone_id=$1 AND entity_id=$2 AND death_count=$3',[entity.zoneId,entity.id,entity.deathCount])).rows[0];
 if(existing)return {created:false};
 const profile=profiles?.[entity.monsterId];if(!profile)throw Error('missing companion kill reward definition');
 const rewards=planMonsterKillRewards(profile,rng);
 const r=await tx.query('INSERT INTO smd_companion_kill_rewards(zone_id,entity_id,death_count,character_id,companion_id,monster_id,rewards,drop_x,drop_y) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) ON CONFLICT DO NOTHING RETURNING death_count',[entity.zoneId,entity.id,entity.deathCount,job.characterId,job.companionMeta.id,entity.monsterId,JSON.stringify(rewards),Number(entity.x),Number(entity.y)]);
 return {created:r.rows.length===1};
}
