/* Connect the four spells and Chuksagyeong to the shipped effect packs. */
(() => {
  'use strict';

  const fanSpellById = Object.freeze({
    wind_blade: 'toegwiju',
    fire_talisman: 'taeul',
    lightning: 'gangwi',
    thunder_seal: 'hangma'
  });
  const fanIds = new Set([...Object.keys(fanSpellById), 'whirlwind']);
  const previous = Object.getOwnPropertyDescriptor(window, 'sinmyodamSpellVfxCast');
  const previousValue = typeof previous?.get === 'function'
    ? previous.get.call(window)
    : window.sinmyodamSpellVfxCast;
  const spellVfx = window.smdSpellVfx || window.ShinmyodamVFX?.create?.({ soundEnabled: false });
  const chuksaVfx = window.ChuksagyeongVFX?.create?.({ soundEnabled: false });
  if (!spellVfx || !chuksaVfx) {
    console.error('Fan VFX unavailable: approved spell or Chuksagyeong pack did not initialize');
    return;
  }
  spellVfx.setSoundEnabled?.(false);
  chuksaVfx.setSoundEnabled?.(false);

  let canvas, ctx, raf = 0, last = 0, activeUntil = 0;
  const feedbackItems = [];
  const seen = new Map();
  const confirmed = new Map();
  const dpr = () => Math.min(window.devicePixelRatio || 1, 1.5);
  const validPoint = p => p && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y));
  const localEventId = e => String(e?.eventId ?? e?.key ?? `${e?.id}:${e?.at ?? Date.now()}`).slice(0, 72);

  function ensureCanvas() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.id = 'sinmyodamFanVfxLayer';
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:12';
    document.body.append(canvas);
    ctx = canvas.getContext('2d');
  }

  function fit() {
    ensureCanvas();
    const scale = dpr();
    const width = Math.max(1, Math.round(innerWidth * scale));
    const height = Math.max(1, Math.round(innerHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
  }

  function pointOnScreen(p) {
    if (!validPoint(p)) return null;
    // Both the V64 spell callback and the shared world projector return
    // viewport coordinates, matching this full-screen overlay canvas.
    return { x: Number(p.x), y: Number(p.y) };
  }

  function worldPoint(p) {
    if (!validPoint(p)) return null;
    try {
      const q = window.__smdProjectWorld?.(Number(p.x), Number(p.y));
      return pointOnScreen(q) || null;
    } catch {
      return null;
    }
  }

  function currentWorldTarget() {
    const s = window.latestView125 || {};
    const life = s.life?.pos || s.world?.pos || {};
    const monster = s.world?.monsters?.find(m => String(m.id) === String(s.world?.target));
    return {
      caster: validPoint(life) ? { x: Number(life.x), y: Number(life.y) } : null,
      target: validPoint(monster) ? { x: Number(monster.x), y: Number(monster.y) } : null
    };
  }

  function sendRemoteCast(e) {
    const world = currentWorldTarget();
    const eventId = localEventId(e);
    window.__smdWorldSocket?.send({
      type: 'combatEvent',
      event: {
        id: e.id,
        phase: 'start',
        at: Number.isFinite(Number(e.at)) ? Number(e.at) : Date.now(),
        hit: Number(e.hit) || 0,
        caster: validPoint(e.caster) ? { x: Number(e.caster.x), y: Number(e.caster.y) } : world.caster,
        target: validPoint(e.target) ? { x: Number(e.target.x), y: Number(e.target.y) } : world.target,
        eventId
      }
    });
  }

  function castFan(e, points, remote = false) {
    if (!e || e.phase !== 'start' || !fanIds.has(e.id) || document.hidden) return;
    const now = Date.now();
    if(!remote&&!e.serverConfirmed&&now-(confirmed.get(e.id)||0)<2500)return;
    const dedupeKey = `${remote ? 'remote' : 'self'}:${e.id}:${localEventId(e)}`;
    for (const [key, time] of seen) if (now - time > 12000) seen.delete(key);
    if (seen.has(dedupeKey)) return;
    // Mark a cast only after valid coordinates and a successful runtime call.
    
    if (seen.size > 256) seen.delete(seen.keys().next().value);

    const caster = remote ? worldPoint(e.caster) : pointOnScreen(points?.origin) || worldPoint(e.caster) || worldPoint(currentWorldTarget().caster);
    const selfCast = e.id === 'fire_talisman';
    const target = selfCast
      ? caster
      : remote ? worldPoint(e.target || e.caster) : pointOnScreen(points?.target) || worldPoint(e.target) || caster;
    if (!caster || !target) return;
    try {
      const spell = fanSpellById[e.id];
      if (spell) spellVfx.cast(spell, { origin: caster, target, dmg: Number(e.damage) || undefined });
      else chuksaVfx.cast({ origin: caster, target, x: target.x, y: target.y, dmg: Number(e.damage) || undefined });
      seen.set(dedupeKey,now);if(e.serverConfirmed&&!remote)confirmed.set(e.id,now);
      activeUntil = performance.now() + 5200;
      wake();
      if (!remote) sendRemoteCast(e);
    } catch (error) {
      console.warn('Fan skill VFX cast failed', e.id, error);
    }
  }

  function drawFeedback(now) {
    const keep = [];
    for (const item of feedbackItems) {
      const age = now - item.start;
      if (age > 1150) continue;
      keep.push(item);
      const fade = 1 - age / 1150;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#14211ddd';
      ctx.shadowColor = item.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = item.color;
      const y = item.y - 28 - age * 0.022;
      ctx.strokeText(item.label, item.x, y);
      ctx.fillText(item.label, item.x, y);
      ctx.restore();
    }
    feedbackItems.splice(0, feedbackItems.length, ...keep);
  }

  function frame(now) {
    raf = 0;
    if (document.hidden) return;
    fit();
    if (!ctx) return;
    const dt = last ? Math.min(50, Math.max(0, now - last)) : 0;
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    spellVfx.update(dt);
    spellVfx.draw(ctx, { left: -200, right: innerWidth + 200, top: -200, bottom: innerHeight + 200 });
    chuksaVfx.update(dt);
    chuksaVfx.draw(ctx, { left: -200, right: innerWidth + 200, top: -200, bottom: innerHeight + 200 });
    drawFeedback(now);
    if (now < activeUntil || feedbackItems.length) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  function wake() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
  }

  addEventListener('smd-confirmed-spell',event=>{const e=event.detail;if(fanIds.has(e?.id))castFan({...e,serverConfirmed:true},{origin:worldPoint(e.caster),target:worldPoint(e.target)},false);});

  addEventListener('smd-world-message', event => {
    const message = event.detail;
    if (message?.type !== 'combatEvent' || !fanIds.has(message.event?.id)) return;
    if (String(message.characterId) === String(window.__smdWorldSocket?.identity?.characterId)) return;
    castFan(message.event, null, true);
  });

  addEventListener('smd-combat-feedback', event => {
    const detail = event.detail || {};
    const outcome = detail.outcome;
    const labels = { hit: detail.critical ? '치명타' : '적중', miss: '빗나감' };
    const label = String(detail.label || labels[outcome] || (outcome === 'blocked'
      ? /사거리|거리/.test(String(detail.reason || '')) ? '사거리 밖' : /대기|쿨타임/.test(String(detail.reason || '')) ? '공격 대기' : '공격 실패'
      : '공격 실패')).slice(0, 18);
    const colors = { hit: '#fff0c2', miss: '#c9d7d3', blocked: '#f0c588' };
    const point = worldPoint(detail.target) || worldPoint(currentWorldTarget().caster) || { x: innerWidth / 2, y: innerHeight / 2 };
    feedbackItems.push({ x: point.x, y: point.y, start: performance.now(), label, color: colors[outcome] || '#f0c588' });
    while (feedbackItems.length > 12) feedbackItems.shift();
    activeUntil = Math.max(activeUntil, performance.now() + 1150);
    wake();
  });

  const dispatch = (e, state, points) => {
    if (fanIds.has(e?.id)) {
      castFan(e, points, false);
      return;
    }
    // Preserve the existing scripture VFX adapter and the original game hook.
    const handler = typeof previous?.get === 'function' ? previous.get.call(window) : previousValue;
    return handler?.(e, state, points);
  };

  Object.defineProperty(window, 'sinmyodamSpellVfxCast', {
    configurable: true,
    get: () => dispatch,
    set: fn => {
      if (typeof previous?.set === 'function') previous.set.call(window, fn);
      else window.__smdOriginalSpellVfxCast = typeof fn === 'function' ? fn : null;
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    } else if (!document.hidden && performance.now() < activeUntil) wake();
  });

  window.__smdFanVfxStatus = { ready: true, skills: [...fanIds] };
})();
