/* Visual-only adapter for the approved five-skill sword VFX pack. */
(() => {
  'use strict';
  const keyBySkill = Object.freeze({
    double_slash: 'gwisin', shout: 'yeonhwan', crescent: 'wolyeong',
    body_guard: 'hwangeom', ghost_slash: 'gwimun'
  });
  const sword = window.ShinmyodamSwordVFX?.create({ soundEnabled: false });
  if (!sword) return;
  let game = null, layer = null, ctx = null;
  let width=0,height=0,dpr=1,last=0,started=false,raf=0,simElapsed=0;

  function startDrawLoop() {
    if (started) return;
    game = document.querySelector('#game');
    if (!game) { setTimeout(startDrawLoop, 50); return; }
    started = true;
    layer = document.createElement('canvas');
    ctx = layer.getContext('2d');
    layer.id = 'sinmyodamSwordVfxLayer';
    Object.assign(layer.style, {position:'fixed',pointerEvents:'none',zIndex:'13',left:'0',top:'0'});
    document.body.append(layer);
    layer.hidden=true;
  }
  function wake(){if(!raf&&ctx&&layer&&!document.hidden){last=0;layer.hidden=false;raf=requestAnimationFrame(draw)}}
  function fit() {
    const r=game.getBoundingClientRect();
    dpr=Math.min(window.devicePixelRatio||1,1.5);
    layer.style.left=r.left+'px';layer.style.top=r.top+'px';
    layer.style.width=r.width+'px';layer.style.height=r.height+'px';
    width=r.width;height=r.height;
    const w=Math.round(width*dpr),h=Math.round(height*dpr);
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h;}
  }
  function draw(now) {
    raf=0;if(document.hidden){layer.hidden=true;last=0;return}
    fit();
    const dt=last?Math.max(0,Math.min(50,now-last)):0;last=now;
    const result=sword.update(dt);simElapsed+=result?.hitHeld?dt*.15:dt;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
    sword.draw(ctx,{left:-200,right:width+200,top:-200,bottom:height+200});
    if(simElapsed<5000||Number(result?.stats?.active)>0)raf=requestAnimationFrame(draw);
    else {layer.hidden=true;last=0}
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;last=0;if(layer)layer.hidden=true}else if(simElapsed<5000||Number(sword.runtime?.stats?.().active)>0){if(simElapsed>0)wake()}});

  const seen=new Map(),confirmed=new Map();
  let current=window.sinmyodamSpellVfxCast||null;
  function dispatch(event,state,points){
    try { if(typeof current==='function')current(event,state,points); }
    finally {
      const key=keyBySkill[event?.id];
      if(key&&event.phase==='start'&&points?.origin&&points?.target){
        const now=Date.now(),eid=String(event.eventId??event.at??'');if(!event.serverConfirmed&&!event.remote&&now-(confirmed.get(event.id)||0)<2500)return;if(eid&&seen.has(eid))return;for(const [id,t] of seen)if(now-t>10000)seen.delete(id);
        if(!game)startDrawLoop();
        if(!game)return;
        const r=game.getBoundingClientRect();
        const local=p=>({x:Number(p.x)-r.left,y:Number(p.y)-r.top});
        try{sword.cast(key,{origin:local(points.origin),target:local(points.target),targetId:event.eventId==null?undefined:String(event.eventId)});simElapsed=0;wake();if(eid)seen.set(eid,now);if(event.serverConfirmed&&!event.remote){confirmed.set(event.id,now);window.__smdWorldSocket?.send({type:'combatEvent',event:{id:event.id,phase:'start',at:event.at,eventId:event.eventId,caster:event.caster,target:event.target}});}}
        catch(err){console.warn('Sword VFX cast skipped',err);}
      }
    }
  }
  // A callable hook must exist even if the foundation never assigns one.
  Object.defineProperty(window,'sinmyodamSpellVfxCast',{
    configurable:true,get:()=>dispatch,set:fn=>{if(fn!==dispatch)current=typeof fn==='function'?fn:null;}
  });
  function fromWorld(e,remote=false){if(!keyBySkill[e?.id]||e.phase!=='start')return;const origin=window.__smdProjectWorld?.(e.caster?.x,e.caster?.y),target=window.__smdProjectWorld?.(e.target?.x,e.target?.y);if(origin&&target)dispatch({...e,serverConfirmed:true,remote},null,{origin,target});}
  addEventListener('smd-confirmed-spell',e=>fromWorld(e.detail));
  addEventListener('smd-world-message',e=>{const m=e.detail;if(m?.type==='combatEvent'&&String(m.characterId)!==String(window.__smdWorldSocket?.identity?.characterId))fromWorld(m.event,true)});
  startDrawLoop();
})();
