#!/bin/sh
# Installs this folder into Herdr.
#   ./install.sh            everything: every mod and program, the main-graph layout and its keys
#   ./install.sh bots       only the mods, programs or layouts named
#   ./install.sh --shell    also lets a program add itself to PATH in ~/.zshrc
#                           (harness-accounts, so claude and codex switch accounts)
# A program is programs/<name>/bin/*, copied into ~/.config/<name>/bin/; its
# setup.sh then runs. Only bin/ is replaced: a program's data next to it stays.
# Anything it replaces is first copied to ~/.config/herdr-app-backup/<time>/, so
# nothing of yours is lost. Each section of keys/keys.json replaces the section of
# the same name in Herdr's keys.json; your other sections are kept. Herdr reloads
# the files it sees change, so there's nothing to restart.
set -e
cd "$(dirname "$0")"
H="${HERDR_APP_HOME:-${HERDR_HOME:-$HOME/.config/herdr-app}}"
B="$H-backup/$(date +%Y%m%d-%H%M%S)"
[ -d "$H" ] || { echo "No Herdr folder at $H: install and open Herdr first."; exit 1; }
mkdir -p "$H/mods" "$H/layouts"

SHELL_SETUP=0; ONLY=
for a in "$@"; do case "$a" in --shell) SHELL_SETUP=1 ;; *) ONLY="$ONLY $a" ;; esac; done
export SHELL_SETUP
want() { [ -z "$ONLY" ] || echo " $ONLY " | grep -q " $1 "; }
backup() { mkdir -p "$B/$(dirname "$1")"; cp -R "$H/$1" "$B/$1"; }

for m in mods/*/; do
  m=$(basename "$m"); want "$m" || continue
  [ -e "$H/mods/$m" ] && backup "mods/$m"
  rm -rf "$H/mods/$m"
  cp -R "mods/$m" "$H/mods/$m"
  echo "mod     $m"
done

for p in programs/*/; do
  [ -d "$p" ] || continue
  p=$(basename "$p"); want "$p" || continue
  dest="$HOME/.config/$p"
  if [ -d "$dest/bin" ]; then mkdir -p "$B/programs/$p"; cp -R "$dest/bin" "$B/programs/$p/bin"; fi
  mkdir -p "$dest/bin"
  cp -p programs/$p/bin/* "$dest/bin/"
  echo "program $p  (~/.config/$p/bin)"
  [ -x "programs/$p/setup.sh" ] && "programs/$p/setup.sh" "$dest"
done

LAYOUT=
for l in layouts/*.json; do
  [ -e "$l" ] || continue
  n=$(basename "$l" .json); want "$n" || continue
  [ -e "$H/layouts/$n.json" ] && backup "layouts/$n.json"
  cp "$l" "$H/layouts/"
  echo "layout  $n"
  LAYOUT=1
done

# The keys belong to the layout: they come with it.
if [ -n "$LAYOUT" ] && [ -f keys/keys.json ]; then
  [ -f "$H/keys.json" ] && backup keys.json
  python3 - "$H/keys.json" keys/keys.json <<'PY'
import json, os, sys
dest, mine = sys.argv[1], json.load(open(sys.argv[2]))
keys = json.load(open(dest)) if os.path.exists(dest) else {}
keys.update(mine)
json.dump(keys, open(dest, "w"), indent=2, ensure_ascii=False)
print("keys    " + ", ".join(mine))
PY
fi

[ -d "$B" ] && echo "Backed up what was replaced to $B"
echo "Done. In Herdr, press ctrl-shift-l to switch to the main-graph layout."
