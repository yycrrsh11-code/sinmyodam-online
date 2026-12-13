// Approved Pacheon runtime. Sword follow-up hits use existing basic-hit presentation.
(()=>{
'use strict';
let fx=null,cv=null,ctx=null,raf=0,last=0,until=0,activeTarget=null;
const seen=new Map(),pending=new Map(),bladeSeen=new Map();
const status=window.__smdWeaponVfxStatus={casts:0,drawFrames:0,bladeHits:0,lastError:''};
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
function project(p){if(!valid(p))return null;for(const f of [window.__smdProjectWorld,window.__smdBellProjectWorld]){try{const q=f?.(p.x,p.y);if(valid(q))return q}catch{}}return null}
function runtime(){try{if(!fx)fx=window.PacheonIlseomchangVFX?.create?.({soundEnabled:false});return fx}catch(e){status.lastError=String(e?.message||e);return null}}
function wake(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame)}
function attempt(e,key){
 const origin=project(e.caster),target=project(e.target);
 if(!origin||!target){status.lastError='world projection not ready';return false}
 const original=runtime();if(!original){status.lastError=status.lastError||'original module unavailable';return false}
 try{original.cast({origin,target,targetId:key});activeTarget=key;seen.set(key,Date.now());pending.delete(key);until=Math.max(until,performance.now()+3500);status.casts++;status.lastError='';window.__smdPacheonVfxStatus='original-ready';wake();return true}catch(err){status.lastError=String(err?.message||err);return false}
}
function play(e){
 if(e?.id!=='pacheon_ilseomchang'||e.phase!=='start'||document.hidden||typeof e.eventId!=='string'||!e.eventId)return;
 if(e.zoneId&&window.__smdCurrentZone?.()&&e.zoneId!==window.__smdCurrentZone())return;
 const now=Date.now();for(const [k,t] of seen)if(now-t>30000)seen.delete(k);
 if(seen.has(e.eventId)||pending.has(e.eventId))return;
 if(!attempt(e,e.eventId)){if(pending.size>=16)pending.delete(pending.keys().next().value);pending.set(e.eventId,{e,expires:now+1800});wake()}
}
function frame(t){
 raf=0;if(document.hidden)return;
 for(const [key,p] of pending){if(Date.now()>p.expires)pending.delete(key);else attempt(p.e,key)}
 if(fx&&t<until){
  try{
   if(!cv&&document.body){cv=document.createElement('canvas');cv.id='smdPacheonVfxLayer';cv.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:13';document.body.append(cv);ctx=cv.getContext('2d')}
   if(ctx){cv.hidden=false;const d=Math.min(window.devicePixelRatio||1,1.5),w=Math.max(1,Math.round(innerWidth*d)),h=Math.max(1,Math.round(innerHeight*d));if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,innerWidth,innerHeight);const dt=last?Math.min(50,Math.max(0,t-last)):16;last=t;fx.update(dt,activeTarget);fx.draw(ctx,{left:-200,right:innerWidth+200,top:-200,bottom:innerHeight+200});status.drawFrames++}
  }catch(e){status.lastError=String(e?.message||e)}
 }
 if(t<until||pending.size)wake();else{last=0;if(cv)cv.hidden=true}
}
function bladeHit(e){
 if(e?.id!=='blade_combo'||e.phase!=='impact'||typeof e.eventId!=='string'||!(Number(e.damage)>0)||!valid(e.target)||String(e.sourceCharacterId)!==String(window.__smdWorldSocket?.identity?.characterId)||document.hidden)return;
 const now=Date.now();for(const [k,t] of bladeSeen)if(now-t>30000)bladeSeen.delete(k);if(bladeSeen.has(e.eventId))return;bladeSeen.set(e.eventId,now);status.bladeHits++;
 window.sfx123?.confirmBasic?.({requestId:e.eventId,basicHit:true,basicAppliedDamage:Number(e.damage),basicWeaponGroup:'blade'});
 const s=window.localTest?.state;if(s&&Array.isArray(s.skillEvents)){
  const m=(window.localTest?.monsters||[]).find(v=>String(v.id)===String(e.targetId));
  s.skillEvents.push({id:'blade_combo',phase:'ink',at:now,hit:e.hit,results:[{targetId:e.targetId,monsterId:m?.monsterId,x:e.target.x,y:e.target.y,amount:Number(e.damage),critical:!!e.critical,outcome:'hit',dead:m?.hp<=0,dir:m?.dir||0}]});s.skillEvents=s.skillEvents.slice(-40);
 }
 window.dispatchEvent(new CustomEvent('smd-blade-combo-hit',{detail:e}));
}
addEventListener('smd-weapon-charge',e=>play(e.detail?.visual));
addEventListener('smd-world-message',e=>{const m=e.detail;if(m?.type!=='combatEvent'||m.characterId!==null)return;play(m.event);bladeHit(m.event)});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;last=0;until=0;pending.clear();if(cv)cv.hidden=true}});
runtime(); // Decode the original atlas before the first charge-triggered cast.
})();
