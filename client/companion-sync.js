(function(root){
'use strict';
const copy=v=>JSON.parse(JSON.stringify(v)),rev=v=>{if(v==null)return 0n;if(typeof v!=='string'||!/^\d{1,19}$/.test(v)||BigInt(v)>9223372036854775807n)throw Error('동행 보상 버전 오류');return BigInt(v)};
const integer=v=>Number.isSafeInteger(v);
function applySync(state,response){
 if(!state||!response?.success||!response.enabled)return false;
 const current=rev(state.companionGrantRevision),latest=rev(response.revision);
 if(latest<current)throw Error('동행 보상 서버 버전이 뒤처졌습니다');
 const next={gold:state.gold,inventory:copy(state.inventory||{}),items:copy(state.items||{}),econ40:state.econ40?copy(state.econ40):null,itemLog:copy(state.itemLog||[])};
 let cursor=current,changed=false;
 for(const g of response.grants||[]){
  const r=rev(g.revision);if(r<=cursor)continue;
  if(r!==cursor+1n||r>latest||!integer(g.quantity)||g.quantity<1)throw Error('동행 보상 순서 오류');
  if(g.kind==='gold'){
   if(!integer(next.gold)||next.gold<0||!integer(next.gold+g.quantity))throw Error('엽전 잔액 오류');
   const e=next.econ40??={version:1,created:{},burned:{},byStage:{},craftCount:{},audit:[],bless:null,dead:state.hp<=0,opening:next.gold};
   e.created??={};e.byStage??={};e.audit??=[];e.created.monsterGold=(e.created.monsterGold||0)+g.quantity;
   const n=Math.max(0,...Object.values(state.skills||{}).map(Number).filter(Number.isFinite)),stage=n<=30?'0~30':n<=60?'31~60':n<100?'61~99':'100+';
   (e.byStage[stage]??={created:0,burned:0}).created+=g.quantity;e.audit.push({at:g.at,category:'monsterGold',delta:g.quantity,source:g.dropId});e.audit=e.audit.slice(-300);next.gold+=g.quantity;
  }else if(g.kind==='item'){
   if(typeof g.itemKey!=='string'||!g.itemKey||['__proto__','constructor','prototype'].includes(g.itemKey))throw Error('보상 아이템 오류');
   const n=(next.inventory[g.itemKey]||0)+g.quantity;if(!integer(n)||n<0)throw Error('보상 수량 오류');next.inventory[g.itemKey]=n;
  }else if(g.kind==='gear'){
   const item=g.item;if(g.quantity!==1||typeof item?.uid!=='string'||!item.uid||Object.hasOwn(next.items,item.uid)||['__proto__','constructor','prototype'].includes(item.uid)||item.templateId!==g.itemKey)throw Error('장비 보상 오류');
   next.items[item.uid]=copy(item);next.itemLog.push({at:g.at,event:'획득',uid:item.uid,templateId:g.itemKey,actor:'펫 자동 습득'});
  }else throw Error('알 수 없는 보상');
  cursor=r;changed=true;
 }
 if(!response.more&&cursor!==latest)throw Error('누락된 동행 보상');
 const ownership=response.ownership;
 if(ownership&&(!ownership.owned||typeof ownership.owned!=='object'||Array.isArray(ownership.owned)))throw Error('동행 소유권 오류');
 const ownerRevision=ownership?rev(ownership.revision):null,priorOwner=state.companionOwnerRevision==null?-1n:rev(state.companionOwnerRevision);
 if(changed){state.gold=next.gold;state.inventory=next.inventory;state.items=next.items;state.itemLog=next.itemLog;if(next.econ40)state.econ40=next.econ40;state.companionGrantRevision=cursor.toString()}
 if(ownership&&ownerRevision>priorOwner){state.tamingV32??={};state.tamingV32.owned=copy(ownership.owned);state.companionOwnerRevision=ownerRevision.toString();changed=true}
 return changed;
}
let pending=null,lastAt=0,lastState=null,again=false;
async function sync(state,force=false){
 if(!root.__smdCompanionSyncEnabled||!state)return false;
 if(pending){if(force)again=true;await pending;return force?sync(state,true):false}
 if(!force&&lastState===state&&Date.now()-lastAt<1500)return false;
 pending=(async()=>{let changed=false,more=true,loops=0;while(more){if(++loops>100)throw Error('동행 보상 동기화 한도');const after=rev(state.companionGrantRevision).toString(),fetcher=root.__smdNativeFetch||root.fetch.bind(root);
 const r=await fetcher('/api/world/companion-sync?after='+encodeURIComponent(after),{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('동행 동기화 실패 (HTTP '+r.status+')');const j=await r.json();if(j.enabled!==true)throw Error('동행 동기화 서버 미준비');changed=applySync(state,j)||changed;more=!!j.more}lastState=state;lastAt=Date.now();return changed})();
 try{return await pending}finally{pending=null;again=false}
}
root.__smdCompanionSync={applySync,sync};
})(typeof window!=='undefined'?window:globalThis);
