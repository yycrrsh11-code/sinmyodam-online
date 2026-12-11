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
  let width=0,height=0,dpr=1,last=performance.now(),started=false;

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
    requestAnimationFrame(draw);
  }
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
    fit();
    const dt=Math.max(0,Math.min(50,now-last));last=now;
    sword.update(dt);
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
    sword.draw(ctx,{left:-200,right:width+200,top:-200,bottom:height+200});
    requestAnimationFrame(draw);
  }

  let current=window.sinmyodamSpellVfxCast||null;
  const wrap=fn=>{
    if(typeof fn!=='function'||fn.__smdSwordWrapped)return fn;
    const wrapped=function(event,state,points){
      try{fn(event,state,points);}
      finally{
        const key=keyBySkill[event?.id];
        if(key&&event.phase==='start'&&points?.origin&&points?.target&&game){
          const r=game.getBoundingClientRect();
          const local=p=>({x:Number(p.x)-r.left,y:Number(p.y)-r.top});
          try{sword.cast(key,{origin:local(points.origin),target:local(points.target),targetId:event.eventId==null?undefined:String(event.eventId)});}
          catch(err){console.warn('Sword VFX cast skipped',err);}
        }
      }
    };
    Object.defineProperty(wrapped,'__smdSwordWrapped',{value:true});
    return wrapped;
  };
  Object.defineProperty(window,'sinmyodamSpellVfxCast',{
    configurable:true,get:()=>current,set:fn=>{current=wrap(fn);}
  });
  startDrawLoop();
})();
