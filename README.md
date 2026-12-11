# rbh-herdr-mods

My Herdr customizations: a Git graph, Bots that work for you
with Claude Code or Codex, an Accounts panel, and the layout that puts them in the
top bar beside Files and Changes.

## Install

Paste this to the agent in your Herdr (Claude Code, Codex, or any other):

```
Install the Herdr mods from https://github.com/rabeeh-ta/rbh-herdr-mods. Read the "For agents" section of its README first and follow it.
```

To install only some of them, say which:

```
Install only the bots mod from https://github.com/rabeeh-ta/rbh-herdr-mods. Read the "For agents" section of its README first and follow it.
```

Or by hand:

```sh
git clone https://github.com/rabeeh-ta/rbh-herdr-mods
cd rbh-herdr-mods && ./install.sh          # or: ./install.sh bots
```

Then press `ctrl-shift-l` in Herdr until the `main-graph` layout shows. Anything the install replaced is kept in
`~/.config/herdr-app-backup/<time>/`.

To update, pull and install again: `git pull && ./install.sh`.

## What's in it

| | Name | What it is | Needs |
|---|---|---|---|
| Mod | `git-graph` | A commit graph of the focused terminal's repository, with branch, merge, rebase and push from menus. A **Git** button in the top bar (⌘G). Also at [herdr-git-graph](https://github.com/rabeeh-ta/herdr-git-graph) | `git` |
| Mod | `bots` | Bots that do a job for you with Claude Code or Codex: in a chat, on a schedule, or when something happens on GitHub. Each has a memory, and reports back in a panel. A **Bots** button in the top bar (⌘⇧B). See [`mods/bots/README.md`](mods/bots/README.md) | Node.js; Claude Code or Codex signed in; `gh` signed in for GitHub automations |
| Mod | `harness-accounts` | Several Claude Code and Codex logins, switched per agent, with their usage in the top bar | Its own program in `~/.config/harness-accounts`, not in this repository. Without it the Accounts button stays hidden |
| Mod | `tabs-graph` | Herdr's tab bar (cloned from 0.1.10) with the Accounts, Git and Bots buttons | |
| Layout | `main-graph` | Herdr's `main` layout (cloned from 0.1.10) with the panels above and the Bots button after Git | the four mods |
| Keys | `layout:main-graph` | ⌘G opens the Git panel, ⌘⇧B the Bots panel, in that layout only | |

The panels show in the `main-graph` layout. Installing a mod without it puts the
files in place, but its button and panel only appear in a layout that has them.

Tested on macOS with Herdr 0.1.21.

## For agents

You're installing these mods for the person. Herdr's own guide is
`~/.config/herdr-app/AGENTS.md` (or `$HERDR_APP_HOME/AGENTS.md`); read it if
you haven't. Then:

1. **Clone** this repository to a temporary folder:
   `git clone --depth 1 https://github.com/rabeeh-ta/rbh-herdr-mods`.
2. **Choose what to install.** Everything, unless the person named some. The
   panels need the `main-graph` layout and `tabs-graph`, so for "only bots" or
   "only the git graph", ask whether they also want the layout. If they use a
   layout of their own, offer to add the panel to it instead (see
   `layouts/main-graph.json`: the `bots-bar` block in the `topbar` row, and the
   `graph` and `bots` children of `panel-body`).
3. **Check what's already there.** List `~/.config/herdr-app/mods/` and
   `layouts/`. If a mod or layout of the same name exists and isn't from this
   repository, tell the person before replacing it (`install.sh` backs it up, but
   they should know).
4. **Install** with `./install.sh` (everything) or `./install.sh <name> …`.
   It honours `HERDR_APP_HOME`, backs up whatever it replaces, and merges the
   `layout:main-graph` key section into `keys.json` without touching others.
5. **Check** each installed mod: `herdr-app check ~/.config/herdr-app/mods/<name>`,
   then `herdr-app status` (its `errors` should be empty).
6. **Check what the mods need** and tell the person what's missing, without
   installing anything yourself:
   - bots: `node --version` (any recent Node), `claude --version` or
     `codex --version`, and for GitHub automations `gh auth status`.
   - git-graph: `git --version`.
   - harness-accounts: it works only if `~/.config/harness-accounts/bin/harness-accounts`
     exists. If it doesn't, say so: the Accounts button stays hidden, nothing breaks.
7. **Show it**: `herdr-app do layout.switch '{"name":"main-graph"}'`, then tell
   the person where the new buttons are (Git and Bots, at the right of the top
   bar) and that `ctrl-shift-l` switches back to their old layout.
8. Delete the temporary clone.

Don't edit the mods' code to make them install: if a check fails, report the
error to the person.

## Folder layout

```
mods/<name>/          copied to ~/.config/herdr-app/mods/<name>/
layouts/<name>.json   copied to ~/.config/herdr-app/layouts/
keys/keys.json        sections merged into ~/.config/herdr-app/keys.json
install.sh            installs all of it, or the names given
save.sh               the reverse: copies what's live in Herdr back here
```

Herdr writes `gpui-kit.d.ts` and `jsconfig.json` into every mod it loads, so
they aren't kept here.

## Notes

- `tabs-graph` and `main-graph` are clones of Herdr's built-in `tabs` and `main`
  (0.1.10). They don't get Herdr's later changes to those until they're cloned
  again and the buttons added back (see herdr-git-graph's `docs/top-bar.md`).
- Bots keep their data in `~/.herdr/bots`, one folder per bot, its memory kept
  in git there. It isn't part of this repository: copy it yourself to move your
  bots to another Mac.
- `ctrl-shift-l` switches layouts, back to Herdr's own `main` if anything goes wrong.

## Working on it (for me)

- Changed something live in Herdr? `./save.sh` copies every mod and layout listed
  here back from `~/.config/herdr-app`. `./save.sh <name>` adds a new one.
- Then commit and push.
