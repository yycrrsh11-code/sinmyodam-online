/* Approved fan spell packs. Server-confirmed cast IDs are shared by HTTP and WS. */
(()=>{
'use strict';
const names=Object.freeze({wind_blade:'toegwiju',fire_talisman:'taeul',lightning:'gangwi',thunder_seal:'hangma',whirlwind:'chuksa'});
const previous=Object.getOwnPropertyDescriptor(window,'sinmyodamSpellVfxCast');
let original=typeof previous?.get==='function'?null:previous?.value,spell=null,chuksa=null,canvas=null,ctx=null,raf=0,last=0,until=0;
const seen=new Map(),pending=new Map();
const status=window.__smdFanVfxStatus={ready:false,skills:Object.keys(names),casts:0,drawFrames:0,lastError:'',lastSkill:null};
function valid(p){return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)}
function point(p){return valid(p)?{x:p.x,y:p.y}:null}
function project(p){if(!valid(p))return null;try{return point(window.__smdProjectWorld?.(p.x,p.y))||point(window.__smdBellProjectWorld?.(p.x,p.y))}catch{return null}}
function selfPosition(){const s=window.localTest?.state,j=window.latestView125;return window.__smdRenderPosition?.()||s?.life?.pos||j?.life?.pos||j?.world?.pos}
function runtime(id){
 try{
  if(id==='whirlwind'){if(!chuksa)chuksa=window.ChuksagyeongVFX?.create?.({soundEnabled:false});chuksa?.setSoundEnabled?.(false)}
  else{if(!spell)spell=window.smdSpellVfx||window.ShinmyodamVFX?.create?.({soundEnabled:false});spell?.setSoundEnabled?.(false)}
  status.ready=!!(spell&&chuksa);return id==='whirlwind'?chuksa:spell;
 }catch(e){status.lastError=String(e?.message||e);return null}
}
function fit(){
 if(!canvas){if(!document.body)return false;canvas=document.createElement('canvas');canvas.id='sinmyodamFanVfxLayer';canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:12';document.body.append(canvas);ctx=canvas.getContext('2d')}
 if(!ctx)return false;const d=Math.min(window.devicePixelRatio||1,1.5),w=Math.max(1,Math.round(innerWidth*d)),h=Math.max(1,Math.round(innerHeight*d));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}ctx.setTransform(d,0,0,d,0,0);canvas.hidden=false;return true
}
function wake(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame)}
function attempt(e,points,key,remote){
 if(document.hidden)return false;
 const origin=point(points?.origin)||project(e.caster)||(!remote?project(selfPosition()):null);
 const target=e.id==='fire_talisman'?origin:point(points?.target)||project(e.target);
 if(!origin||!target){status.lastError='world projection not ready: '+e.id;return false}
 const fx=runtime(e.id);if(!fx){status.lastError=status.lastError||'original module unavailable: '+e.id;return false}
 try{
  const params={origin,target,targetId:key,dmg:0,hangmaDmg:0,paralyzed:false};
  if(e.id==='whirlwind')fx.cast(params);else fx.cast(names[e.id],params);
  seen.set(key,Date.now());pending.delete(key);until=Math.max(until,performance.now()+5200);status.casts++;status.lastSkill=e.id;status.lastError='';wake();return true
 }catch(err){status.lastError=String(err?.message||err);console.warn('Fan original cast failed',e.id,err);return false}
}
function receive(e,points,remote=false){
 if(!e||!Object.hasOwn(names,e.id)||e.phase!=='start'||document.hidden)return;
 // All five spells are basicHit procs. Online casts must use the server decision;
 // offline legacy preview still works with its own screen points.
 if(window.__smdWorldSocket?.ready&&!e.serverConfirmed)return;
 const now=Date.now(),key=String(e.eventId??e.key??(e.id+':'+e.at));
 for(const [k,t] of seen)if(now-t>20000)seen.delete(k);
 if(seen.has(key)||pending.has(key))return;
 while(seen.size>=256)seen.delete(seen.keys().next().value);
 if(!attempt(e,points,key,remote)){if(pending.size>=32)pending.delete(pending.keys().next().value);pending.set(key,{e,points,remote,expires:now+1800});wake()}
}
function frame(t){
 raf=0;if(document.hidden)return;
 for(const [key,p] of pending){if(Date.now()>p.expires)pending.delete(key);else attempt(p.e,p.points,key,p.remote)}
 if(fit()){
  const dt=last?Math.min(50,Math.max(0,t-last)):16;last=t;ctx.clearRect(0,0,innerWidth,innerHeight);
  for(const fx of [spell,chuksa])if(fx)try{fx.update(dt);fx.draw(ctx,{left:-200,right:innerWidth+200,top:-200,bottom:innerHeight+200});status.drawFrames++}catch(e){status.lastError=String(e?.message||e);console.warn('Fan render failed',e)}
 }
 if(t<until||pending.size)wake();else{last=0;if(canvas)canvas.hidden=true}
}
addEventListener('smd-confirmed-spell',ev=>receive({...ev.detail,serverConfirmed:true},null,false));
addEventListener('smd-world-message',ev=>{const m=ev.detail,e=m?.event;if(m?.type!=='combatEvent'||!e?.serverConfirmed||!Object.hasOwn(names,e.id))return;const self=String(e.sourceCharacterId)===String(window.__smdWorldSocket?.identity?.characterId);receive(e,null,!self)});
const dispatch=(e,j,p)=>{if(Object.hasOwn(names,e?.id)){receive(e,p,false);return}const f=typeof previous?.get==='function'?previous.get.call(window):original;return f?.(e,j,p)};
Object.defineProperty(window,'sinmyodamSpellVfxCast',{configurable:true,get:()=>dispatch,set(fn){if(fn===dispatch)return;if(typeof previous?.set==='function')previous.set.call(window,fn);else original=typeof fn==='function'?fn:null}});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;last=0;pending.clear();if(canvas)canvas.hidden=true}else if(performance.now()<until)wake()});
runtime('wind_blade');runtime('whirlwind');
})();
