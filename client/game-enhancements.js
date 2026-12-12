/* Server-backed V64 runtime bridge.  This file is kept outside game.html so the
 * foundation release can be restored on every Render build without losing the
 * online/mobile fixes. */
(() => {
  'use strict';
  const root = document.documentElement;
  // Capture the browser fetch before the legacy V64 page scripts initialize; some old game helpers replace window.fetch with a JSON-only wrapper that has no Response.status/ok fields.
  const nativeFetch = window.__smdNativeFetch || window.fetch.bind(window);
  window.__smdNativeFetch = nativeFetch;
  if(window.ShinmyodamVFX&&!window.smdSpellVfx){try{window.smdSpellVfx=window.ShinmyodamVFX.create({soundEnabled:true});}catch(e){console.warn('Spell VFX unavailable',e)}}
  const loading = document.getElementById('smd-entry-loading');
  const stageEl = loading?.querySelector('.smd-entry-stage');
  const percentEl = loading?.querySelector('.smd-entry-percent');
  const barEl = loading?.querySelector('.smd-entry-track i');
  const retryEl = loading?.querySelector('.smd-entry-retry');
  const reloadEl = loading?.querySelector('.smd-entry-reload');
  window.__smdStopInitialProgress?.();
  let percent = 0;
  let finished = false;
  let timedOut = false;
  let needsLogin = false;
  let needsReload = false;
  let activeStage = '서버 상태';

  const style = document.createElement('style');
  style.textContent = `
    #smd-entry-loading{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;background:radial-gradient(circle at 50% 20%,#35483b,#12241f 70%);color:#f5ead1;font-family:system-ui,sans-serif;padding:18px;transition:opacity .35s ease}
    #smd-entry-loading[hidden]{display:none}
    .smd-entry-card{width:min(430px,calc(100vw - 32px));text-align:center;background:linear-gradient(145deg,#f4e8ca,#dfc89b);color:#493b28;border:2px solid #9b783e;border-radius:16px;padding:24px 20px;box-shadow:0 15px 50px #0008}
    .smd-entry-mark{font-size:12px;letter-spacing:.35em;color:#8b6428;margin-bottom:5px}.smd-entry-card h2{margin:4px 0 8px;font-size:20px}.smd-entry-stage{min-height:1.4em;margin:0 0 16px;color:#67553a;font-size:14px}.smd-entry-track{height:16px;border:1px solid #9a7a45;border-radius:99px;background:#f5eddc;overflow:hidden;box-shadow:inset 0 2px 5px #7e602633}.smd-entry-track i{display:block;width:0;height:100%;border-radius:inherit;background:linear-gradient(90deg,#8d6730,#c09a4c,#8d6730);transition:width .25s ease;position:relative}.smd-entry-track i:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent,#fff8 45%,transparent 75%);animation:smd-shimmer 1.1s linear infinite}.smd-entry-percent{display:block;margin-top:10px;font-size:24px;color:#68491c}.smd-entry-retry,.smd-entry-reload{margin:14px 4px 0;min-height:44px;padding:8px 18px;border:1px solid #8c6a35;border-radius:9px;background:#f8eed5;color:#493b28;font:inherit;font-weight:700;touch-action:manipulation}.smd-entry-retry[hidden],.smd-entry-reload[hidden]{display:none}@keyframes smd-shimmer{to{transform:translateX(180%)}}
    #smd-remote-layer{position:fixed;inset:0;z-index:8;pointer-events:none}.smd-remote{position:absolute;transform:translate(-50%,-100%);display:grid;justify-items:center;gap:2px;filter:drop-shadow(0 2px 2px #0008);transition:left .18s linear,top .18s linear}.smd-remote[hidden]{display:none!important}.smd-remote .smd-remote-name{max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:2px 6px;border:1px solid #a99058;border-radius:6px;background:#f0e2c1e8;color:#4e3c25;font-size:11px}.smd-remote .smd-remote-sprite{display:block;width:56px;height:56px;background-repeat:no-repeat;background-color:transparent}.smd-remote .smd-remote-name{position:absolute;bottom:50px;left:50%;transform:translateX(-50%);white-space:nowrap}
    
    #smd-custom-dialog{position:fixed;z-index:2147483645;inset:0;display:grid;place-items:center;background:#0e1712a8;padding:18px}#smd-custom-dialog[hidden]{display:none}.smd-dialog-card{width:min(390px,calc(100vw - 32px));background:#f3e6c8;color:#4b3b27;border:2px solid #9b793f;border-radius:12px;padding:18px;box-shadow:0 12px 40px #0009}.smd-dialog-card p{margin:0 0 16px;white-space:pre-wrap;word-break:keep-all}.smd-dialog-actions{display:flex;justify-content:flex-end;gap:8px}.smd-dialog-actions button{min-height:44px;padding:7px 17px;border:1px solid #947342;border-radius:8px;background:#fbf0d5;color:#4b3b27;font:inherit}.smd-dialog-actions button.primary{background:#765a32;color:#fff7e8}
    select.smd-native-hidden{appearance:none!important;-webkit-appearance:none!important;color:transparent!important;text-shadow:0 0 0 transparent!important;background-image:none!important}
    @media(max-width:600px){#smd-chat{left:6px;right:6px}.smd-entry-card{padding:20px 16px}.smd-entry-card h2{font-size:18px}}
  `;
  document.head.append(style);

  const setProgress = (value, text) => {
    percent = Math.max(percent, Math.min(100, Math.round(value)));
    window.__smdInitialProgress?.(percent,text);
    if (percentEl) percentEl.textContent = `${percent}%`;
    if (barEl) barEl.style.width = `${percent}%`;
    if (stageEl && text) stageEl.textContent = text;
  };
  const failNotice = (message) => {
    if (finished || timedOut) return;
    timedOut = true;
    // Preserve the failed stage and its server response. Replacing it with a
    // generic timeout made every failure look like the same frozen loader.
    if (stageEl && message) stageEl.textContent = message;
    else if (stageEl && !stageEl.textContent) stageEl.textContent = '연결이 지연되고 있습니다. 잠시 후 다시 시도하세요.';
    if (retryEl) retryEl.hidden = false;
    if (reloadEl) reloadEl.hidden = false;
  };
  retryEl?.addEventListener('click', () => needsLogin ? location.assign('/') : needsReload ? location.reload() : boot());
  reloadEl?.addEventListener('click', () => location.reload());

  const currentState = () => window.latestView125 || {};
  const position = () => {
    const s = currentState();
    const p = window.__smdRenderPosition?.() || window.localTest?.state?.life?.pos || s.life?.pos || s.world?.pos || (Number.isFinite(s.x) && Number.isFinite(s.y) ? {x:s.x,y:s.y} : null);
    return {x:Number(p?.x)||0,y:Number(p?.y)||0,direction:Number.isInteger(p?.dir)?p.dir:(Number.isInteger(p?.direction)?p.direction:0)};
  };
  const zone = () => {
    const s = currentState();
    const candidates=[window.__smdRegionAt?.(),s.world?.yoki?.region?.id,s.world?.yoki?.regionId,s.world?.regionId,s.zoneId,s.world?.zoneId,s.world?.region?.id,s.world?.region,s.region?.id,s.region];return (candidates.find(x=>typeof x==='string'&&x.trim()&&x!=='field')||'field').slice(0,64);
  };
  window.__smdCurrentZone=zone;window.__smdCurrentPosition=position;
  const identity = {playerId:null,characterId:null,name:'모험가',zoneId:'field'};
  const remotes = new Map();
  let ws = null;
  let wsReady = false;
  let lastMove = 0;
  let retryTimer = null;
  let pickupTimer = null;
  let booting = false;
  const pendingPickups = new Set();

  const layer = document.createElement('div'); layer.id = 'smd-remote-layer'; document.body.append(layer);
  const addChat = () => {}; // Keep incoming presence harmless; the game owns its native chat UI.

  function renderRemote(data) {
    if (!data?.characterId || String(data.characterId)===String(identity.characterId)) return;
    let item=remotes.get(String(data.characterId));
    if(!item){ const el=document.createElement('div'); el.className='smd-remote'; el.innerHTML='<span class="smd-remote-name"></span><i class="smd-remote-sprite" aria-hidden="true"></i>'; layer.append(el); item={el,x:Number(data.x)||0,y:Number(data.y)||0,targetX:Number(data.x)||0,targetY:Number(data.y)||0,zoneId:data.zoneId}; remotes.set(String(data.characterId),item); }
    item.targetX=Number(data.x)||0; item.targetY=Number(data.y)||0; item.zoneId=String(data.zoneId||'field');if(data.state)item.state=data.state; const name=data.name||'접속자';if(item.name!==name){item.el.querySelector('.smd-remote-name').textContent=name;item.name=name}if(Number.isInteger(data.direction))item.direction=Math.max(0,Math.min(7,data.direction));if(data.gender==='male'||data.gender==='female')item.gender=data.gender;if(typeof data.weapon==='string')item.weapon=data.weapon;const hidden=item.zoneId!==zone();if(item.el.hidden!==hidden)item.el.hidden=hidden;wakeRemotes();
  }
  const remoteWeaponRows={test_sword:0,test_bell:1,test_bow:2,test_spear:3,test_fan:4,test_gourd:5};
  function paintRemoteSprite(item,t,moving){
    const gender=item.gender==='female'?'female':'male',group=currentState().weapons?.[item.weapon]?.group,weapon=remoteWeaponRows[item.weapon]??({blade:0,bell:1,bow:2,spear:3,fan:4,gourd:5}[group]??0),dead=item.state?.hp!=null&&Number(item.state.hp)<=0,act=dead?'death':item.attackUntil>t?'attack':moving?'walk':'idle',frames=act==='idle'?1:4,size=56,row=act==='death'?(item.direction||0):weapon*8+(item.direction||0),frame=act==='attack'?Math.min(3,Math.floor((t-item.attackAt)/100)):act==='walk'?Math.floor(t/125)%4:dead?3:0,key=[gender,act,row,frame].join(':');
    if(item.spriteKey===key)return;item.spriteKey=key;const el=item.el.querySelector('.smd-remote-sprite');el.style.backgroundImage='url(/assets/motions/'+(dead?'female':gender)+'/'+act+'.webp)';el.style.backgroundSize=(frames*size)+'px '+((dead?8:48)*size)+'px';el.style.backgroundPosition=(-frame*size)+'px '+(-row*size)+'px';
  }
  function removeRemote(id){ const item=remotes.get(String(id)); if(item){item.el.remove();remotes.delete(String(id));} }
  let remoteFrame=0,lastRemotePaint=0;
  function wakeRemotes(){if(!remoteFrame&&remotes.size&&!document.hidden)remoteFrame=requestAnimationFrame(paintRemotes)}
  function paintRemotes(t){
    remoteFrame=0;if(!remotes.size||document.hidden)return;wakeRemotes();
    if(t-lastRemotePaint<30)return;lastRemotePaint=t;
    const z=zone(),p=position(),canvas=document.getElementById('game'),r=canvas?.getBoundingClientRect(),scale=canvas&&canvas.width?Math.max(1,Math.min(2.2,canvas.clientWidth/canvas.width)):1;
    const cx=r?r.left+r.width/2:innerWidth/2,cy=r?r.top+r.height/2:innerHeight/2;
    for(const item of remotes.values()){
      const moving=Math.hypot(item.targetX-item.x,item.targetY-item.y)>.04;item.x+=(item.targetX-item.x)*.32;item.y+=(item.targetY-item.y)*.32;
      let q;try{q=window.__smdBellProjectWorld?.(item.x,item.y)}catch{}
      const x=Number.isFinite(q?.x)?q.x:cx+(item.x-p.x)*32*scale,y=Number.isFinite(q?.y)?q.y:cy+(item.y-p.y)*32*scale;
      const hidden=item.zoneId!==z||x<-100||x>innerWidth+100||y<-100||y>innerHeight+100;
      if(item.el.hidden!==hidden)item.el.hidden=hidden;if(hidden)continue;paintRemoteSprite(item,t,moving);
      const left=Math.round(x)+'px',top=Math.round(y)+'px';
      if(item.el.style.left!==left)item.el.style.left=left;if(item.el.style.top!==top)item.el.style.top=top;
    }
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(remoteFrame)cancelAnimationFrame(remoteFrame);remoteFrame=0}else wakeRemotes()});

  // Confirmed impact indicator: not a targeting control and not an HP bar.
  function installWeaknessMarker(){
    const markers=new Map(),seen=new Map();let raf=0;
    const sheet=document.createElement('style');
    sheet.textContent='.smd-weakness-marker{position:fixed;z-index:11;pointer-events:none;transform:translate(-50%,-100%);display:grid;justify-items:center;gap:2px;white-space:nowrap;color:#e9c675;text-shadow:0 1px 2px #231910,1px 0 2px #231910,-1px 0 2px #231910;font:700 11px system-ui,sans-serif}.smd-weakness-cross{width:16px;height:16px;border:1px solid #ebcb82;border-radius:50%;position:relative;box-shadow:0 0 4px #372718}.smd-weakness-cross:before,.smd-weakness-cross:after{content:"";position:absolute;background:#ebcb82;left:50%;top:50%;transform:translate(-50%,-50%)}.smd-weakness-cross:before{width:22px;height:1px}.smd-weakness-cross:after{width:1px;height:22px}';
    document.head.append(sheet);
    function remove(id){markers.get(id)?.el.remove();markers.delete(id)}
    function draw(t){
      raf=0;
      for(const [id,m] of markers){
        if(document.hidden||m.zoneId!==zone()||t>=m.end){remove(id);continue}
        const mob=(window.localTest?.monsters||[]).find(x=>String(x.id)===m.targetId);
        const generation=Number(mob?.deathCount);
        if(mob&&Number.isFinite(generation)&&generation>m.deathCount){remove(id);continue}
        const live=mob&&Number(mob.hp)>0&&Number.isFinite(mob.wx)&&Number.isFinite(mob.wy);
        const loc=live?{x:mob.wx,y:mob.wy}:m.target;
        let q=null;try{q=window.__smdProjectWorld?.(loc.x,loc.y)||window.__smdBellProjectWorld?.(loc.x,loc.y)}catch{}
        const valid=q&&Number.isFinite(q.x)&&Number.isFinite(q.y)&&q.x>=-20&&q.x<=innerWidth+20&&q.y>=0&&q.y<=innerHeight+20;
        m.el.style.visibility=valid?'visible':'hidden';
        if(valid){const age=(t-m.start)/m.duration;m.el.style.left=q.x+'px';m.el.style.top=(q.y-35-6*age)+'px';m.el.style.opacity=String(Math.min(1,Math.max(0,(1-age)*4)))}
      }
      if(markers.size)raf=requestAnimationFrame(draw);
    }
    function add(e){
      if(!e||e.id!=='bow_weakness'||typeof e.eventId!=='string'||e.eventId.length>200||e.zoneId!==zone()||typeof e.targetId!=='string'||!Number.isFinite(e.target?.x)||!Number.isFinite(e.target?.y)||!Number.isFinite(e.deathCount)||document.hidden)return;
      const now=performance.now();for(const [k,v] of seen)if(now-v>15000)seen.delete(k);
      if(seen.has(e.eventId))return;seen.set(e.eventId,now);if(seen.size>256)seen.delete(seen.keys().next().value);
      if(markers.size>=8)remove(markers.keys().next().value);
      const el=document.createElement('div'),label=document.createElement('span'),cross=document.createElement('i');
      el.className='smd-weakness-marker';label.textContent='약점 포착';cross.className='smd-weakness-cross';el.append(label,cross);el.style.visibility='hidden';document.body.append(el);
      markers.set(e.eventId,{el,zoneId:e.zoneId,targetId:e.targetId,target:e.target,deathCount:e.deathCount,start:now,end:now+850,duration:850});
      if(!raf)raf=requestAnimationFrame(draw);
    }
    window.addEventListener('smd-bow-weakness',e=>add(e.detail));
    window.addEventListener('smd-world-message',e=>{const m=e.detail;if(m?.type==='combatEvent'&&m.characterId===null&&m.event?.id==='bow_weakness')add(m.event)});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;for(const id of markers.keys())remove(id)}});
  }
  installWeaknessMarker();
  const environmentBadge=document.createElement('div');
  environmentBadge.id='smd-environment-badge';
  environmentBadge.style.cssText='position:fixed;z-index:8;top:calc(env(safe-area-inset-top) + 4px);left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:4px;padding:2px 7px;border:1px solid #b99a5c;border-radius:999px;background:#101916c9;color:#f1dfba;font:600 9px system-ui,sans-serif;pointer-events:none;white-space:nowrap;box-shadow:0 1px 4px #0005';
  document.body.append(environmentBadge);
  const smdEnvironment=(()=>{
    const cycleMs=60*60*1000,dayMs=40*60*1000,weatherMs=12*60*1000;
    const weatherNames=['맑음','비','안개','바람','눈'],weatherGlyphs=['☀','☂','霧','風','❄'],statBase=new WeakMap(),statPhase=new WeakMap();
    let environmentBadgeKey=null;
    const hash=text=>{let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return h>>>0};
    function state(){
      const now=Date.now(),within=((now%cycleMs)+cycleMs)%cycleMs,night=within>=dayMs;
      const s=currentState(),region=String(s.world?.yoki?.region?.id||s.world?.yoki?.regionId||s.world?.regionId||s.zoneId||'forest');
      const bucket=Math.floor(now/weatherMs),roll=hash(region+':'+bucket)%100;
      const weather=roll<48?0:roll<65?1:roll<82?2:roll<94?3:4;
      const blend=night?Math.min(1,(within-dayMs)/(2*60*1000)):within<2*60*1000?1-within/(2*60*1000):0;
      return{night,weather:weatherNames[weather],weatherIndex:weather,blend,region,bucket};
    }
    function applyToMonsters(list){
      if(!Array.isArray(list))return;const night=state().night;
      for(const m of list){if(!m||typeof m!=='object')continue;let base=statBase.get(m);if(!base){base={damage:Number(m.enemyDamage)||0,range:Number(m.enemyRange133)||1.5};statBase.set(m,base)}
        if(statPhase.get(m)===night)continue;
        m.enemyDamage=Math.max(0,Math.round(base.damage*(night?1.2:1)));
        m.enemyRange133=base.range*(night?1.12:1);statPhase.set(m,night);
      }
    }
    function paintWorld(ctx,now=performance.now()){
      if(!ctx?.canvas)return;const st=state(),w=ctx.canvas.width,h=ctx.canvas.height;
      const badgeKey=(st.night?5:0)+st.weatherIndex;
      if(environmentBadgeKey!==badgeKey){environmentBadge.innerHTML='<span aria-hidden="true">'+(st.night?'☾':'☼')+'</span><span>'+(st.night?'밤':'낮')+'</span><i>·</i><span aria-hidden="true">'+weatherGlyphs[st.weatherIndex]+'</span><span>'+st.weather+'</span>';environmentBadgeKey=badgeKey;}
      ctx.save();ctx.setTransform(1,0,0,1,0,0);
      if(st.blend>.001){ctx.fillStyle='rgba(12,19,48,'+(0.30*st.blend)+')';ctx.fillRect(0,0,w,h);const glow=ctx.createRadialGradient(w*.53,h*.49,0,w*.53,h*.49,Math.min(w,h)*.52);glow.addColorStop(0,'rgba(56,70,111,'+(.16*st.blend)+')');glow.addColorStop(1,'rgba(15,21,48,0)');ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)}else{ctx.fillStyle='rgba(238,195,123,.035)';ctx.fillRect(0,0,w,h)}
      const phase=now/1000;
      if(st.weatherIndex===1){ctx.strokeStyle='rgba(201,220,219,.24)';ctx.lineWidth=Math.max(1,w/1000);for(let i=0;i<54;i++){let x=((i*7919%997)/997*w+phase*(55+i%7*8))%w,y=((i*3571%991)/991*h+phase*(125+i%9*14))%h;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-w*.006,y+h*.027);ctx.stroke()}}
      else if(st.weatherIndex===2){let fog=ctx.createLinearGradient(0,h*.18,0,h);fog.addColorStop(0,'rgba(206,209,186,.02)');fog.addColorStop(.55,'rgba(207,213,194,.17)');fog.addColorStop(1,'rgba(207,213,194,.04)');ctx.fillStyle=fog;ctx.fillRect(0,0,w,h)}
      else if(st.weatherIndex===3){ctx.strokeStyle='rgba(218,205,158,.28)';ctx.lineWidth=Math.max(1,w/1100);for(let i=0;i<18;i++){let x=((i*6827%991)/991*w+phase*(24+i%4*9))%w,y=((i*2713%983)/983*h+Math.sin(phase+i)*h*.015)%h;ctx.beginPath();ctx.ellipse(x,y, w*.009,h*.002,Math.sin(phase*.6+i)*.2,0,Math.PI*2);ctx.stroke()}}
      else if(st.weatherIndex===4){ctx.fillStyle='rgba(245,240,224,.48)';for(let i=0;i<34;i++){let x=(i*4787%997)/997*w,y=((i*3181%983)/983*h+phase*(18+i%5*8))%h,r=Math.max(1,w*.0016);ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}}
      ctx.restore();
    }
    return{state,isNight:()=>state().night,isRain:()=>state().weather==='비',applyToMonsters,paintWorld};
  })();
  window.smdEnvironment=smdEnvironment;


  let connecting=null, reconnectStopped=false;
  function scheduleReconnect(){
    if(reconnectStopped||retryTimer||!identity.characterId||wsReady)return;
    retryTimer=setTimeout(()=>{retryTimer=null;if(!wsReady&&!reconnectStopped)connectSocket()},1800);
  }
  function connectSocket(){
    if(wsReady&&ws?.readyState===1)return Promise.resolve(true);
    if(connecting)return connecting;
    if(reconnectStopped)return Promise.resolve(false);
    if(retryTimer){clearTimeout(retryTimer);retryTimer=null}
    connecting=new Promise(resolve=>{
      const proto=location.protocol==='https:'?'wss':'ws';
      let socket,done=false,timeout;
      const finish=v=>{if(!done){done=true;clearTimeout(timeout);resolve(v)}};
      try{socket=new WebSocket(`${proto}://${location.host}/ws`);ws=socket;wsReady=false}catch{finish(false);return}
      timeout=setTimeout(()=>{if(!done){try{socket.close()}catch{}finish(false)}},12000);
      socket.addEventListener('open',()=>{if(ws!==socket)return;try{socket.send(JSON.stringify({type:'auth',playerId:identity.playerId,characterId:identity.characterId,zoneId:zone()}))}catch{try{socket.close()}catch{}finish(false)}});
      socket.addEventListener('message',ev=>{if(ws!==socket)return;let m;try{m=JSON.parse(ev.data)}catch{return}if(m.type==='ready'){wsReady=true;identity.zoneId=m.zoneId||identity.zoneId;lastMove=0;sendMove();setProgress(82,'WebSocket 연결 완료 · 월드 동기화 중…');finish(true)}else if(m.type==='join'||m.type==='presence'||m.type==='move'||m.type==='playerState'){renderRemote(m)}else if(m.type==='leave'){removeRemote(m.characterId||m.playerId)}else if(m.type==='chat'){addChat(m.name||'이용자',m.text||'')}else if(m.type==='combatEvent'&&m.event?.phase==='start'){const item=remotes.get(String(m.characterId));if(item){item.attackAt=performance.now();item.attackUntil=item.attackAt+400;wakeRemotes()}}window.dispatchEvent(new CustomEvent('smd-world-message',{detail:m}))});
      socket.addEventListener('error',()=>{if(ws!==socket)return;wsReady=false;try{socket.close()}catch{}finish(false);scheduleReconnect()});
      socket.addEventListener('close',ev=>{if(ws!==socket)return;wsReady=false;for(const id of remotes.keys())removeRemote(id);if([4001,4009,1008].includes(ev.code))reconnectStopped=true;finish(false);scheduleReconnect()});
    }).finally(()=>{connecting=null;if(!wsReady)scheduleReconnect()});
    return connecting;
  }
  window.__smdWorldSocket={send(m){if(!wsReady||!ws||ws.readyState!==1)return false;try{ws.send(JSON.stringify(m));return true}catch{return false}},get ready(){return wsReady&&ws?.readyState===1},get identity(){return identity;},get peers(){return remotes;}};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!wsReady)scheduleReconnect()});
  window.addEventListener('online',()=>{if(!wsReady)scheduleReconnect()});
  window.addEventListener('beforeunload',()=>{reconnectStopped=true;if(retryTimer)clearTimeout(retryTimer);try{ws?.close()}catch{}},{once:true});
  function sendMove(){ const now=performance.now(); if(!wsReady||!ws||ws.readyState!==1||now-lastMove<120)return; lastMove=now; const p=position(); const z=zone(); if(z!==identity.zoneId)identity.zoneId=z; ws.send(JSON.stringify({type:'move',playerId:identity.playerId,characterId:identity.characterId,zoneId:z,x:p.x,y:p.y,direction:p.direction})); }
  let worldRequestWrapped=false;
  const worldRequestHook=setInterval(()=>{if(worldRequestWrapped||typeof window.worldRequest!=='function')return;const original=window.worldRequest;window.worldRequest=function(q){const result=original.call(this,q);if(q?.kind==='lifeMove')sendMove();return result};worldRequestWrapped=true;clearInterval(worldRequestHook)},100);
  setInterval(sendMove,120);
  // Reconnect only after initial entry; never let a background retry hold the loader.

  let pickupBusy=false;
  async function pickupNearby(){
    if(!identity.characterId||!wsReady||pickupBusy||document.hidden||!(Number(window.localTest?.state?.hp)>0))return;pickupBusy=true;
    const p=position(); const z=zone();
    try{ const r=await nativeFetch(`/api/world/drops?zoneId=${encodeURIComponent(z)}`,{credentials:'same-origin',signal:AbortSignal.timeout(5000)}); if(!r.ok)return; const data=await r.json(); if(zone()!==z||document.hidden)return;for(const d of data.items||[]){const id=String(d.id);if(pendingPickups.has(id))continue;const weapon=window.localTest?.state?.weapon,bow=weapon==='test_bow'||currentState().weapons?.[weapon]?.group==='bow',radius=bow&&String(d.ownerCharacterId)===String(identity.characterId)?8:1.5;if(Math.hypot(Number(d.x)-p.x,Number(d.y)-p.y)>radius)continue;if(pendingPickups.size>=4)break;pendingPickups.add(id);nativeFetch(`/api/world/drops/${id}/pickup`,{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',signal:AbortSignal.timeout(5000)}).then(async x=>{if(x.ok){const j=await x.json();const own=(j.receivers||[]).find(v=>String(v.characterId)===String(identity.characterId)),quantity=Number(own?.quantity)||0;if(!quantity)return;const t=document.createElement('div');t.textContent=`${j.itemKey||'아이템'} ${quantity}개를 분배받았습니다`;t.style.cssText='position:fixed;left:50%;bottom:120px;transform:translateX(-50%);z-index:40;background:#f0e2c5;color:#4b3b27;border:1px solid #9a7b47;border-radius:7px;padding:7px 12px;pointer-events:none';document.body.append(t);setTimeout(()=>t.remove(),2200);} }).catch(()=>{}).finally(()=>pendingPickups.delete(id));} }catch{}finally{pickupBusy=false}
  }
  window.addEventListener('smd-world-message',e=>{const m=e.detail;if(m?.type==='partyLootReceived'&&Number(m.quantity)>0)window.uxNotice3?.(String(m.itemKey)+' '+Number(m.quantity)+'개 파티 분배')});
  pickupTimer=setInterval(pickupNearby,700);

  function dialog(message, ask=false){
    let box=document.getElementById('smd-custom-dialog'); if(!box){box=document.createElement('div');box.id='smd-custom-dialog';box.hidden=true;box.innerHTML='<div class="smd-dialog-card"><p></p><div class="smd-dialog-actions"><button data-cancel>취소</button><button class="primary" data-ok>확인</button></div></div>';document.body.append(box);}
    box.querySelector('p').textContent=String(message);box.querySelector('[data-cancel]').hidden=!ask;box.hidden=false;const close=answer=>{box.hidden=true;return answer};box.querySelector('[data-ok]').onclick=()=>close(true);box.querySelector('[data-cancel]').onclick=()=>close(false);setTimeout(()=>box.querySelector(ask?'[data-ok]':'[data-cancel]')?.focus(),0);return true;
  }
  const nativeAlert=window.alert,nativeConfirm=window.confirm;
  window.alert=message=>{dialog(message,false);};
  // Keep destructive and purchase confirmations fail-closed until each game
  // action is migrated to an asynchronous in-page dialog with an explicit
  // continuation callback. Never silently approve a native confirm call.
  window.confirm=nativeConfirm;
  window.addEventListener('beforeunload',()=>{window.alert=nativeAlert;window.confirm=nativeConfirm;clearInterval(pickupTimer);});
  document.addEventListener('pointerdown',e=>{const select=e.target.closest?.('select');if(!select||select.dataset.smdCustom)return;e.preventDefault();select.dataset.smdCustom='1';select.classList.add('smd-native-hidden');const values=[...select.options].map(o=>({value:o.value,label:o.textContent,selected:o.selected}));const holder=document.createElement('div');holder.className='smd-custom-dialog';holder.style.cssText='position:fixed;inset:0;z-index:2147483644;background:#0e1712a8;display:grid;place-items:end center;padding:12px';holder.innerHTML='<div style="width:min(460px,100%);max-height:70vh;overflow:auto;background:#f3e6c8;border:2px solid #9b793f;border-radius:12px;padding:10px;color:#4b3b27"></div>';const list=holder.firstElementChild;values.forEach(v=>{const b=document.createElement('button');b.type='button';b.textContent=v.label;b.style.cssText='display:block;width:100%;min-height:46px;text-align:left;margin:3px 0;padding:8px 10px;background:'+(v.selected?'#d6bd87':'#fbf0d5')+';border:1px solid #b2935e;border-radius:7px;color:#4b3b27;font:inherit';b.onclick=()=>{select.value=v.value;select.dispatchEvent(new Event('change',{bubbles:true}));holder.remove();select.classList.remove('smd-native-hidden');delete select.dataset.smdCustom};list.append(b)});holder.addEventListener('click',e=>{if(e.target===holder){holder.remove();select.classList.remove('smd-native-hidden');delete select.dataset.smdCustom}});document.body.append(holder);},true);
  document.addEventListener('click',e=>{const b=e.target.closest?.('button');if(!b)return;const text=b.textContent||'';if(/길들이기|조련/.test(text))window.__smdLastTameClick=performance.now();},true);
  const hideMaterialBanner=()=>{for(const id of ['uxNotice3','resourceToast122','craftNotice136']){const el=document.getElementById(id);if(!el)continue;const text=el.textContent||'';if(/재료 획득|연속 채집|연속 제작|제작 완료/.test(text)){el.hidden=true;el.setAttribute('aria-hidden','true');}}};
  const originalNotice=window.uxNotice3;
  if(typeof originalNotice==='function') window.uxNotice3=(message,...args)=>{if(/재료 획득|연속 채집|연속 제작|제작 완료/.test(String(message)))return;return originalNotice.call(window,message,...args)};
  setInterval(hideMaterialBanner,250);
  // Keep native target, range, channel and disabled-button rules intact.
  // Only suppress unsolicited dedicated error banners, never the taming panel.
  const tameErrorTimer=setInterval(()=>{const recent=performance.now()-(window.__smdLastTameClick||0)<1500;if(!recent)document.querySelectorAll('[data-tame-error]').forEach(el=>{if(/슬롯|가득|불가능|이미 데리고/.test(el.textContent||''))el.hidden=true})},500);
  const tameGateStyle=document.createElement('style');
  tameGateStyle.textContent='html:not([data-smd-gourd]) #tameAction32{display:none!important}';
  document.head.append(tameGateStyle);

  // Replace the artwork in each native menu tile. Do not prepend a second icon:
  // that caused overlapping artwork on mobile.
  const menuIconSources=Object.freeze({
    stat:'/assets/ui-icons/character.webp', gear:'/assets/ui-icons/equipment.webp',
    bag:'/assets/ui-icons/bag.webp', tech:'/assets/ui-icons/technique.webp',
    combat:'/assets/ui-icons/combat-training.webp', life:'/assets/ui-icons/life-training.webp',
    work:'/assets/ui-icons/life.webp', elixir52:'/assets/ui-icons/elixir.webp',
    pet:'/assets/ui-icons/companion.webp', taming32:'/assets/ui-icons/taming.webp',
    codex:'/assets/ui-icons/bestiary.webp', map:'/assets/ui-icons/world-map.webp',
    residents:'/assets/ui-icons/residents.webp', party63:'/assets/ui-icons/party.webp'
  });
  const menuIcons14=Object.freeze(Object.fromEntries(
    Object.entries(menuIconSources).map(([key,url])=>[key,url+'?v=menu14-20261212'])
  ));
  let activeIcons14=menuIcons14;
  Object.defineProperty(window,'uxIcons3',{
    configurable:true,
    get:()=>activeIcons14,
    set:incoming=>{activeIcons14={...(incoming && typeof incoming==='object'?incoming:{}),...menuIcons14}}
  });
  const iconStyle=document.createElement('style');
  iconStyle.textContent='#paper .menuGrid115 button .menuArt115{width:34px!important;height:34px!important;object-fit:contain} @media(max-width:600px){#paper .menuGrid115 button .menuArt115{width:30px!important;height:30px!important}}';
  document.head.append(iconStyle);
  const menuIconObserver=new MutationObserver(()=>{
    for(const button of document.querySelectorAll('.menuGrid115 button')){
      const key=button.getAttribute('data-open115')||(button.hasAttribute('data-elixir52')?'elixir52':null);
      const img=button.querySelector('img.menuArt115');
      const desired=menuIcons14[key];
      if(img&&desired&&img.getAttribute('src')!==desired)img.setAttribute('src',desired);
    }
  });
  menuIconObserver.observe(document.documentElement,{subtree:true,childList:true});
  // Small read-only gauge: only server-confirmed state, no speculative damage.
  const chargeNames={test_sword:['blade','검기','#b34c45'],test_spear:['spear','창기','#b9914e'],test_bell:['bell','영력','#72b8d6']},chargeCache=new Map();
  const chargeHud=document.createElement('div');
  chargeHud.id='smdWeaponCharge';chargeHud.hidden=true;
  chargeHud.style.cssText='position:fixed;z-index:12;pointer-events:none;box-sizing:border-box;width:104px;padding:3px 6px;border:1px solid #9b783e;border-radius:6px;background:#f5e7cfe8;color:#483b2a;font:10px system-ui,sans-serif;box-shadow:0 1px 5px #0003';
  const chargeLabel=document.createElement('div'),chargeTrack=document.createElement('div'),chargeFill=document.createElement('div');
  chargeTrack.style.cssText='height:5px;border-radius:4px;background:#8e79533b;overflow:hidden';
  chargeFill.style.cssText='height:100%;width:0%;transition:width .15s linear;border-radius:4px';
  chargeTrack.append(chargeFill);chargeHud.append(chargeLabel,chargeTrack);document.body.append(chargeHud);
  const tameSlots=document.createElement('div');
  tameSlots.style.cssText='display:none;grid-template-columns:repeat(5,minmax(0,1fr));align-items:center;gap:2px;height:34px';
  chargeHud.append(tameSlots);
  function readGourdSlots(view,weapon){
    if(weapon!=='test_gourd')return null;
    const t=view?.tamingV32||view?.world?.tamingV32;
    if(t?.equipped!==true||!Number.isInteger(t.slots)||t.slots<1||t.slots>5||!Number.isInteger(t.used)||t.used<0)return null;
    return {capacity:t.slots,used:t.used};
  }
  let tameSlotSignature='';
  function paintGourdSlots(q){
    const signature=q.capacity+':'+q.used;
    if(signature===tameSlotSignature)return;
    tameSlotSignature=signature;
    tameSlots.replaceChildren(...Array.from({length:5},(_,i)=>{
      const slot=document.createElement('span');
      const image=i<Math.min(q.used,q.capacity)?'gourd-filled':'gourd-empty';
      slot.style.cssText='display:block;width:100%;height:34px;background:url(/assets/icons/'+image+'.svg?v=2) center/contain no-repeat';
      slot.style.opacity=i<q.capacity?'1':'.38';slot.setAttribute('aria-hidden','true');
      return slot;
    }));
    tameSlots.setAttribute('role','img');
    tameSlots.setAttribute('aria-label','호리병 5개 중 '+q.capacity+'개 열림, 동행 '+q.used+'명');
  }
  let chargeLoaded=false,chargeLoading=false,serverClockOffset=0,nextChargeTry=0;
  function cacheCharge(q){if(q&&['blade','spear','bell'].includes(q.group)){chargeCache.set(q.group,{charge:Math.max(0,Math.min(100,Number(q.charge)||0)),activeUntil:Number(q.activeUntil)||0,cooldownUntil:Number(q.cooldownUntil)||0})}}
  async function loadCharges(){if(chargeLoading||chargeLoaded||Date.now()<nextChargeTry||document.hidden)return;chargeLoading=true;nextChargeTry=Date.now()+5000;try{const r=await nativeFetch('/api/world/combat/weapon-charge',{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(5000)});if(!r.ok)return;const j=await r.json();serverClockOffset=Number(j.serverNow)-Date.now();for(const q of j.charges||[])if(!chargeCache.has(q.group))cacheCharge(q);chargeLoaded=true}catch{}finally{chargeLoading=false}}
  const paintCharge=()=>{const state=window.localTest?.state,weapon=state?.weapon,entry=chargeNames[weapon],anchor=document.getElementById('huntToggle'),rect=anchor?.getBoundingClientRect(),gourd=finished&&weapon==='test_gourd';
    root.toggleAttribute('data-smd-gourd',!!gourd);
    if(!finished||(!entry&&!gourd)||!rect?.width||!rect.height||!Number(state?.hp)||Number(state?.hp)<=0){chargeHud.hidden=true;return}
    if(gourd){
      const q=readGourdSlots(currentState(),weapon);
      if(!q){chargeHud.hidden=true;return}
      chargeHud.hidden=false;chargeHud.style.width='170px';chargeHud.style.padding='3px 5px';
      chargeHud.style.left=Math.max(4,Math.min(innerWidth-174,rect.right-170))+'px';chargeHud.style.top=Math.max(4,rect.top-45)+'px';
      chargeLabel.style.display='none';chargeTrack.style.display='none';tameSlots.style.display='grid';paintGourdSlots(q);return;
    }
    tameSlotSignature='';tameSlots.style.display='none';chargeLabel.style.display='';chargeTrack.style.display='';chargeHud.style.width='104px';chargeHud.style.padding='3px 6px';
    if(!chargeLoaded)loadCharges();const [group,label,color]=entry,q=chargeCache.get(group)||{charge:0},now=Date.now()+serverClockOffset,active=q.activeUntil>now,cooling=!active&&q.cooldownUntil>now;
    chargeHud.hidden=false;chargeHud.style.left=Math.max(4,Math.min(innerWidth-108,rect.left+(rect.width-104)/2))+'px';chargeHud.style.top=Math.max(4,rect.top-31)+'px';chargeFill.style.background=color;
    chargeLabel.textContent=active?label+' 강화 '+Math.ceil((q.activeUntil-now)/1000)+'초':cooling?label+' 대기 '+Math.ceil((q.cooldownUntil-now)/1000)+'초':label+' '+Math.floor(q.charge)+'%';
    chargeFill.style.width=(active?Math.min(100,(q.activeUntil-now)/200):cooling?0:q.charge)+'%';
  };
  window.addEventListener('smd-weapon-charge',e=>{cacheCharge(e.detail);paintCharge()});
  // Bell empowerment is visual only. Its clock and activation come from server charge state.
  const bellAura=document.createElement('canvas');bellAura.id='smdBellAura';bellAura.hidden=true;
  bellAura.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9';
  document.body.append(bellAura);
  const auraCtx=bellAura.getContext('2d');let auraFrame=0,lastAura=0;
  function bellAuraActive(){
    const q=chargeCache.get('bell'),s=window.localTest?.state;
    return !!(finished&&auraCtx&&s?.weapon==='test_bell'&&Number(s.hp)>0&&q?.activeUntil>Date.now()+serverClockOffset&&!document.hidden);
  }
  function drawBellAura(t){
    auraFrame=0;
    if(!bellAuraActive()){bellAura.hidden=true;return}
    auraFrame=requestAnimationFrame(drawBellAura);
    if(t-lastAura<32)return;lastAura=t;
    const point=position(),p=window.__smdBellProjectWorld?.(point.x,point.y),g=document.getElementById('game');
    if(!p||!g||!Number.isFinite(p.x)||!Number.isFinite(p.y)){bellAura.hidden=true;return}
    const d=Math.min(devicePixelRatio||1,1.25),w=Math.round(innerWidth*d),hh=Math.round(innerHeight*d);
    if(bellAura.width!==w||bellAura.height!==hh){bellAura.width=w;bellAura.height=hh}
    bellAura.hidden=false;auraCtx.setTransform(d,0,0,d,0,0);auraCtx.clearRect(0,0,innerWidth,innerHeight);
    if(p.x<-70||p.y<-70||p.x>innerWidth+70||p.y>innerHeight+70)return;
    const x=p.x,y=p.y-12,phase=t/950,glow=auraCtx.createRadialGradient(x,y,3,x,y,38);
    glow.addColorStop(0,'rgba(132,211,232,0.10)');glow.addColorStop(.55,'rgba(96,177,205,0.16)');glow.addColorStop(1,'rgba(79,140,175,0)');
    auraCtx.fillStyle=glow;auraCtx.fillRect(x-38,y-38,76,76);
    for(let i=0;i<6;i++){const angle=phase+i*Math.PI/3,r=20+3*Math.sin(phase+i);
      auraCtx.beginPath();auraCtx.fillStyle='rgba(139,211,231,'+(.25+.18*Math.sin(phase+i))+')';
      auraCtx.arc(x+Math.cos(angle)*r,y+Math.sin(angle)*r*.58-6*Math.sin(phase+i),1.2,0,Math.PI*2);auraCtx.fill();
    }
  }
  function refreshBellAura(){if(bellAuraActive()){if(!auraFrame)auraFrame=requestAnimationFrame(drawBellAura)}else{if(auraFrame)cancelAnimationFrame(auraFrame);auraFrame=0;bellAura.hidden=true}}
  const chargeTimer=setInterval(()=>{if(!document.hidden){paintCharge();refreshBellAura()}},250);
  window.addEventListener('smd-weapon-charge',refreshBellAura);
  document.addEventListener('visibilitychange',refreshBellAura);
  window.addEventListener('beforeunload',()=>{if(auraFrame)cancelAnimationFrame(auraFrame);bellAura.remove()},{once:true});
  window.addEventListener('beforeunload',()=>clearInterval(chargeTimer),{once:true});
  window.addEventListener('beforeunload',()=>{clearInterval(tameErrorTimer);menuIconObserver.disconnect();root.removeAttribute('data-smd-gourd')},{once:true});

  async function boot(){
    if(booting||finished)return;
    booting=true;
    timedOut=false;
    needsLogin=false;needsReload=false;
    percent=0;
    if(retryEl){retryEl.hidden=true;retryEl.textContent='재시도';}
    if(reloadEl)reloadEl.hidden=true;
    window.__smdStopInitialProgress?.();
    setProgress(8,'서버 상태를 확인하는 중…');
    const fetchBounded=async(url,ms=35000)=>{let lastError;for(let attempt=0;attempt<2;attempt++){let slowTimer=setTimeout(()=>setProgress(percent,activeStage+' 응답을 기다리는 중…'),12000);try{const response=await nativeFetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(ms)});clearTimeout(slowTimer);if(response.status<500||attempt===1)return response;lastError=Error('HTTP '+response.status);}catch(e){clearTimeout(slowTimer);lastError=e;}if(attempt<1){setProgress(percent,activeStage+' 응답이 늦어져 다시 연결하는 중…');await new Promise(resolve=>setTimeout(resolve,800));}}throw lastError;};
    const waitForDocument=()=>{if(document.readyState!=='loading')return Promise.resolve();return new Promise((resolve,reject)=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(slow);clearTimeout(timeout);document.removeEventListener('DOMContentLoaded',finish);resolve()};const slow=setTimeout(()=>setProgress(percent,'본편 게임 화면을 읽는 중…'),12000);const timeout=setTimeout(()=>{if(done)return;done=true;clearTimeout(slow);document.removeEventListener('DOMContentLoaded',finish);reject(Error('v64-dom-timeout'))},60000);document.addEventListener('DOMContentLoaded',finish,{once:true})})};
    try{activeStage='서버 상태';const status=await fetchBounded('/api/status');if(!status.ok)throw Error('status-http-'+status.status);const info=await status.json();if(info.state!=='ready')throw Error('world');
      activeStage='로그인 세션';setProgress(18,'로그인 세션을 확인하는 중…');const session=await fetchBounded('/api/auth/session');if(!session||typeof session.status!=='number'||typeof session.ok!=='boolean')throw Error('session-response-invalid');if(!session.ok)throw Error('session-http-'+session.status);const sj=await session.json();const user=sj.user;if(!user){needsLogin=true;throw Error('unauthenticated')}if(!user.selectedCharacter)throw Error('unselected');identity.playerId=user.id;identity.characterId=user.selectedCharacter;
      activeStage='캐릭터 목록';setProgress(28,'선택한 캐릭터를 확인하는 중…');
      // The legacy V64 client requests /api/state, which is not implemented by
      // this login/world service yet. Confirm the selected server character
      // from the supported account API instead of waiting forever for
      // latestView125.character, which only appears after /api/state succeeds.
      const characters=await fetchBounded('/api/characters');if(!characters.ok)throw Error('character');const roster=await characters.json();const selected=(roster.characters||[]).find(c=>String(c.id)===String(identity.characterId));if(!selected)throw Error('character');identity.name=selected.name||user.displayName||'모험가';window.__smdSelectedCharacter=selected;window.__smdPlayerCharacterPainted=false;
      activeStage='본편 화면 요소';setProgress(38,'본편 화면 요소를 준비하는 중…');await waitForDocument();
      if(!window.localTest?.state){const weapons=window.creationConfig?.weapons||{},weapon=weapons.test_sword?'test_sword':Object.keys(weapons)[0];if(!weapon)throw Error('local-weapon-config');const createResponse=await window.fetch('/api/create',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'smd-bootstrap-'+Date.now(),name:selected.name,sex:selected.gender==='female'?1:0,appearance:'default',weapon})});if(!createResponse?.ok){const failure=await createResponse?.json?.().catch(()=>({}));throw Error(failure?.error||'local-character-bootstrap')}window.closeCharacterCreation?.();window.worldRequest?.();}
      // The legacy page starts /api/state without awaiting it. If entry boot
      // races that request, worldRequest() may return early while its request
      // is still pending, so the server entry used to mark the game ready with
      // no latestView125. The menu then fell back to its misleading localhost
      // instructions and world/monster state never hydrated. Wait for the
      // actual state and retry after an in-flight request completes.
      activeStage='월드 캐릭터 상태';setProgress(48,'캐릭터 상태와 사냥터를 동기화하는 중…');
      if(typeof window.worldRequest!=='function')throw Error('world-request');
      const stateDeadline=Date.now()+20000;let nextStateRequest=0,lastStateError=null,stateRequestCount=0;
      const hasWorldState=()=>!!(window.localTest?.state&&window.latestView125?.derived&&window.latestView125?.world);
      while(Date.now()<stateDeadline){
        if(hasWorldState())break;
        if(Date.now()>=nextStateRequest){nextStateRequest=Date.now()+750;stateRequestCount++;try{const request=window.worldRequest();if(request&&typeof request.then==='function')request.catch(e=>{lastStateError=e;console.warn('Initial world state request failed; retrying',e)})}catch(e){lastStateError=e;console.warn('Initial world state request failed; retrying',e)}}
        await new Promise(resolve=>setTimeout(resolve,250));
      }
      if(!hasWorldState()){
        const diagnostics={localState:!!window.localTest?.state,view:!!window.latestView125,derived:!!window.latestView125?.derived,world:!!window.latestView125?.world,requests:stateRequestCount,bootError:String(window.bootErrors?.at(-1)||''),requestError:String(lastStateError?.message||'')};
        window.__smdEntryDiagnostics=diagnostics;
        console.error('Initial world state diagnostics',diagnostics);
        throw Error('game-state:'+JSON.stringify(diagnostics))
      }
      const genderButton=document.getElementById(selected.gender);if(genderButton&&!genderButton.hidden)genderButton.click();const title=document.querySelector('#top h1');if(title)title.textContent='신묘담 · '+identity.name;
      activeStage='캐릭터 데이터';setProgress(45,'캐릭터 데이터를 준비하는 중…');
      activeStage='월드 위치';try{const presence=await fetchBounded('/api/world/presence',15000);if(presence.ok){const pj=await presence.json();Object.assign(identity,pj.presence||{});}}catch(e){console.warn('Initial presence lookup failed; using local character state',e);}identity.name=currentState().character?.name||identity.name;setProgress(62,'캐릭터 준비 완료 · 월드 연결 중…');
      activeStage='WebSocket 연결';const ok=await connectSocket();if(!ok){setProgress(82,'WebSocket 지연 · HTTP 로컬 동작으로 계속합니다.');}else setProgress(86,'월드 접속 완료 · 화면을 준비하는 중…');
      activeStage='게임 화면 렌더링';const renderStarted=performance.now();
      setProgress(92,'게임 화면과 캐릭터를 그리는 중…');
      let readyFrames=0,lastReady=0;
            const wait=()=>{
              const canvas=document.getElementById('game');
              const surfaceReady=!!canvas&&canvas.clientWidth>0&&canvas.clientHeight>0&&canvas.width>0&&canvas.height>0&&Number(window.__smdWorldPaintAt)>0&&performance.now()-Number(window.__smdWorldPaintAt)<5000;
              const characterReady=!!identity.characterId&&!!window.__smdSelectedCharacter&&!!window.localTest?.state&&!!window.latestView125?.derived&&!!window.latestView125?.world;
              const now=performance.now();
              if(surfaceReady&&characterReady){if(now-lastReady>450){readyFrames++;lastReady=now}}else readyFrames=0;
              if(readyFrames>=2){setProgress(100,'게임 화면과 캐릭터가 표시되었습니다');finished=true;setTimeout(()=>{if(loading){loading.style.opacity='0';setTimeout(()=>loading.remove(),380)}},280);return;}
              if(!timedOut&&now-renderStarted>60000){const detail=!canvas?'본편 게임 화면을 아직 불러오는 중입니다. 모바일 기기에서 첫 로딩은 시간이 더 걸릴 수 있습니다.':!identity.characterId||!window.__smdSelectedCharacter?'서버 캐릭터 확인이 끝나지 않았습니다. 다시 로그인해 주세요.':!window.localTest?.state||!window.latestView125?.derived||!window.latestView125?.world?'서버 캐릭터와 월드 상태를 준비하지 못했습니다. 다시 시도해 주세요.':'본편 그리기 지연 · '+String(window.__smdRenderError||window.bootErrors?.at(-1)||'지도 및 캐릭터 첫 프레임 미완료')+'. 새로고침해 주세요.';failNotice(detail)}
              requestAnimationFrame(wait)
            };wait();;
    }catch(e){console.error('Game entry preparation failed',e);const detail=e.name==='TimeoutError'?activeStage+' 응답이 늦어지고 있습니다. 연결을 다시 시도해 주세요.':e.message.startsWith('status-http-')?'서버 상태 API가 HTTP '+e.message.slice(12)+' 오류를 반환했습니다. 다시 시도해 주세요.':e.message==='world'?'월드 서버가 아직 준비되지 않았습니다. 잠시 후 다시 시도하세요.':e.message.startsWith('game-state:')?'월드 상태 확인 실패 · '+e.message.slice('game-state:'.length):e.message==='game-state'?'서버 캐릭터 상태를 받지 못했습니다. 잠시 후 다시 시도해 주세요.':e.message==='world-request'?'본편 월드 요청 기능을 불러오지 못했습니다. 새로고침해 주세요.':e.message==='v64-dom-timeout'?'본편 화면을 60초 안에 준비하지 못했습니다. 새로고침해 주세요.':e.message==='session-response-invalid'?'로그인 세션 응답 형식이 잘못되었습니다. 최신 게임 화면으로 새로고침해 주세요.':e.message.startsWith('session-http-')?'로그인 세션 API가 HTTP '+e.message.slice(13)+' 오류를 반환했습니다. 재시도를 눌러 다시 확인해 주세요.':e.message==='unauthenticated'?'로그인 세션이 없습니다. 로그인 화면에서 다시 로그인해 주세요.':e.message==='unselected'?'로그인 세션에 선택한 캐릭터가 없습니다. 캐릭터를 선택한 뒤 입장해 주세요.':e.message==='character'?'캐릭터 목록을 확인하지 못했습니다. 재시도해 주세요.':'서버 연결이 지연되고 있습니다. 현재 단계: '+activeStage+'. 재시도해 주세요.';if(retryEl){needsReload=e.message==='v64-dom-timeout';retryEl.textContent=needsLogin?'로그인으로 이동':needsReload?'본편 새로고침':'다시 시도';}setProgress(Math.max(percent,12),detail);failNotice(detail+' (현재 '+Math.max(percent,12)+'%)');}
    finally{booting=false;}
  }
  boot();
})();
