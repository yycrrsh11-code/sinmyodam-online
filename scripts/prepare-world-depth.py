"""Restore V64 runtime compatibility hooks without adding 2.5D rendering."""
from pathlib import Path
import mmap
import os
import shutil
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
def u8(value):
    return value.encode("utf-8")

hooks = {
    b"}, OFFLINE_IMAGES={": b"};window.SMD_OFFLINE_META=OFFLINE_META;window.SMD_OFFLINE_CHUNKS=OFFLINE_CHUNKS;const OFFLINE_IMAGES={",
    b"const anchor=MOTION_ANCHOR39[a.sex],k=85.2/anchor.body*scale,size=320*k;": b"const anchor=MOTION_ANCHOR39[a.sex],fit=a.key.includes('_skill_')?(a.sex===0?1.205:1.161):1,k=85.2/anchor.body*scale*fit,size=320*k;",
    b'let binary=atob(def.data.split(",")[1]),data=Uint8Array.from(binary,ch=>ch.charCodeAt(0)).buffer;buffers.set(key,await ctx.decodeAudioData(data))':
        b'let data;if(def.data.startsWith("data:")){let binary=atob(def.data.split(",")[1]);data=Uint8Array.from(binary,ch=>ch.charCodeAt(0)).buffer}else{let fetcher=window.__smdNativeFetch||fetch;let response=await fetcher(def.data);if(!response.ok)throw Error("audio fetch "+response.status);data=await response.arrayBuffer()}buffers.set(key,await ctx.decodeAudioData(data))',
    b"function worldLoadChunk(cx,cy){if(cx<0||cy<0||cx>=Math.ceil(worldData.width/32)||cy>=Math.ceil(worldData.height/32))return;let key=`${cx}_${cy}`;if(worldChunks.has(key))return;let holder={cx,cy,ground:new Image(),data:null};worldChunks.set(key,holder);holder.ground.src=`/assets/world/chunks/${key}.jpg`;fetch(`/world/chunks/${key}.json`).then(r=>{if(!r.ok)throw Error('chunk');return r.json()}).then(d=>{holder.data=d}).catch(()=>{worldChunks.delete(key)})}":
        b"function worldMakeGround(chunk){const c=document.createElement('canvas');c.width=c.height=514;const q=c.getContext('2d'),colors={'0':'#486951','1':'#9a7952','2':'#7b9056','3':'#72813e','4':'#82755d','5':'#477d83'},assets={'0':'forest.png','1':'earth.png','2':'grass.png','3':'grass.png','4':'stone.png'},imgs={};const paint=()=>{for(let y=0;y<32;y++)for(let x=0;x<32;x++){const code=chunk.terrain?.[y]?.[x]??'3',h=((x*73856093)^(y*19349663)^(chunk.x*83492791)^(chunk.y*297121507))>>>0,im=imgs[code];q.fillStyle=colors[code]||colors['3'];q.fillRect(1+x*16,1+y*16,16,16);if(im?.complete&&im.naturalWidth){const sx=(h%4)*128,sy=((h>>>4)%4)*128;q.drawImage(im,sx,sy,128,128,1+x*16,1+y*16,16,16)}else{q.fillStyle='rgba(35,46,29,.045)';q.fillRect(1+x*16,1+y*16,16,16)}}};for(const code of new Set((chunk.terrain||[]).join('').split(''))){const path=assets[code],src=path&&OFFLINE_IMAGES['/assets/world/'+path];if(!src)continue;const im=imgs[code]=new Image();im.onload=paint;im.src=src}paint();return c}function worldLoadChunk(cx,cy){if(!worldData||cx<0||cy<0||cx>=Math.ceil(worldData.width/32)||cy>=Math.ceil(worldData.height/32))return;let key=`${cx}_${cy}`;if(worldChunks.has(key))return;let holder={cx,cy,ground:null,data:null};worldChunks.set(key,holder);const local=window.SMD_OFFLINE_CHUNKS?.[key];if(local){holder.data=local;holder.ground=new Image();holder.ground.onerror=()=>{holder.ground=worldMakeGround(local)};holder.ground.src=`/assets/world/chunks/${key}.jpg`;return}holder.ground=new Image();holder.ground.src=`/assets/world/chunks/${key}.jpg`;fetch(`/world/chunks/${key}.json`).then(r=>{if(!r.ok)throw Error('chunk');return r.json()}).then(d=>{holder.data=d}).catch(()=>{worldChunks.delete(key)})}",
    b"if(!d)return;worldData=d;": b"if(!d)d=window.SMD_OFFLINE_META;if(!d)return;worldData=d;",
    b"if(h.ground.complete&&h.ground.naturalWidth)": b"if((h.ground.complete&&h.ground.naturalWidth)||h.ground.width)",
    b"ctx.restore();}\nwindow.motionAudit58=": b"ctx.restore();return true;}\nwindow.motionAudit58=",
    b"drawCharacter(g,s.x+hitPose56.dx,s.y+hitPose56.dy,scale,sex,p.dir,p.act,p.t,p.viewRow,['attack','cast'].includes(p.act)?(p.motionFace51??p.facing8):p.facing8,['attack','cast'].includes(p.act)?(p.motionWeapon51??equippedWeapon):equippedWeapon,p.skillMotion55===true);g.restore();drawLifePresentation(g,s,performance.now())":
        b"if(drawCharacter(g,s.x+hitPose56.dx,s.y+hitPose56.dy,scale,sex,p.dir,p.act,p.t,p.viewRow,['attack','cast'].includes(p.act)?(p.motionFace51??p.facing8):p.facing8,['attack','cast'].includes(p.act)?(p.motionWeapon51??equippedWeapon):equippedWeapon,p.skillMotion55===true)){window.__smdPlayerCharacterPainted=true;window.__smdWorldPaintAt=performance.now()}g.restore();drawLifePresentation(g,s,performance.now())",




    u8(r'''"id":"whirlwind","name":"회오리"'''): u8(r'''"id":"whirlwind","name":"축사경"'''),
    u8(r'''"coefficient":3.3,"cooldownMs":18000,"mp":40,"effect":"damage","range":6,"target":"circleTarget","hits":3'''): u8(r'''"coefficient":3.3,"cooldownMs":18000,"mp":40,"effect":"damage","range":6,"target":"circleTarget","hits":4'''),
    u8(r'''"maxTargets":6,"perHitCoefficient":1.0999999999999999,"individualMastery":true,"elements":["바람"]}'''): u8(r'''"maxTargets":6,"perHitCoefficient":0.825,"individualMastery":true,"elements":["바람"]}'''),
    u8(r'''"whirlwind": {"name": "회오리", "path": "assets/skill-icons/whirlwind.png"'''): u8(r'''"whirlwind": {"name": "축사경", "path": "assets/skill-icons/whirlwind.png"'''),
    u8(r'''"manual_whirlwind":{"name":"회오리 기술서","icon":"assets/manual-icons/whirlwind.webp","category":"manual"'''): u8(r'''"manual_whirlwind":{"name":"축사경 기술서","icon":"assets/manual-icons/whirlwind.webp","category":"manual"'''),
    u8(r'''"manual_whirlwind":{"name":"회오리 기술서","grade":"영웅"'''): u8(r'''"manual_whirlwind":{"name":"축사경 기술서","grade":"영웅"'''),
    u8(r'''"whirlwind": "회오리를 일으켜 주변 적들을 공격합니다."'''): u8(r'''"whirlwind": "축사경의 봉인진으로 주변 적들을 네 차례 타격합니다."'''),
    u8(r'''"id":"fire_talisman","name":"화염부","scope":"common"'''): u8(r'''"id":"fire_talisman","name":"태을보신경","scope":"common"'''),
    u8(r'''"coefficient":2.2,"cooldownMs":8000,"mp":18,"effect":"damage","range":6,"target":"single","hits":1,"attackStat":"magic"'''): u8(r'''"coefficient":0,"cooldownMs":30000,"mp":25,"effect":"buff","range":0,"target":"self","hits":1,"attackStat":"magic"'''),
    u8(r'''"growth":{"effect":"damage","maxBonus":0.2},"description":"단일 대상 · 220% · 1타","projectile":true,"impactMs":null,"castMs":null,"timingStatus":"unapproved"'''): u8(r'''"growth":{"effect":"none","maxBonus":0},"description":"자신과 주변을 감싸는 결계 · 물리/술법 방어력 15% 증가 · 10초","effectKey":"pdefPct","amount":0.15,"secondaryEffectKey":"mdefPctV32","durationMs":10000,"projectile":false,"impactMs":null,"castMs":null,"timingStatus":"unapproved"'''),
    u8(r'''"id":"lightning","name":"낙뢰","scope":"common"'''): u8(r'''"id":"lightning","name":"간귀신경","scope":"common"'''),
    u8(r'''"description":"단일 대상 · 250% · 1타","impactMs":null,"castMs":null,"timingStatus":"unapproved"'''): u8(r'''"description":"단일 대상 · 기존 피해 · 숙련도에 따라 최대 35% 확률로 2초 마비","paralyzeMaxChance":0.35,"paralyzeDurationMs":2000,"impactMs":null,"castMs":null,"timingStatus":"unapproved"'''),
    u8(r'''"id":"thunder_seal","name":"뇌화진","scope":"common"'''): u8(r'''"id":"thunder_seal","name":"항마진언","scope":"common"'''),
    u8(r'''"coefficient":4.5,"cooldownMs":50000,"mp":70,"effect":"damage","range":7,"target":"circleTarget","hits":5,"attackStat":"magic"'''): u8(r'''"coefficient":4.5,"cooldownMs":50000,"mp":70,"effect":"damage","range":7,"target":"single","hits":1,"attackStat":"magic"'''),
    u8(r'''"description":"범위 공격","radius":2.8,"impactMs":null,"castMs":null,"timingStatus":"unapproved"'''): u8(r'''"description":"단일 대상 · 450% 1타 · 숙련도 비례 도트 피해 8초","radius":0,"dotDurationMs":8000,"dotIntervalMs":1000,"dotMaxRatio":0.05,"impactMs":null,"castMs":null,"timingStatus":"unapproved"'''),
    u8(r'''"maxTargets":10,"perHitCoefficient":0.9,"individualMastery":true,"elements":["번개","화염"]'''): u8(r'''"maxTargets":1,"perHitCoefficient":4.5,"individualMastery":true,"elements":["번개","화염"]'''),
    u8(r'''"fire_talisman": "불의 기운을 담은 부적으로 적을 공격합니다."'''): u8(r'''"fire_talisman": "태을보신경으로 자신과 주변을 감싸 방어력을 15% 높입니다."'''),
    u8(r'''"lightning": "적에게 번개를 내리칩니다."'''): u8(r'''"lightning": "간귀신경으로 적을 공격하고, 숙련도에 따라 최대 35% 확률로 마비시킵니다."'''),
    u8(r'''"thunder_seal": "뇌기를 모아 여러 적을 공격합니다."'''): u8(r'''"thunder_seal": "항마진언으로 한 적을 공격하고 8초 동안 도트 피해를 줍니다."'''),
    u8(r'''"manual_fire_talisman":{"name":"화염부 기술서","icon":"assets/manual-icons/fire_talisman.webp","category":"manual"}'''): u8(r'''"manual_fire_talisman":{"name":"태을보신경 기술서","icon":"assets/manual-icons/fire_talisman.webp","category":"manual"}'''),
    u8(r'''"manual_fire_talisman":{"name":"화염부 기술서","grade":"일반"'''): u8(r'''"manual_fire_talisman":{"name":"태을보신경 기술서","grade":"일반"'''),
    u8(r'''"manual_lightning":{"name":"낙뢰 기술서","icon":"assets/manual-icons/lightning.webp","category":"manual"}'''): u8(r'''"manual_lightning":{"name":"간귀신경 기술서","icon":"assets/manual-icons/lightning.webp","category":"manual"}'''),
    u8(r'''"manual_lightning":{"name":"낙뢰 기술서","grade":"희귀"'''): u8(r'''"manual_lightning":{"name":"간귀신경 기술서","grade":"희귀"'''),
    u8(r'''"manual_thunder_seal":{"name":"뇌화진 기술서","icon":"assets/manual-icons/thunder_seal.webp","category":"manual"}'''): u8(r'''"manual_thunder_seal":{"name":"항마진언 기술서","icon":"assets/manual-icons/thunder_seal.webp","category":"manual"}'''),
    u8(r'''"manual_thunder_seal":{"name":"뇌화진 기술서","grade":"비전"'''): u8(r'''"manual_thunder_seal":{"name":"항마진언 기술서","grade":"비전"'''),
    u8(r'''if(results&&previous>t.hp)results.push(inkResult(t,previous-t.hp,crit>1,'hit'));'''): u8(r'''if(previous>t.hp&&k.id==='lightning'&&rng()<(s.learned?.lightning?.value||0)*(k.paralyzeMaxChance||0.35)/100)t.paralyzeUntil=now+(k.paralyzeDurationMs||2000);if(previous>t.hp&&k.id==='thunder_seal'){let masteryValue=s.learned?.[k.id]?.value||0;if(masteryValue>0){let perTick=Math.max(1,Math.round(damage*(k.dotMaxRatio||0.05)*masteryValue/100));t.hangmaDot={amount:perTick,next:now+(k.dotIntervalMs||1000),until:now+(k.dotDurationMs||8000)};}}if(results&&previous>t.hp)results.push(inkResult(t,previous-t.hp,crit>1,'hit'));'''),
    u8(r'''function moveMonster(m,x,y,step){if((m.slowUntil||0)>now())step*=m.slowFactor45??.75;'''): u8(r'''function moveMonster(m,x,y,step){if((m.paralyzeUntil||0)>now())return false;if((m.slowUntil||0)>now())step*=m.slowFactor45??.75;'''),
    u8(r'''for(const m of active56){let a=hostile56.get(m),h=homes.get(m.id),c=cfg56(m);if(m.hp<=0||m.tameRespawnV32||m.tameLockedV32){'''): u8(r'''for(const m of active56){let a=hostile56.get(m),h=homes.get(m.id),c=cfg56(m);if((m.paralyzeUntil||0)>t){m.state='idle';m.attackVisualAt=0;m.attackVisualUntil=0;continue;}if(m.hp<=0||m.tameRespawnV32||m.tameLockedV32){'''),
    u8(r'''E.tick(s,C,t);for(let m of monsters){if(alive.has(m.id)&&m.hp<=0)'''): u8(r'''for(let mob of monsters){let dot=mob.hangmaDot;if(dot&&t>=dot.next){while(dot.next<=t&&dot.next<=dot.until){if(mob.hp>0){let before=mob.hp;mob.hp=Math.max(0,mob.hp-dot.amount);let dealt=before-mob.hp;if(dealt>0){aggro55.add(mob,'player',dealt,t);s.lastCombat=t;}}dot.next+=1000;}if(t>=dot.until)delete mob.hangmaDot;}else if(dot&&t>=dot.until)delete mob.hangmaDot;}E.tick(s,C,t);for(let m of monsters){if(alive.has(m.id)&&m.hp<=0)'''),
    u8(r'''if(k.effect==='buff')s.effects[k.effectKey]={amount:k.amount,source34:k.id,until:now+k.durationMs};'''): u8(r'''if(k.effect==='buff'){s.effects[k.effectKey]={amount:k.amount,source34:k.id,until:now+k.durationMs};if(k.secondaryEffectKey)s.effects[k.secondaryEffectKey]={amount:k.amount,source34:k.id,until:now+k.durationMs};}'''),
    u8(r'''"whirlwind":{"group":"fan","key":"vortex","project":"fan33_vortex","name":"회오리"}'''): u8(r'''"whirlwind":{"group":"fan","key":"vortex","project":"fan33_vortex","name":"축사경"}'''),
    u8(r"""vortex:{name:'회오리',duration:2240,release:520,hit:1000,preview:1040,shots:[{hit:1000}],color:'#b8e9df',ink:'#50716b'}"""): u8(r"""vortex:{name:'축사경',duration:3100,release:520,hit:680,preview:1760,shots:[{hit:680},{hit:1120},{hit:1560},{hit:2000}],color:'#b8e9df',ink:'#50716b'}"""),
    u8(r'''"whirlwind":[680,1120,1560]'''): u8(r'''"whirlwind":[680,1120,1560,2000]'''),
    u8(r'''"id":"fan33_vortex","name":"회오리"'''): u8(r'''"id":"fan33_vortex","name":"축사경"'''),
    u8(r"""windRibbon(pts,12,b*.95,30+j)}}
}

function renderFX(){let k=cfg[active],p=tip(t)"""): u8(r"""windRibbon(pts,12,b*.95,30+j)}}
 // Repeated floor-seal impacts align with the remaining authoritative hit times.
 if(!back)for(const shot of (k.shots||[]).slice(1)){const age=t-shot.hit;if(age<0||age>500)continue;const u=smooth(age/500),alpha=1-smooth(age/500),rr=26+116*u,ring=[];for(let i=0;i<=72;i++){const th=i/72*TAU,p=world(Math.cos(th)*rr,Math.sin(th)*rr,3+Math.sin(th*5+phase)*3);ring.push({...p,u:i/72,width:.48+.52*Math.sin(Math.PI*i/72)});}windRibbon(ring,7*(1-u)+1,alpha*.9,40+shot.hit);for(let j=0;j<10;j++){const th=j*TAU/10+phase*.3,r=rr*(.74+.18*noise(j)),p=world(Math.cos(th)*r,Math.sin(th)*r,4+u*18);radiant(p.x,p.y,4+u*2,6+u*3,j%3?"#c4f2e4":"#fff0b0",alpha*.72);}dust3(0,0,age,false);radiant(target.x,315,22+u*72,9+u*21,"#a8e7d5",alpha*.25);}
}

function renderFX(){let k=cfg[active],p=tip(t)"""),


    u8(r'''function loop(now){let dt=Math.min(.05,(now-last)/1000);last=now;'''): u8(r'''function loop(now){let dt=Math.min(.05,(now-last)/1000);last=now;try{window.smdSpellFxFrame=window.smdSpellVfx?.update(dt*1000)||null;window.smdEnvironment?.applyToMonsters(window.latestView125?.world?.monsters||[]);}catch(e){window.__smdOptionalFxError=String(e.message||e);}'''),
    u8(r'''window.lifeField48?.drawReward49();window.fxPerf53.run("hud"'''): u8(r'''window.lifeField48?.drawReward49();g.save();try{window.smdEnvironment?.paintWorld(g,performance.now());if(window.smdSpellVfx){let fx=window.smdSpellFxFrame;if(fx?.cameraOffset)g.translate(fx.cameraOffset.x,fx.cameraOffset.y);window.smdSpellVfx.draw(g)}}catch(e){window.__smdOptionalFxError=String(e.message||e)}finally{g.restore()}window.fxPerf53.run("hud"'''),
    u8(r'''worldSelected=j.world.target||null;}'''): u8(r'''worldSelected=j.world.target||null;if(q?.kind==='use'&&j.message==='기술 발동'){let spell={fire_talisman:'taeul',lightning:'gangwi',thunder_seal:'hangma',toegwiju:'toegwiju'}[q.key];if(spell){let mob=monsters.find(m=>m.id===worldSelected),origin=screen(p.x,p.y),target=mob?screen(mob.wx,mob.wy):origin;window.smdSpellVfx?.cast(spell,{origin,target,dmg:Number(j.damage||0),hangmaDmg:Number(mob?.hangmaDot?.amount||0),paralyzed:!!mob&&(mob.paralyzeUntil||0)>performance.now()});}}}'''),
    u8(r'''let picked=gatherRollV3(node,s.skills[j.skill],rng),count=1;'''): u8(r'''let picked=gatherRollV3(node,s.skills[j.skill],rng),count=1;if((!window.smdEnvironment?.isNight()&&rng()<.10)||(window.smdEnvironment?.isRain()&&node.action==="fish"&&rng()<.10))count++;'''),
    u8(r'''if(d.chance===1||Math.random()<d.chance)'''): u8(r'''if(d.chance===1||Math.random()<Math.min(1,d.chance*(window.smdEnvironment?.isNight()?1.10:1)))'''),

}

with source.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
    edits = []
    for needle, replacement in hooks.items():
        at = data.find(needle)
        if at < 0 or data.find(needle, at + 1) >= 0:
            raise ValueError(f"Expected one V64 renderer hook: {needle!r}")
        edits.append((at, len(needle), replacement))
    with tempfile.NamedTemporaryFile(dir=source.parent, delete=False) as output:
        try:
            for at, length, replacement in sorted(edits):
                while stream.tell() < at:
                    output.write(stream.read(min(at - stream.tell(), 1024 * 1024)))
                stream.seek(length, 1)
                output.write(replacement)
            shutil.copyfileobj(stream, output)
            output.flush()
            os.chmod(output.name, source.stat().st_mode)
            os.replace(output.name, source)
        finally:
            Path(output.name).unlink(missing_ok=True)
