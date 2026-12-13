import {splitPartyDrop} from './party-rewards.js';
const copy=v=>JSON.parse(JSON.stringify(v)),integer=v=>Number.isSafeInteger(v),point=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const fail=message=>Object.assign(Error(message),{code:409});
// Same stack/gear counting rule as V64 bagUsed.
export function rewardBagUsed(s,defs){
 const worn=new Set(Object.values(s.gear||{}));
 return Object.values(s.pet?.owned||{}).filter(it=>it.uid!==s.pet.equipped).length+Object.keys(s.items||{}).filter(id=>!worn.has(id)).length+Object.entries(s.inventory||{}).reduce((a,[k,n])=>a+(n>0?Math.ceil(n/(defs.life?.items?.[k]?.stack||Math.max(1,n))):0),0);
}
export function eligibleCompanionPickup(actor,drop,save,pet=null,canReach=()=>false){
 if(!point(actor)||!point(drop)||actor.zoneId!==drop.zoneId||!(actor.hp>0)||!save?.s)return false;
 const bow=actor.weapon==='test_bow'&&String(actor.id)===String(drop.ownerId);
 if(!pet)return dist(actor,drop)<=(bow?8:1.5);
 // Pet coordinates MUST be supplied by a trusted server movement controller, never a client request.
 const s=save.s,p=s.pet;
 if(!p?.equipped||!point(pet)||pet.id!==p.equipped||String(pet.ownerId)!==String(actor.id)||pet.zoneId!==actor.zoneId||!Object.hasOwn(p.owned||{},pet.id)||dist(pet,actor)>9||dist(actor,drop)>(bow?8:5)||dist(pet,drop)>.38)return false;
 return !!(drop.kind==='gold'?p.settings?.gold:p.settings?.items)&&canReach(pet,drop);
}
function originalOptions(t,equipment,randomInt){
 if(!t.rollOptions)return copy(t.options||[]);
 const pool=[...(equipment.optionPools?.[t.type]||[])],out=[],count=equipment.grades?.[t.grade-1]?.options;
 if(!integer(count)||count<0||count>pool.length)throw fail('장비 옵션 정의 오류');
 const draw=n=>{const v=randomInt(n);if(!integer(v)||v<0||v>=n)throw Error('invalid roll');return v};
 for(let i=0;i<count;i++){
  const key=pool.splice(draw(pool.length),1)[0],r=equipment.optionRanges?.[key],range=r?.ranges?.[t.grade-2],step=r?.step;
  if(!Array.isArray(range)||!Number.isFinite(step)||step<=0||!range.every(Number.isFinite)||range[1]<range[0])throw fail('장비 옵션 범위 오류');
  const [lo,hi]=range;out.push({[key]:Number((lo+draw(Math.round((hi-lo)/step)+1)*step).toFixed(6))});
 }
 return out;
}
// Pure mutation of a copy. Grant IDs are supplied by a trusted server UUID generator.
export function planCompanionGrant(save,defs,reward,now,makeId,randomInt){
 if(!save?.s||!integer(reward.quantity)||reward.quantity<1||!['gold','item','gear'].includes(reward.kind))throw fail('보상 데이터 오류');
 const next=copy(save),s=next.s,qty=reward.quantity,key=reward.itemKey;let item=null;
 if(reward.kind==='gold'){
  const gold=s.gold;if(!integer(gold)||gold<0||!integer(gold+qty))throw fail('엽전 잔액 오류');
  s.econ40??={version:1,created:{},burned:{},byStage:{},craftCount:{},audit:[],bless:null,dead:s.hp<=0,opening:gold};
  const e=s.econ40;e.created??={};e.byStage??={};e.audit??=[];
  e.created.monsterGold=(e.created.monsterGold||0)+qty;
  const n=Math.max(0,...Object.values(s.skills||{}).map(Number).filter(Number.isFinite)),stage=n<=30?'0~30':n<=60?'31~60':n<100?'61~99':'100+';
  const bucket=e.byStage[stage]??={created:0,burned:0};bucket.created+=qty;
  e.audit.push({at:now,category:'monsterGold',delta:qty,source:reward.dropId});e.audit=e.audit.slice(-300);s.gold+=qty;
 }else if(reward.kind==='gear'){
  const t=Object.hasOwn(defs.equipment?.templates||{},key)?defs.equipment.templates[key]:null;
  if(!t||qty!==1||!integer(t.grade)||t.grade<1||t.grade>5)throw fail('장비 보상 오류');
  const uid=makeId();if(typeof uid!=='string'||!uid||Object.hasOwn(s.items||{},uid))throw fail('장비 식별자 오류');
  item={...copy(t),options:originalOptions(t,defs.equipment,randomInt),uid,templateId:key,createdAt:now,dur40:[0,100,120,150,180,200][t.grade],wear40:0,origin40:{source:'drop',at:now,rule:'legacy-grade'}};
  s.items??={};s.items[uid]=item;s.itemLog??=[];s.itemLog.push({at:now,event:'획득',uid,templateId:key,actor:'펫 자동 습득'});
 }else{
  if(!Object.hasOwn(defs.life?.items||{},key)&&!Object.hasOwn(defs.catalog?.manuals||{},key))throw fail('미등록 아이템');
  s.inventory??={};const v=(s.inventory[key]||0)+qty;if(!integer(v)||v<0)throw fail('재료 수량 오류');s.inventory[key]=v;
 }
 if(reward.kind!=='gold'&&(!integer(defs.equipment?.bagCapacity)||rewardBagUsed(s,defs)>defs.equipment.bagCapacity))throw fail('가방 공간 부족');
 return {save:next,grant:{kind:reward.kind,itemKey:reward.kind==='gold'?null:key,quantity:qty,...(item?{item}:{} )}};
}
// Caller owns open transaction AND locks the typed drop and party cursor before calling.
// All recipients are locked in the same order; no partial delivery if any bag is full.
// This service is staged: do not expose until ALL save writers implement the grant revision protocol.
export async function grantCompanionDrop(tx,drop,receivers,cursor,defs,now,makeId,randomInt){
 if(drop.picked_at||!drop.companion_reward_kind)throw fail('이미 습득했거나 잘못된 보상');
 const prior=(await tx.query('SELECT result FROM smd_companion_pickup_receipts WHERE drop_id=$1',[drop.id])).rows[0];if(prior)return {...prior.result,replayed:true};
 const {shares,nextCursor}=splitPartyDrop(Number(drop.quantity),receivers,cursor);
 const ids=shares.map(v=>v.characterId).sort();
 const rows=(await tx.query('SELECT character_id,save_data FROM smd_character_saves WHERE character_id=ANY($1::uuid[]) ORDER BY character_id FOR UPDATE',[ids])).rows;
 const plans=shares.map(v=>{const row=rows.find(r=>String(r.character_id)===String(v.characterId));if(!row)throw fail('분배받을 캐릭터 저장 정보 없음');return {characterId:v.characterId,...planCompanionGrant(row.save_data,defs,{dropId:drop.id,kind:drop.companion_reward_kind,itemKey:drop.item_key,quantity:v.quantity},now,makeId,randomInt)}});
 const grants=[];
 for(const p of plans){
  const revision=(await tx.query('INSERT INTO smd_companion_grant_revisions(character_id,revision) VALUES($1,1) ON CONFLICT(character_id) DO UPDATE SET revision=smd_companion_grant_revisions.revision+1 RETURNING revision',[p.characterId])).rows[0]?.revision;
  if(revision==null)throw Error('grant revision missing');
  p.save.s.companionGrantRevision=String(revision);
  await tx.query('UPDATE smd_character_saves SET save_data=$2::jsonb,updated_at=now() WHERE character_id=$1',[p.characterId,JSON.stringify(p.save)]);
  const event={...p.grant,dropId:drop.id,at:now};
  await tx.query('INSERT INTO smd_companion_grant_events(character_id,revision,grant_data) VALUES($1,$2,$3::jsonb)',[p.characterId,String(revision),JSON.stringify(event)]);
  grants.push({characterId:p.characterId,revision:String(revision),...event});
 }
 const result={success:true,dropId:drop.id,grants,nextCursor};
 await tx.query('INSERT INTO smd_companion_pickup_receipts(drop_id,result) VALUES($1,$2::jsonb)',[drop.id,JSON.stringify(result)]);
 return result;
}
