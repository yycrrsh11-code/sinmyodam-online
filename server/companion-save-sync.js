import {loadCompanionAuthority,projectCompanionAuthority} from './companion-storage.js';
export function parseGrantRevision(value){
 if(value==null)return 0n;
 if(typeof value!=='string'||!/^\d{1,19}$/.test(value)||BigInt(value)>9223372036854775807n)throw Object.assign(Error('보상 저장 버전 오류'),{code:400});
 return BigInt(value);
}
export function checkGrantRevision(incoming,server){
 const client=parseGrantRevision(incoming?.s?.companionGrantRevision),current=parseGrantRevision(server?.s?.companionGrantRevision);
 if(client!==current)throw Object.assign(Error('동행 보상 동기화 필요'),{code:409,companionSync:true});
 return current.toString();
}
// Caller holds transaction, and reads the same row used by grantCompanionDrop.
export async function prepareCompanionSave(tx,id,incoming){
 const prior=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1 FOR UPDATE',[id])).rows[0]?.save_data;
 const revision=checkGrantRevision(incoming,prior);
 const authority=await loadCompanionAuthority(tx,id,true);
 return { ...projectCompanionAuthority(incoming,authority),s:{...projectCompanionAuthority(incoming,authority).s,companionGrantRevision:revision} };
}
export async function readCompanionSync(tx,id,after){
 const revision=parseGrantRevision(after),saved=(await tx.query('SELECT save_data FROM smd_character_saves WHERE character_id=$1 FOR SHARE',[id])).rows[0]?.save_data;
 const current=parseGrantRevision(saved?.s?.companionGrantRevision);
 if(revision>current)throw Object.assign(Error('보상 저장 버전 오류'),{code:409});
 const authority=await loadCompanionAuthority(tx,id);
 const rows=(await tx.query('SELECT revision::text AS revision,grant_data FROM smd_companion_grant_events WHERE character_id=$1 AND revision>$2 ORDER BY revision LIMIT 100',[id,revision.toString()])).rows;
 let cursor=revision;const grants=rows.map(r=>{const v=parseGrantRevision(r.revision);if(v!==cursor+1n||v>current)throw Error('companion grant history gap');cursor=v;return {...r.grant_data,revision:r.revision}});
 if(cursor<current&&rows.length<100)throw Error('companion grant history incomplete');
 return {success:true,revision:current.toString(),grants,more:cursor<current,ownership:authority?{revision:String(authority.revision),owned:authority.owned}:null};
}
