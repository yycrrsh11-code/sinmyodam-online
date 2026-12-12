// Server-only API; no client-provided transition callbacks are permitted.
const copy=v=>JSON.parse(JSON.stringify(v));
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
export function validateOwned(owned,defs){
 if(!plain(owned)||Object.keys(owned).length>100)throw Error('invalid companion ownership');
 for(const [id,p] of Object.entries(owned)){
  if(!/^[A-Za-z0-9_:-]{1,100}$/.test(id)||!plain(p)||p.id!==id||!Object.hasOwn(defs.companions||{},p.monsterId)||!Number.isFinite(p.hp)||p.hp<=0)throw Error('invalid living companion');
 }
 return copy(owned);
}
export function projectCompanionAuthority(save,row){
 if(!row)return save;
 if(!save?.s||!plain(row.owned))throw Error('companion projection unavailable');
 return {...save,s:{...save.s,tamingV32:{...save.s.tamingV32,owned:copy(row.owned)}}};
}
// A one-time explicit enrollment uses a previously verified server snapshot, never an arbitrary save PUT.
export async function enrollCompanionAuthority(tx,characterId,verifiedOwned,defs){
 const owned=validateOwned(verifiedOwned,defs);
 const r=await tx.query('INSERT INTO smd_companion_authority(character_id,owned) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING revision',[characterId,JSON.stringify(owned)]);
 return r.rows.length===1;
}
export async function loadCompanionAuthority(tx,characterId,lock=false){
 const r=await tx.query('SELECT revision,owned FROM smd_companion_authority WHERE character_id=$1'+(lock?' FOR UPDATE':''),[characterId]);
 return r.rows[0]||null;
}
// Caller supplies an open transaction. The row lock and journal serialize mutations/retries.
// Acquisition/release needs its own server-validated command; ordinary combat can never add ownership.
export async function mutateCompanionAuthority(tx,characterId,actionId,save,defs,transition){
 if(typeof actionId!=='string'||! /^[A-Za-z0-9_:-]{1,160}$/.test(actionId)||typeof transition!=='function')throw Error('invalid action');
 const row=await loadCompanionAuthority(tx,characterId,true);if(!row)throw Error('companion authority not enrolled');
 const prior=(await tx.query('SELECT result FROM smd_companion_actions WHERE character_id=$1 AND action_id=$2',[characterId,actionId])).rows[0];
 if(prior)return {...prior.result,replayed:true};
 const current=projectCompanionAuthority(save,row),change=transition(current);
 if(!change?.success)return {success:false,reason:change?.reason||'rejected'};
 const next=validateOwned(change.save?.s?.tamingV32?.owned,defs);
 for(const [id,p] of Object.entries(next))if(!Object.hasOwn(row.owned,id)||row.owned[id].monsterId!==p.monsterId)throw Error('combat cannot create or replace companion');
 const updated=(await tx.query('UPDATE smd_companion_authority SET owned=$2::jsonb,revision=revision+1,updated_at=now() WHERE character_id=$1 RETURNING revision',[characterId,JSON.stringify(next)])).rows[0];
 if(!updated)throw Error('companion authority update failed');
 // Do not expose the full character save or allow caller mutation of the stored receipt.
 const result={success:true,revision:String(updated.revision),owned:next,details:change.result??change.results??null};
 await tx.query('INSERT INTO smd_companion_actions(character_id,action_id,result) VALUES($1,$2,$3::jsonb)',[characterId,actionId,JSON.stringify(result)]);
 return result;
}
