#!/bin/sh
# Installs everything in this folder into Herdr: each mods/<name> replaces
# ~/.config/herdr-app/mods/<name>, each layouts/<name>.json is copied over, and
# each section of keys/keys.json replaces the section of the same name in
# Herdr's keys.json (your other key sections are kept; the old file is saved as
# keys.json.bak). Herdr reloads the files it sees change.
set -e
cd "$(dirname "$0")"
H="${HERDR_HOME:-$HOME/.config/herdr-app}"
mkdir -p "$H/mods" "$H/layouts"

for m in mods/*/; do
  m=$(basename "$m")
  rm -rf "$H/mods/$m"
  cp -R "mods/$m" "$H/mods/$m"
  echo "mod     $m"
done

for l in layouts/*.json; do
  [ -e "$l" ] || continue
  cp "$l" "$H/layouts/"
  echo "layout  $(basename "$l" .json)"
done

if [ -f keys/keys.json ]; then
  [ -f "$H/keys.json" ] && cp "$H/keys.json" "$H/keys.json.bak"
  python3 - "$H/keys.json" keys/keys.json <<'PY'
import json, os, sys
dest, mine = sys.argv[1], json.load(open(sys.argv[2]))
keys = json.load(open(dest)) if os.path.exists(dest) else {}
keys.update(mine)
json.dump(keys, open(dest, "w"), indent=2, ensure_ascii=False)
print("keys    " + ", ".join(mine))
PY
fi

echo "Done. Press cmd-shift-l in Herdr to switch layouts."
