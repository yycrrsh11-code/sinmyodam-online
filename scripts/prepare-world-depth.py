"""Apply visual hooks to a restored V64 document without loading its atlases into RAM."""
from pathlib import Path
import mmap
import os
import shutil
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1])
effects = (root / "client/world-depth.js").read_bytes()
hooks = {
    b"}, OFFLINE_IMAGES={": b"};window.SMD_OFFLINE_META=OFFLINE_META;window.SMD_OFFLINE_CHUNKS=OFFLINE_CHUNKS;const OFFLINE_IMAGES={",
    b"function worldLoadChunk(cx,cy){if(cx<0||cy<0||cx>=Math.ceil(worldData.width/32)||cy>=Math.ceil(worldData.height/32))return;let key=`${cx}_${cy}`;if(worldChunks.has(key))return;let holder={cx,cy,ground:new Image(),data:null};worldChunks.set(key,holder);holder.ground.src=`/assets/world/chunks/${key}.jpg`;fetch(`/world/chunks/${key}.json`).then(r=>{if(!r.ok)throw Error('chunk');return r.json()}).then(d=>{holder.data=d}).catch(()=>{worldChunks.delete(key)})}":
        b"function worldMakeGround(chunk){const c=document.createElement('canvas');c.width=c.height=514;const q=c.getContext('2d'),colors={'0':'#486951','1':'#9a7952','2':'#7b9056','3':'#72813e','4':'#82755d','5':'#477d83'},assets={'0':'forest.png','1':'earth.png','2':'grass.png','3':'grass.png','4':'stone.png'},imgs={};const paint=()=>{for(let y=0;y<32;y++)for(let x=0;x<32;x++){const code=chunk.terrain?.[y]?.[x]??'3',h=((x*73856093)^(y*19349663)^(chunk.x*83492791)^(chunk.y*297121507))>>>0,im=imgs[code];q.fillStyle=colors[code]||colors['3'];q.fillRect(1+x*16,1+y*16,16,16);if(im?.complete&&im.naturalWidth){const sx=(h%4)*128,sy=((h>>>4)%4)*128;q.drawImage(im,sx,sy,128,128,1+x*16,1+y*16,16,16)}else{q.fillStyle='rgba(35,46,29,.045)';q.fillRect(1+x*16,1+y*16,16,16)}}};for(const code of new Set((chunk.terrain||[]).join('').split(''))){const path=assets[code],src=path&&OFFLINE_IMAGES['/assets/world/'+path];if(!src)continue;const im=imgs[code]=new Image();im.onload=paint;im.src=src}paint();return c}function worldLoadChunk(cx,cy){if(!worldData||cx<0||cy<0||cx>=Math.ceil(worldData.width/32)||cy>=Math.ceil(worldData.height/32))return;let key=`${cx}_${cy}`;if(worldChunks.has(key))return;let holder={cx,cy,ground:null,data:null};worldChunks.set(key,holder);const local=window.SMD_OFFLINE_CHUNKS?.[key];if(local){holder.data=local;holder.ground=worldMakeGround(local);return}holder.ground=new Image();holder.ground.src=`/assets/world/chunks/${key}.jpg`;fetch(`/world/chunks/${key}.json`).then(r=>{if(!r.ok)throw Error('chunk');return r.json()}).then(d=>{holder.data=d}).catch(()=>{worldChunks.delete(key)})}",
    b"if(!d)return;worldData=d;": b"if(!d)d=window.SMD_OFFLINE_META;if(!d)return;worldData=d;",
    b"if(h.ground.complete&&h.ground.naturalWidth)": b"if((h.ground.complete&&h.ground.naturalWidth)||h.ground.width)",
    b"const dream41=(()=>{": effects + b"\nconst dream41=(()=>{",
    b"worldGround();dream41.ground();worldBridges()":
        b"worldGround();worldDepth.ground();dream41.ground();worldBridges()",
    b"}}if(goal){let s=screen(goal.x,goal.y);":
        b"}worldDepth.ground();dream41.ground()}if(goal){let s=screen(goal.x,goal.y);",
    b"if(!worldData)return;let r=region(),t=now/1000":
        b"let r=region(),t=now/1000",
    b"village:[0,0,'warm']": b"village:[.28,.32,'warm']",
    b"[0,0,'warm']:/^D": b"[.28,.32,'warm']:/^D",
    b"ctx.restore();}\nwindow.motionAudit58=": b"ctx.restore();return true;}\nwindow.motionAudit58=",
    b"drawCharacter(g,s.x+hitPose56.dx,s.y+hitPose56.dy,scale,sex,p.dir,p.act,p.t,p.viewRow,['attack','cast'].includes(p.act)?(p.motionFace51??p.facing8):p.facing8,['attack','cast'].includes(p.act)?(p.motionWeapon51??equippedWeapon):equippedWeapon,p.skillMotion55===true);g.restore();drawLifePresentation(g,s,performance.now())":
        b"if(drawCharacter(g,s.x+hitPose56.dx,s.y+hitPose56.dy,scale,sex,p.dir,p.act,p.t,p.viewRow,['attack','cast'].includes(p.act)?(p.motionFace51??p.facing8):p.facing8,['attack','cast'].includes(p.act)?(p.motionWeapon51??equippedWeapon):equippedWeapon,p.skillMotion55===true))window.__smdPlayerCharacterPainted=true;g.restore();drawLifePresentation(g,s,performance.now())",
    b"ellipse(s.x,s.y,12*zoom,4*zoom,'#453d3260');if(loaded)":
        b"worldDepth.characterFoot(s,p.x,p.y);if(loaded)",
    b"ellipse(a.x,a.y,12*zoom,4*zoom,'#453d3260');if(loaded)":
        b"worldDepth.characterFoot(a,o.x,o.y);if(loaded)",
    b"let a=screen(o.x,o.y);petVisual.draw(g,a,zoom,o);":
        b"let a=screen(o.x,o.y);a.y-=worldDepth.deckHeight(o.x,o.y);petVisual.draw(g,a,zoom,o);",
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
