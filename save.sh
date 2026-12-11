#!/bin/sh
# The reverse of install.sh: copies what's live in Herdr back into this folder,
# so changes you (or your Herdr agent) made in ~/.config/herdr-app aren't lost.
#   ./save.sh                saves every mod and layout already in this folder
#   ./save.sh my-mod main-x  also adds the mod my-mod / the layout main-x
# Key sections for your layouts (layout:<name>) are saved too.
set -e
cd "$(dirname "$0")"
H="${HERDR_APP_HOME:-${HERDR_HOME:-$HOME/.config/herdr-app}}"
mkdir -p mods layouts keys

names="$*"
for m in mods/*/; do [ -d "$m" ] && names="$names $(basename "$m")"; done
for l in layouts/*.json; do [ -e "$l" ] && names="$names $(basename "$l" .json)"; done

for n in $(echo $names | tr ' ' '\n' | sort -u); do
  # A name is one folder or file: never ".", ".." or a path.
  case "$n" in .|..|*/*|-*|"") echo "skip    $n (not a name)"; continue ;; esac
  found=
  if [ -d "$H/mods/$n" ]; then
    rsync -a --delete --exclude gpui-kit.d.ts --exclude jsconfig.json --exclude .DS_Store "$H/mods/$n/" "mods/$n/"
    echo "mod     $n"; found=1
  fi
  if [ -f "$H/layouts/$n.json" ]; then
    cp "$H/layouts/$n.json" layouts/
    echo "layout  $n"; found=1
  fi
  [ -n "$found" ] || echo "skip    $n (not in $H)"
done

# Programs: only the files already listed in programs/<name>/bin, so a program's
# data, and anything else in its folder, never comes here.
for f in programs/*/bin/*; do
  [ -f "$f" ] || continue
  p=$(echo "$f" | cut -d/ -f2); src="$HOME/.config/$p/bin/$(basename "$f")"
  [ -f "$src" ] && cp -p "$src" "$f"
done
for p in programs/*/; do [ -d "$p" ] && echo "program $(basename "$p")"; done

python3 - "$H/keys.json" keys/keys.json layouts <<'PY'
import json, os, sys
live, out, layouts = sys.argv[1:]
if not os.path.exists(live): sys.exit()
keys = json.load(open(live))
mine = {f[:-5] for f in os.listdir(layouts) if f.endswith(".json")}
saved = {s: v for s, v in keys.items() if s.startswith("layout:") and s[7:] in mine}
json.dump(saved, open(out, "w"), indent=2, ensure_ascii=False)
if saved: print("keys    " + ", ".join(saved))
PY
