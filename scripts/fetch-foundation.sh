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
python3 scripts/externalize-game-images.py "$PWD/client/game.html" "$PWD/client/assets/embedded" "$PWD/client/character-motion-overrides.js"
python3 scripts/prepare-world-depth.py "$PWD/client/game.html"
