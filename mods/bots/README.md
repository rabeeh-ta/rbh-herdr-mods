# Bots

Bots in the style of Orca's, for Herdr. A bot is a Claude Code, Codex or Antigravity (`agy`) agent with a job, a memory and a home folder. It
works when you chat with it, on a schedule, or when something happens on GitHub, and it reports back in the Bots panel.

## Where things are

- **Top bar:** the Bots button after Git (block `bots-bar` in the `main-graph` layout, role `bar`). It shows how many
  questions are waiting, and a spinner while a bot runs. ⌘⇧B opens and closes the panel.
- **Panel:** `bots` in the `panel-body` stack. The list shows what needs you, then every bot. A bot's page has Home,
  Automations, Memory and Settings tabs.
- **Chats:** tabs in a space named "Bots", running in the bot's folder with its rules appended to the system prompt.
  The first chat in a new bot's folder stops once at Claude's "trust this folder" prompt.
- **Model and effort:** a bot's Settings tab, as dropdowns. Claude Code offers its model aliases (Fable, Opus, Sonnet,
  Haiku, Opus plan). Codex offers its own list (`codex debug models`), and its Default comes from `~/.codex/config.toml`.
  Antigravity's list comes from `agy models`, one line per model and effort, grouped into a model with
  its efforts; a run passes the listed id for the effort (`--model gemini-…-low`) and never `--effort`,
  which makes agy run a different model. Its Default is the model in `~/.gemini/antigravity-cli/settings.json`.
- **Antigravity:** it reads the bot's `AGENTS.md` itself. Background runs are `agy -p … --output-format
  stream-json` with `AGY_CLI_DISABLE_AUTO_UPDATE=true`, resumed with `--conversation <id>`. Permissions: Auto is
  `--mode auto`, Full `--dangerously-skip-permissions`; Ask asks in chats, and in background runs (which can't
  ask) allows reading and writing files and refuses shell commands (`--settings`, session-only). A memory tidy
  only reads.
  The effort levels shown are the ones the chosen model takes. Switching agent puts both back to Default.
- **Engine:** `bin/herdr-bot.mjs`, linked to `~/.local/bin/herdr-bot`. The panel and the bots themselves use the same
  command. `herdr-bot help` lists everything.
- **Daemon:** `herdr-bot daemon run`, started by the top-bar button. Every 15 seconds it runs schedules, checks GitHub
  through `gh` (every 2 minutes) and does memory upkeep. It keeps running when the window closes:
  `herdr-bot daemon stop` stops it.

## A bot's folder: `~/.herdr/bots/<id>/`

| File | What it is |
|---|---|
| `SOUL.md` | Who it is. Its first paragraph is the description shown in the list. |
| `MEMORY.md` | One dated fact per line, newest first. Every chat and run starts with its first 200 lines, given as notes, not instructions. |
| `memory/<topic>.md` | Details it reads only when it needs them. `archive.md` holds lines retired by upkeep. |
| `memory/journal/YYYY-MM.md` | One line per finished item or run, written by the engine, not the model. |
| `items.json` | Its work: in-progress, waiting, needs-you (with a question and quick replies), done. |
| `automations.json` | Schedules (daily, weekdays, weekly, every, once, cron) and GitHub events. |
| `runs/` | Each background run: what it was asked, its log, its result. A run is stopped after 90 minutes (upkeep after 15). |
| `inbox.json` | Answers and worker reports that came in during a run. Each starts as a run of its own when that run ends. |
| `AGENTS.md`, `CLAUDE.md` | The rules written before each chat or run. |

The folder is a git repository that tracks only SOUL.md, MEMORY.md and memory/. Memory upkeep commits before and after
it changes anything. "Undo" reverts that tidy's own commit, so what the bot learned since stays; if it has since changed
the same lines, nothing is undone. A tidy works from line numbers, so if a chat changes MEMORY.md while it runs, it
changes nothing and tries again next time.

## Memory upkeep

Nightly (the default), weekly or off. It runs after 3 AM, only when the memory changed. The model gets the numbered
MEMORY.md lines without any tools, and answers with operations: merge, retire (moved to the archive) or demote (moved to
a topic file). The engine applies them, with limits:

- Lines you wrote ("always", "never", "prefer"…) and lines without a date stay as they are.
- At most a third of the lines can go in one upkeep.

## GitHub

Through the `gh` CLI, signed in as you:

- Your review is requested, a check fails on your PR, an issue is assigned to you, you're mentioned.
- In one repository: a PR opens, a PR merges, an issue opens.

The first check only records what's already there, so only new events start a run.

## Not here (Orca has them)

Slack and Linear connectors, groups of bots, and the proactive "look around".
