# rbh-herdr-mods

All my Herdr customizations in one place. One command installs them on any Mac
that has Herdr.

```sh
./install.sh
```

## What's in it

| | Name | What it is |
|---|---|---|
| Mod | `git-graph` | Git graph panel and pane (from github.com/rabeeh-ta/herdr-git-graph, plus local changes not released yet: diff wrapping, a repository inside a repository) |
| Mod | `harness-accounts` | Accounts panel |
| Mod | `bots` | Bots, after Orca's: bots that work with Claude Code or Codex, on schedules and GitHub events (through `gh`), with a memory. A **Bots** button after Git, a panel, and the `herdr-bot` command. See `mods/bots/README.md` |
| Mod | `tabs-graph` | Herdr's `tabs` mod (cloned from 0.1.10) with a **Git** button beside Files and Changes |
| Layout | `main-graph` | Herdr's `main` layout (cloned from 0.1.10) with the Git and Bots panels, using `tabs-graph` and a `bots-bar` block after it |
| Keys | `layout:main-graph` | ⌘G opens and closes the Git panel, ⌘⇧B the Bots panel |

## Folder layout

```
mods/<name>/          copied to ~/.config/herdr-app/mods/<name>/
layouts/<name>.json   copied to ~/.config/herdr-app/layouts/
keys/keys.json        sections merged into ~/.config/herdr-app/keys.json
```

## Day to day

- **Install or update Herdr from this folder:** `./install.sh`. It replaces only
  the mods and layouts listed here, merges the key sections, and keeps a
  `keys.json.bak`.
- **Changed something live in Herdr?** `./save.sh` copies every mod and layout
  listed here back from `~/.config/herdr-app`.
- **Add a new mod or layout:** `./save.sh <name>` (for example
  `./save.sh my-mod main-x`).

Herdr writes `gpui-kit.d.ts` and `jsconfig.json` into every mod it loads, so
they aren't kept here.

## Notes

- `tabs-graph` and `main-graph` are clones of Herdr's built-in `tabs` and `main`
  (0.1.10). When Herdr changes those, the clones keep the old versions until you
  clone them again and add the Git button back
  (see herdr-git-graph's `docs/top-bar.md`).
- Bots keep their own data in `~/.herdr/bots` (one folder per bot, its memory
  kept in git there). That isn't part of this folder: copy it yourself to move
  your bots to another Mac.
- `cmd-shift-l` switches layouts, back to Herdr's `main` if anything goes wrong.
