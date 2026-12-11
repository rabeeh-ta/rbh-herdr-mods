import { exec, home, appHome, run, spaces, panes, layout, notify, setShared, shared, openOverlay } from "herdr";

// Everything the Bots mod changes goes through bin/herdr-bot.mjs, the same command the bots use,
// so the panel, the bots and the daemon keep one set of rules. Reads come back as JSON.

export const cliPath = () => `${appHome()}/mods/bots/bin/herdr-bot.mjs`;
export const ROOT = () => `${home()}/.herdr/bots`;
export const NAV = "bots.nav";      // { bot, page, run, at }: where the panel should go (a toast, a new bot)
export const REV = "bots.rev";      // bumped by the panel and dialogs after a change they made

let NODE = null;
// Herdr's exec has the person's PATH; nvm and the like can still hide node, so look a little.
export async function nodeBin() {
  if (NODE) return NODE;
  for (const c of ["node", "/opt/homebrew/bin/node", "/usr/local/bin/node"]) {
    try { if ((await exec(c, ["-v"], { timeout: 8000 })).code === 0) return (NODE = c); } catch { /* next */ }
  }
  try {
    const r = await exec("/bin/zsh", ["-lic", "command -v node"], { timeout: 15000 });
    const p = r.stdout.trim().split("\n").pop();
    if (p?.startsWith("/")) return (NODE = p);
  } catch { /* below */ }
  throw new Error("Bots needs Node.js: install it so `node` is on your PATH");
}

export async function cli(args, timeout = 30000) {
  const r = await exec(await nodeBin(), [cliPath(), ...args], { timeout });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || `exit ${r.code}`).trim().replace(/^herdr-bot: /, "").split("\n")[0]);
  const out = r.stdout.trim();
  if (!out) return null;
  try { return JSON.parse(out); } catch { return out; }
}

// Every Bots dialog opens at one size, Herdr's worktree dialog's width; forms scroll inside it.
export const DIALOG = { width: 560, height: 520 };
export const openDialog = (props) => openOverlay({ mod: "bots", kind: "dialog", ...DIALOG, props });

export const changed = () => setShared(REV, (shared(REV) ?? 0) + 1);
export const go = (nav) => setShared(NAV, { ...nav, at: Date.now() });

// ---- the panel in the layout -------------------------------------------------------------

export function find(node, id) {
  if (node?.id === id) return node;
  for (const c of node?.children ?? []) { const f = find(c, id); if (f) return f; }
  return null;
}
export function panelState() {
  const root = layout(), panel = find(root, "panel"), body = find(root, "panel-body");
  const there = Boolean(panel && body?.children?.some((c) => c.id === "bots"));
  return { there, open: there && !panel.hidden && body.active === "bots" };
}
export function showPanel() {
  const s = panelState();
  if (!s.there) {
    notify({ title: "The Bots panel isn't in this layout", body: "It's in the main-graph layout. Switch layouts with ⌃⇧L.", level: "warning" });
    return false;
  }
  run("layout.select", { stack: "panel-body", child: "bots" });
  run("layout.show", { id: "panel" });
  return true;
}
export function togglePanel() {
  const s = panelState();
  if (s.open) run("layout.hide", { id: "panel" }); else showPanel();
}

// ---- chats -------------------------------------------------------------------------------

// A bot's chats are the agent terminals running in its home, wherever they are.
export const chatsOf = (bot) => panes().filter((p) => p.terminal && p.cwd === bot.home && p.program?.agent);

// Bot chats open as tabs in one space, "Bots", so they stay together as Orca's sidebar section does.
export async function openChat(bot, { fresh = false, last = false, resume = null } = {}) {
  const open = chatsOf(bot);
  if (open.length && !fresh && !last && !resume) { run("agent.focus", { terminal: open[0].terminal }); return; }
  const spec = await cli(["chat-argv", "--bot", bot.id, ...(last ? ["--continue"] : []), ...(resume ? ["--resume", resume] : [])]);
  const args = { name: spec.name, folder: spec.folder, argv: spec.argv };
  if (spec.task) args.task = spec.task;
  const space = spaces().find((s) => s.named && s.name === "Bots" && !s.machine);
  if (space) run("tab.new", { space: space.id, ...args });
  else run("space.new", { name: "Bots", folder: spec.folder, tab: spec.name, argv: spec.argv, ...(spec.task ? { task: spec.task } : {}) });
}

export const STATUS_WORD = { working: "Working", blocked: "Needs you", done: "Done", idle: "Idle" };
