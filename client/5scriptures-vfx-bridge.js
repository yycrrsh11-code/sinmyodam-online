/* Five approved scripture effects; existing compact sprite runtime retained. */
(function(){
  const original=!!window.ShinmyodamScripturesVFX?.SKILLS;const M=original?{soul_ring:'palmun',heal:'jeongsim',cleanse:'antojisinju',barrier:'palmun_geumsajin',divine_ring:'baeksal_jehae'}:{soul_ring:'palmun',heal:'heal',cleanse:'anto',barrier:'geumsajin',divine_ring:'baeksal'};
  let fx;try{fx=window.ShinmyodamScripturesVFX?.create()}catch(e){console.warn('Scripture VFX unavailable',e)} 
  if(!fx)return;
  let cv,ctx,last=0,raf=0;const seen=new Map(),confirmed=new Map();
  const pointOK=q=>q&&Number.isFinite(q.x)&&Number.isFinite(q.y);
  function project(w){
    if(!pointOK(w))return null;
    try{const q=window.__smdProjectWorld?.(w.x,w.y)||window.__smdBellProjectWorld?.(w.x,w.y);return pointOK(q)?q:null}catch{return null}
  }
  function frame(now){
    raf=0;
    if(!cv){cv=document.createElement('canvas');cv.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:12;pointer-events:none';document.body.append(cv);ctx=cv.getContext('2d')}
    if(!ctx){fx.clear();return}
    const d=Math.min(devicePixelRatio||1,1.5),w=Math.round(innerWidth*d),h=Math.round(innerHeight*d);
    if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
    ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,innerWidth,innerHeight);
    const dt=last?Math.min(.1,Math.max(0,(now-last)/1000)):0;last=now;fx.update(original?dt*1000:dt);fx.render(ctx);
    if(fx.getActiveCount()>0)raf=requestAnimationFrame(frame);else{last=0;cv.hidden=true}
  }
  function play(name,q){
    if(!pointOK(q)||document.hidden||fx.getActiveCount()>=16)return;
    if(q.x<-150||q.y<-150||q.x>innerWidth+150||q.y>innerHeight+150)return;
    fx.play(name,{...q,showValue:false});if(cv)cv.hidden=false;if(!raf)raf=requestAnimationFrame(frame);return true
  }
  function once(key){const now=Date.now();for(const [k,t] of seen){if(now-t>5000)seen.delete(k);else break}if(seen.has(key))return false;seen.set(key,now);if(seen.size>256)seen.delete(seen.keys().next().value);return true}
  function cast(e,o,t,remote,source){
    if(!e||!M[e.id]||e.phase!=='start')return;
    if(!remote&&!e.serverConfirmed&&Date.now()-(confirmed.get(e.id)||0)<2500)return;
    const key=[source||'self',e.id,e.eventId??e.key??e.at,e.phase,e.hit||0].join(':');
    const selfCentered=e.id==='divine_ring',support=e.id==='heal'||e.id==='cleanse';
    const q=remote?project(selfCentered?e.caster:(e.target||e.caster)):(selfCentered?o||project(e.caster):t||o||project(e.target||e.caster));
    if(!pointOK(q)||document.hidden||!once(key))return;if(!play(M[e.id],q))return;if(e.serverConfirmed&&!remote)confirmed.set(e.id,Date.now());
    if(!remote)window.__smdWorldSocket?.send({type:'combatEvent',event:{id:e.id,phase:'start',at:e.at,hit:e.hit||0,caster:e.caster,target:selfCentered?e.caster:e.target,eventId:e.key??e.eventId}});
  }
  const previous=Object.getOwnPropertyDescriptor(window,'sinmyodamSpellVfxCast');
  let orig=typeof previous?.get==='function'?previous.get.call(window):window.sinmyodamSpellVfxCast;
  function dispatch(e,j,c){
    if(M[e?.id])return cast(e,c?.origin,c?.target,false);
    const handler=typeof previous?.get==='function'?previous.get.call(window):orig;
    return handler?.(e,j,c);
  }
  Object.defineProperty(window,'sinmyodamSpellVfxCast',{configurable:true,get:()=>dispatch,set(f){if(f===dispatch)return;if(typeof previous?.set==='function')previous.set.call(window,f);else orig=typeof f==='function'?f:null}});
  addEventListener('smd-confirmed-spell',ev=>{const e=ev.detail;if(M[e?.id])cast({...e,serverConfirmed:true},project(e.caster),project(e.target),false);});
  addEventListener('smd-world-message',e=>{
    const m=e.detail;if(m?.type!=='combatEvent')return;
    if(m.event?.id==='fan_spirit')return;
    if(String(m.characterId)!==String(window.__smdWorldSocket?.identity?.characterId))cast(m.event,null,null,true,m.characterId);
  });
  window.__smdBellVfxStatus={original,ready:true,skills:Object.keys(M)};
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;last=0;fx.clear();if(cv)cv.hidden=true}});
})();
