"""Move embedded base64 image payloads out of the V64 HTML into immutable files."""
from __future__ import annotations

import base64
import hashlib
import mmap
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

source = Path(sys.argv[1])
asset_root = Path(sys.argv[2])
motion_script = Path(sys.argv[3]) if len(sys.argv) > 3 else None
asset_root.mkdir(parents=True, exist_ok=True)
pattern = re.compile(rb"data:((?:image/(?:webp|png|jpeg|jpg|gif)|audio/(?:wav|mpeg|ogg|mp4)));base64,([A-Za-z0-9+/=]+)")
motion_pairs = {}
if motion_script and motion_script.exists():
    text = motion_script.read_text()
    for prefix, url in re.findall(r"\['([A-Za-z0-9+/]{96})',\s*'(/assets/motions/(?:male|female)/(?:idle|walk|attack|hit|death)\.webp)'\]", text):
        motion_pairs[prefix.encode()] = url.encode()
extensions = {b"image/webp": "webp", b"image/png": "png", b"image/jpeg": "jpg", b"image/jpg": "jpg", b"image/gif": "gif", b"audio/wav": "wav", b"audio/mpeg": "mp3", b"audio/ogg": "ogg", b"audio/mp4": "m4a"}
seen: dict[bytes, bytes] = {}
replaced = 0

with source.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
    matches = list(pattern.finditer(data))
    if not matches:
        print("No embedded images found")
        raise SystemExit(0)
    with tempfile.NamedTemporaryFile(dir=source.parent, delete=False) as output:
        try:
            cursor = 0
            for match in matches:
                mime, encoded = match.group(1), match.group(2)
                raw = base64.b64decode(encoded, validate=True)
                digest = hashlib.sha256(raw).hexdigest().encode()
                path = motion_pairs.get(encoded[:96]) or (b"/assets/embedded/" + digest + b"." + extensions[mime].encode())
                if path not in seen:
                    if path.startswith(b"/assets/embedded/"):
                        target = asset_root / f"{digest.decode()}.{extensions[mime]}"
                        if not target.exists():
                            target.write_bytes(raw)
                    seen[path] = path
                output.write(data[cursor:match.start()])
                output.write(seen[path])
                cursor = match.end()
                replaced += 1
            output.write(data[cursor:])
            output.flush()
            os.chmod(output.name, source.stat().st_mode)
            os.replace(output.name, source)
        finally:
            Path(output.name).unlink(missing_ok=True)

print(f"Externalized {replaced} media references into {len(seen)} asset URLs")
