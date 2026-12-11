#!/usr/bin/env bash
set -euo pipefail
url="${FOUNDATION_URL:-https://github.com/yycrrsh11-code/sinmyodam-online/releases/download/v0.1.0/SINMYODAM_ONLINE_V010_FOUNDATION.zip}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
curl -fsSL --retry 3 "$url" -o "$tmp/foundation.zip"
unzip -q "$tmp/foundation.zip" -d "$tmp"
root="$tmp/sinmyodam_online"
python3 "$root/backup/restore.py" "$PWD/client/game.html"
sha256sum "$PWD/client/game.html"
python3 scripts/externalize-game-images.py "$PWD/client/game.html" "$PWD/client/assets/embedded"
python3 scripts/prepare-world-depth.py "$PWD/client/game.html"

# Bounded source-only compatibility check: no runtime data or credentials.
python3 - <<'PY'
from pathlib import Path
import re
s=Path('client/game.html').read_text(encoding='utf-8')
for label, marker, before, after in [('hunt','btn.onclick=()=>hunt?stop():window.huntSettings125.open(start);',1000,6500),('basic',"kind:'basic'",300,400),('action','function action(q)',0,1800)]:
    i=s.find(marker)
    if i<0:
        print('SMD compatibility',label,'marker not found');continue
    part=s[max(0,i-before):i+after]
    part=re.sub(r'data:[^"\']{100,}', '[asset]',part)
    print('SMD compatibility',label,part[:3500])
PY
