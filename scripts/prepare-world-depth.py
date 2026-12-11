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
        b"if(drawCharacter(g,s.x+hitPose56.dx,s.y+hitPose56.dy,scale,sex,p.dir,p.act,p.t,p.viewRow,['attack','cast'].includes(p.act)?(p.motionFace51??p.facing8):p.facing8,['attack','cast'].includes(p.act)?(p.motionWeapon51??equippedWeapon):equippedWeapon,p.skillMotion55===true))window.__smdPlayerCharacterPainted=true;g.restore();drawLifePresentation(g,s,performance.now())",




    u8(r'''"id":"whirlwind","name":"회오리"'''): u8(r'''"id":"whirlwind","name":"축사경"'''),
    u8(r'''"coefficient":3.3,"cooldownMs":18000,"mp":40,"effect":"damage","range":6,"target":"circleTarget","hits":3'''): u8(r'''"coefficient":3.3,"cooldownMs":18000,"mp":40,"effect":"damage","range":6,"target":"circleTarget","hits":4'''),
    u8(r'''"maxTargets":6,"perHitCoefficient":1.0999999999999999,"individualMastery":true,"elements":["바람"]}'''): u8(r'''"maxTargets":6,"perHitCoefficient":0.825,"individualMastery":true,"elements":["바람"]}'''),
    u8(r'''"whirlwind": {"name": "회오리", "path": "assets/skill-icons/whirlwind.png"'''): u8(r'''"whirlwind": {"name": "축사경", "path": "assets/skill-icons/whirlwind.png"'''),
    u8(r'''"manual_whirlwind":{"name":"회오리 기술서","icon":"assets/manual-icons/whirlwind.webp","category":"manual"'''): u8(r'''"manual_whirlwind":{"name":"축사경 기술서","icon":"assets/manual-icons/whirlwind.webp","category":"manual"'''),
    u8(r'''"manual_whirlwind":{"name":"회오리 기술서","grade":"영웅"'''): u8(r'''"manual_whirlwind":{"name":"축사경 기술서","grade":"영웅"'''),
    u8(r'''"whirlwind": "회오리를 일으켜 주변 적들을 공격합니다."'''): u8(r'''"whirlwind": "축사경의 봉인진으로 주변 적들을 네 차례 타격합니다."'''),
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


    u8(r'''function loop(now){let dt=Math.min(.05,(now-last)/1000);last=now;'''): u8(r'''function loop(now){let dt=Math.min(.05,(now-last)/1000);last=now;window.smdEnvironment?.applyToMonsters(monsters);'''),
    u8(r'''window.lifeField48?.drawReward49();window.fxPerf53.run("hud"'''): u8(r'''window.lifeField48?.drawReward49();window.smdEnvironment?.paintWorld(g,performance.now());window.fxPerf53.run("hud"'''),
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
