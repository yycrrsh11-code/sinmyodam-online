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
    b"const dream41=(()=>{": effects + b"\nconst dream41=(()=>{",
    b"worldGround();dream41.ground();worldBridges()":
        b"worldGround();worldDepth.ground();dream41.ground();worldBridges()",
    b"}}if(goal){let s=screen(goal.x,goal.y);":
        b"}worldDepth.ground();dream41.ground()}if(goal){let s=screen(goal.x,goal.y);",
    b"if(!worldData)return;let r=region(),t=now/1000":
        b"let r=region(),t=now/1000",
    b"village:[0,0,'warm']": b"village:[.28,.32,'warm']",
    b"[0,0,'warm']:/^D": b"[.28,.32,'warm']:/^D",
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
