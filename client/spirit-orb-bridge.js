/* Render server-authoritative fan spirit procs with the supplied SpiritOrbVFX pack. */
(() => {
  'use strict';
  const sprite = new Image();
  sprite.src = '/assets/embedded/'+(window.__smdOriginalSpirit?'77af67cd7f1e3e7f0996a0892946e05c6f59cf0e587386260315ae9b45d2e4e6':'b2a5d5fffa7641d698ebeccf7db4654b2c6684873865dbde85aa420d33555eb1')+'.png';
  const spirit = window.SpiritOrbVFX?.create?.({
    flipbookImage: sprite, cellSize: window.__smdOriginalSpirit?512:256, orbSize: 22,
    trailWidth: 3.5, curveAmount: 65, travelMs: 600
  });
  if (!spirit) { console.error('SpiritOrbVFX pack unavailable'); return; }

  let canvas, ctx, raf = 0, last = 0, activeUntil = 0, casterScreen = null;
  const pending = [];let launchAt=0,launchTarget=null,launchCaster=null;
  const position = p => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))
    ? { x: Number(p.x), y: Number(p.y) } : null;
  function project(p) {
    const q = position(p);
    if (!q) return null;
    try { return position(window.__smdProjectWorld?.(q.x, q.y)); }
    catch { return null; }
  }
  function ownPosition() {
    return position(window.__smdCurrentPosition?.())
      || position(window.latestView125?.life?.pos)
      || position(window.localTest?.state?.life?.pos);
  }
  function targetPosition(id) {
    const world = window.latestView125?.world || {};
    const monster = world.monsters?.find(m => String(m.id) === String(id || world.target));
    return monster ? position({ x: monster.wx ?? monster.x, y: monster.wy ?? monster.y }) : null;
  }
  function canvasReady() {
    if (canvas) return !!ctx;
    canvas = document.createElement('canvas');
    canvas.id = 'sinmyodamSpiritOrbLayer';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:12';
    document.body.append(canvas);
    ctx = canvas.getContext('2d');
    return !!ctx;
  }
  function frame(now) {
    raf = 0;
    if (document.hidden || !canvasReady()) return;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.round(innerWidth * scale));
    const h = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const dt = last ? Math.max(0, Math.min(0.05, (now - last) / 1000)) : 0;
    last = now;
    spirit.update(dt);if(launchAt&&Date.now()>=launchAt){const caster=project(launchCaster)||casterScreen,target=project(launchTarget);launchAt=0;if(caster&&target){casterScreen=caster;const duration=spirit.launch(caster,target);activeUntil=Math.max(activeUntil,performance.now()+duration+700);}}
    // Both depth passes use the pack's original geometry and sprites.
    // The game is rendered in one canvas, so this overlay cannot occlude its character pixels.
    const caster = casterScreen || { x: innerWidth / 2, y: innerHeight / 2 };
    spirit.renderBehindCharacter(ctx, caster);
    spirit.renderFront(ctx, caster, dt);
    if (now < activeUntil) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function wake() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
  function play(count, casterWorld, targetWorld) {
    if (document.hidden) return;
    const caster = project(casterWorld), target = project(targetWorld);
    if (!caster || !target) return;
    if (!sprite.complete || !sprite.naturalWidth) {
      pending.push({ count, casterWorld, targetWorld, until: Date.now() + 15000 });
      while (pending.length > 8) pending.shift();
      return;
    }
    try {
      spirit.spawnOrbs(Math.max(1, Math.min(5, Number(count) || 1)));
      launchAt=Date.now()+1000;launchCaster=casterWorld;launchTarget=targetWorld;casterScreen=caster;
      activeUntil=performance.now()+3000;if(canvas)canvas.hidden=false;
      wake();
    } catch (error) { console.warn('SpiritOrbVFX launch failed', error); }
  }
  sprite.addEventListener('load', () => {
    for (const q of pending.splice(0)) if (q.until > Date.now()) play(q.count, q.casterWorld, q.targetWorld);
  });
  sprite.addEventListener('error', () => { pending.length = 0; console.error('Spirit orb sprite failed to load'); });

  addEventListener('smd-world-message', event => {
    const msg = event.detail, fx = msg?.event;
    if (msg?.type !== 'combatEvent' || fx?.id !== 'fan_spirit' || fx.phase !== 'start') return;
    const own = window.__smdWorldSocket?.identity?.characterId;
    if (own != null && String(fx.sourceCharacterId) === String(own)) return;
    play(fx.count, fx.caster, fx.target);
  });
  const poll = setInterval(() => {
    const proc = window.__smdFanSpiritProc;
    if (!proc) return;
    window.__smdFanSpiritProc = null;
    if (proc.expires < Date.now()) return;
    play(proc.count, proc.caster||ownPosition(), proc.target||targetPosition(proc.targetId));
  }, 60);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0; last = 0; pending.length = 0;launchAt=0;
      if (canvas) { canvas.hidden = true; ctx?.clearRect(0, 0, canvas.width, canvas.height); }
    } else if (canvas) canvas.hidden = false;
  });
  window.__smdSpiritOrbVfxStatus = { loaded: () => !!sprite.naturalWidth, poll };
})();
