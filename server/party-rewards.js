// Split integer drops without creating or losing units.
export function splitPartyDrop(quantity,ids,cursor=0){
  if(!Number.isSafeInteger(quantity)||quantity<1||!Array.isArray(ids)||ids.length<1||ids.length>2||new Set(ids).size!==ids.length)throw Error('잘못된 분배 정보');
  const n=ids.length,start=n===2&&Number(cursor)===1?1:0,base=Math.floor(quantity/n),extra=quantity%n;
  const shares=ids.map((id,i)=>({characterId:id,quantity:base+(((i-start+n)%n)<extra?1:0)})).filter(x=>x.quantity>0);
  return {shares,nextCursor:n===2?(start+extra)%2:start};
}
export function partyMasteryMultiplier(members,selfId){
  if(!Array.isArray(members)||members.length!==2)return 1;
  const self=members.find(x=>String(x.id)===String(selfId)),other=members.find(x=>String(x.id)!==String(selfId));
  return self?.online&&other?.online&&Number(self.hp)>0&&Number(other.hp)>0&&self.zoneId&&self.zoneId===other.zoneId?1.2:1;
}
