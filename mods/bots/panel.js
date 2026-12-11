import { div, svg } from "gpui-kit";
import { h_flex, v_flex, TextView, Editor, EditorState, InputState, Input } from "gpui-base";
import { theme, run, exec, openOverlay, shared, checking, watchFolder, readTextFile, writeTextFile, notify, pickFolder, window } from "herdr";
import {
  ICONS, AGENT_NAME, icon, spinner, avatar, mark, pill, groupHead, row, panelFrame, panelHeader, countPill, solidButton, chip, iconButton,
  heading, caption, card, group, settingRow, toggle, segmented, button, dropdown, ago, since, until, duration, firstLine, dateLabel,
} from "./ui.js";
import { cli, ROOT, NAV, REV, changed, openChat, chatsOf, STATUS_WORD, openDialog } from "./data.js";
import { whenLabel, menuItems } from "./dialogs.js";

// The Bots panel, beside Files, Changes and Git. Its list is the Agents list's: groups of plain
// rows, "Needs you" first. A bot's page has Home (what it's doing and asking), Automations,
// Memory and Settings, drawn as Herdr's Settings. Every action has one home, and a control shows
// only while it can do something: no automation switches on a paused bot, no undo before a tidy.

const TABS = [["home", "Home"], ["automations", "Automations"], ["memory", "Memory"], ["settings", "Settings"]];
const PERMISSION = {
  ask: "Asks you before commands and edits. Background runs can't ask, so they skip anything that needs approval (on Antigravity: shell commands).",
  auto: "Routine actions go ahead and risky ones are refused (each agent's own auto mode).",
  full: "No approvals and no sandbox, in chats and in runs. Only for a bot you'd trust at your keyboard.",
};
const EFFORT = { none: "None", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max", ultra: "Ultra" };
const UPKEEP = {
  nightly: "Each night after new work, it merges duplicates and archives stale lines. Lines you wrote are never changed.",
  weekly: "Once a week, it merges duplicates and archives stale lines. Lines you wrote are never changed.",
  off: "Only when you tidy it yourself.",
};
const NEW_BOT = (template) => openDialog({ role: "new", ...(template ? { template } : {}) });

export class Panel {
  init(cx) {
    this.data = null; this.error = null; this.busy = null;
    this.view = JSON.parse(localStorage.getItem("view") ?? "null") ?? { page: "list" };
    if (this.view.page === "run") this.view = { page: "bot", id: this.view.id, tab: "home" };
    this.open = new Set();      // expanded items, topics and run sections
    this.files = null;          // the shown bot's SOUL.md, MEMORY.md and open topics
    this.edit = null;           // { name, path, state, original }
    this.runDoc = null;         // the shown run, whole, and its steps
    this.navAt = shared(NAV)?.at ?? 0;
    this.rev = shared(REV) ?? 0;
    this.catalog = {};          // agent → { default, models }, from `herdr-bot models`
    this.picking = null;        // "model" | "effort" while its dropdown is open
    this.load(cx);
    if (this.view.page === "bot" && this.view.tab === "memory") this.loadFiles(cx);
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        try { await watchFolder(`${ROOT()}/.state`); } catch { await new Promise((r) => cx.timer.after(10000, r)); }
        this.load(cx);
      }
    });
    // Chats and workers live in hc, not in the bots' folder: look again now and then.
    cx.timer.every(20000, (cx) => { if (window()?.visible !== false) this.load(cx); });
  }

  // ---- data ------------------------------------------------------------------------------------

  load(cx) {
    if (this.loading) { this.again = true; return; }
    this.loading = true;
    cx.spawn(async (cx) => {
      try { this.data = await cli(["ls", "--json"], 30000); this.error = null; } catch (e) { this.error = String(e.message ?? e); }
      this.loading = false;
      if (this.view.page === "bot" && this.view.tab === "settings" && this.bot()) this.loadCatalog(cx, this.bot().agent);
      if (this.view.page === "run") this.loadRun(cx);
      if (this.view.page === "bot" && this.view.tab === "memory" && !this.edit) this.loadFiles(cx);
      cx.notify();
      if (this.again) { this.again = false; this.load(cx); }
    });
  }

  bot(id = this.view.id) { return this.data?.bots.find((b) => b.id === id) ?? null; }

  act(cx, label, work, after) {
    if (this.busy) return;
    this.busy = label; this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try { const r = await work(cx); after?.(r, cx); } catch (e) { this.error = String(e.message ?? e); }
      this.busy = null;
      changed();
      this.load(cx);
    });
  }

  go(cx, view) {
    this.view = view; this.edit = null; this.runDoc = null; this.error = null;
    localStorage.setItem("view", JSON.stringify(view));
    if (view.page === "run") this.loadRun(cx);
    if (view.page === "bot" && view.tab === "memory") this.loadFiles(cx);
    this.picking = null;
    if (view.page === "bot" && view.tab === "settings" && this.bot(view.id)) this.loadCatalog(cx, this.bot(view.id).agent);
    cx.notify();
  }

  loadFiles(cx) {
    const b = this.bot();
    if (!b) return;
    cx.spawn(async (cx) => {
      const read = (f) => readTextFile(`${b.home}/${f}`).catch(() => null);
      const files = { bot: b.id, soul: await read("SOUL.md"), memory: await read("MEMORY.md"), topics: {} };
      for (const f of b.topics) if (this.open.has(`topic:${b.id}:${f}`)) files.topics[f] = await read(`memory/${f}`);
      this.files = files;
      cx.notify();
    });
  }

  loadRun(cx) {
    const b = this.bot(), id = this.view.run;
    if (!b || !id) return;
    cx.spawn(async (cx) => {
      const text = await readTextFile(`${b.home}/runs/${id}.json`).catch(() => null);
      if (!text) { this.runDoc = { missing: true }; cx.notify(); return; }
      try {
        const doc = JSON.parse(text);
        const log = await readTextFile(`${b.home}/runs/${id}.log`).catch(() => null);
        this.runDoc = { ...doc, steps: steps(log ?? "", doc.agent ?? b.agent) };
      } catch { /* half-written: the next change reads it */ }
      cx.notify();
    });
  }

  // ---- actions ---------------------------------------------------------------------------------

  chat(cx, b, opts) { this.act(cx, `chat:${b.id}`, () => openChat(b, opts)); }

  answer(cx, b, item, text) {
    this.act(cx, `answer:${b.id}:${item.n}`, () => cli(["item", "answer", String(item.n), "--bot", b.id, "--text", text]), (r) => {
      notify({ title: `Sent to ${b.name}`, level: "success", timeout: 4000,
        body: r?.delivered === "chat" ? "In its open chat." : r?.delivered === "later" ? "It's in a run now; it gets your answer as soon as that ends." : "It picks it up now, in the background." });
    });
  }

  answerDialog(b, item) {
    openDialog({ role: "answer", bot: { id: b.id, name: b.name }, item: { n: item.n, title: item.title, ask: item.ask } });
  }

  editAutomation(b, a) {
    openDialog({ role: "automation", bot: { id: b.id, name: b.name }, ...(a ? { auto: a } : {}) });
  }

  menu(kind, b, extra = {}) {
    openOverlay({ mod: "bots", kind: "popup", at: "pointer", width: 220, height: 10 + menuItems(kind, b) * 31, props: { role: "menu", kind, bot: b, ...extra } });
  }

  // The models an agent takes, asked once per agent while the panel is open.
  loadCatalog(cx, agent) {
    if (this.catalog[agent]) return;
    this.catalog[agent] = { loading: true, default: {}, models: [] };
    cx.spawn(async (cx) => {
      try { this.catalog[agent] = await cli(["models", "--agent", agent, "--json"], 30000); } catch { delete this.catalog[agent]; }
      cx.notify();
    });
  }

  // Model, then effort: the effort list is the chosen model's, and it's hidden for a model without one.
  modelRows(t, b) {
    const cat = this.catalog[b.agent] ?? { loading: true, default: {}, models: [] };
    const named = (id) => cat.models.find((m) => m.id === id)?.name ?? id;
    const def = cat.default ?? {};
    const models = [
      { value: null, label: "Default", about: b.agent === "codex" && def.model ? `${named(def.model)}, from your Codex settings`
        : b.agent === "antigravity" && def.label ? `${def.label}, from your Antigravity settings` : "Your account's default" },
      ...cat.models.map((m) => ({ value: m.id, label: m.name, about: m.about })),
      ...(b.model && !cat.models.some((m) => m.id === b.model) && !cat.loading ? [{ value: b.model, label: b.model, about: "Set by name" }] : []),
    ];
    const efforts = cat.models.find((m) => m.id === (b.model ?? def.model))?.efforts ?? (cat.loading ? [] : null);
    const pick = (key) => ({
      open: this.picking === key,
      toggle: (cx) => { this.picking = this.picking === key ? null : key; cx.notify(); },
      close: (cx) => { if (this.picking === key) { this.picking = null; cx.notify(); } },
      pick: (v, cx) => { this.picking = null; if (v !== (b[key] ?? null)) this.act(cx, key, () => cli(["set", key, v ?? "", "--bot", b.id])); else cx.notify(); },
    });
    const rows = [settingRow(t, "Model", "For its chats and background runs.", dropdown(t, "model", models, b.model ?? null, { ...pick("model"), fallback: cat.loading ? "Loading…" : "Default" }))];
    if (efforts?.length) {
      rows.push(settingRow(t, "Effort", "How hard it thinks. Higher is slower and uses more of your plan.",
        dropdown(t, "effort", [{ value: null, label: "Default", about: b.agent === "codex" && def.effort && !b.model ? `${EFFORT[def.effort] ?? def.effort}, from your Codex settings`
          : b.agent === "antigravity" && !b.model && def.effort ? `${EFFORT[def.effort] ?? def.effort}, from your Antigravity settings`
          : (() => { const d = cat.models.find((m) => m.id === b.model)?.defaultEffort; return d ? `${EFFORT[d] ?? d}, the model's default` : "The model's own default"; })() },
          ...efforts.map((e) => ({ value: e, label: EFFORT[e] ?? e }))], b.effort ?? null, pick("effort"))));
    }
    return rows;
  }

  startEdit(name, text) {
    const t = theme(), b = this.bot();
    this.edit = {
      name, path: `${b.home}/${name}`, original: text,
      state: EditorState.new({ language: "markdown", value: text ?? "", line_numbers: false, folding: false, soft_wrap: true,
        syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } }),
    };
    this.edit.state.focus();
  }
  saveEdit(cx) {
    const e = this.edit;
    this.act(cx, "save", async () => { await writeTextFile(e.path, e.state.value(), e.original); }, (_r, cx) => { this.edit = null; this.loadFiles(cx); });
  }

  // ---- shared pieces ---------------------------------------------------------------------------

  // A line that needs reading: a warning or an error, with at most one way out.
  notice(t, text, color, action) {
    return h_flex().mx(2).my(4).px(12).py(9).gap(10).items_center().rounded(9).bg(`${color}1a`)
      .child(div().flex_1().min_w(0).text_size(12.5).text_color(color).child(text))
      .when(Boolean(action), (el) => el.child(action));
  }

  // A question a bot is waiting on: its quick replies, its suggested one solid, then your own words.
  question(t, b, item, withBot) {
    const q = item.ask?.[0];
    const context = [...(item.comments ?? [])].reverse().find((c) => c.by === "bot")?.text;
    const sending = this.busy === `answer:${b.id}:${item.n}`;
    return v_flex().id(`need-${b.id}-${item.n}`).px(8).py(8).gap(6).rounded(8)
      .child(h_flex().gap(7).items_center().min_w(0)
        .when(withBot, (el) => el.child(avatar(b, 18)).child(div().flex_none().text_size(12).text_color(t.muted).child(b.name)))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(withBot ? `· ${item.title}` : item.title))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(ago(item.updated ?? item.created))))
      .child(div().text_size(13).text_color(t.foreground).child(q?.q ?? "It's waiting for you to look at this."))
      .when(Boolean(context) && context !== q?.q, (el) => el.child(div().max_h(52).overflow_hidden().text_size(12).line_height("17px").text_color(t.muted).child(context)))
      .child(h_flex().pt(2).gap(6).flex_wrap()
        .children((q?.options ?? []).map((o, i) => button(t, `opt-${b.id}-${item.n}-${i}`, o, (cx) => this.answer(cx, b, item, o),
          { primary: q.recommended === i + 1, disabled: Boolean(this.busy), wrap: true })))
        .child(button(t, `reply-${b.id}-${item.n}`, sending ? "Sending…" : q?.options?.length ? "Something else…" : "Answer…", () => this.answerDialog(b, item), { disabled: Boolean(this.busy) })));
  }

  // ---- header ----------------------------------------------------------------------------------

  header(t, b) {
    const h = panelHeader(t);
    if (!b) {
      const n = this.data?.bots.length ?? 0;
      return h.child(div().font_semibold().child("Bots"))
        .child(div().flex_1())
        .when(this.loading && !this.data, (el) => el.child(spinner(t, 12, t.dim)))
        // With no bots the body's own button is the way in.
        .when(n > 0, (el) => el.child(chip(t, "new-bot", ICONS.plus, "New bot", () => NEW_BOT())));
    }
    const back = this.view.page === "run" ? { page: "bot", id: b.id, tab: "home" } : { page: "list" };
    const open = chatsOf(b);
    return h.pl(8).gap(7)
      .child(iconButton(t, "back", ICONS.back, (cx) => this.go(cx, back), { tip: this.view.page === "run" ? b.name : "All bots" }))
      .child(avatar(b, 22))
      .child(div().min_w(0).truncate().font_semibold().child(b.name))
      .child(icon(ICONS[b.agent], 12))
      .when(b.paused, (el) => el.child(pill(t, "Paused", t.dim)))
      .child(div().flex_1())
      .child(chip(t, "chat", ICONS.message, "Chat", (cx) => this.chat(cx, b), { disabled: this.busy === `chat:${b.id}`, tip: open.length ? "Go to its open chat" : "Start a chat" }))
      .child(iconButton(t, "bot-more", ICONS.more, () => this.menu("bot", b), { tip: "More" }));
  }

  tabs(t) {
    return h_flex().flex_none().px(12).py(10).border_b(1).border_color(t.border)
      .child(segmented(t, "tab", TABS, this.view.tab, (v, cx) => this.go(cx, { ...this.view, tab: v })));
  }

  // ---- the list --------------------------------------------------------------------------------

  list(t) {
    const d = this.data;
    if (!d.bots.length) return [this.empty(t)];
    const out = [];
    if (!d.daemon) out.push(this.notice(t, "Background work is stopped: schedules, GitHub events and memory upkeep are on hold.", t.ansi3,
      button(t, "start-daemon", "Start", (cx) => this.act(cx, "daemon", () => cli(["daemon", "ensure"])))));
    const needs = d.bots.flatMap((b) => b.items.filter((i) => i.status === "needs-you").map((i) => [b, i]));
    if (needs.length) out.push(groupHead(t, "Needs you", needs.length), ...needs.map(([b, i]) => this.question(t, b, i, true)));
    out.push(groupHead(t, "Bots", d.bots.length), ...d.bots.map((b) => this.botRow(t, b)));
    const gh = d.github, usesGh = d.bots.some((b) => !b.paused && b.automations.some((a) => a.enabled && a.trigger.kind === "github"));
    if (gh && !gh.ok && usesGh) out.push(this.notice(t, `GitHub automations are on hold: ${gh.error}. Run gh auth login in a terminal.`, t.ansi3));
    return out;
  }

  botRow(t, b) {
    const needs = b.items.filter((i) => i.status === "needs-you").length;
    const chats = chatsOf(b);
    const autos = b.paused ? [] : b.automations.filter((a) => a.enabled);
    const next = autos.filter((a) => a.next).sort((x, y) => x.next - y.next)[0];
    const watching = autos.filter((a) => a.trigger.kind === "github").length;
    let line, lineColor = t.dim;
    if (b.running) { line = `Running ${b.running.name}`; lineColor = t.working; }
    else if (chats.some((c) => c.status === "working")) { line = "Working in its chat"; lineColor = t.working; }
    else if (b.paused) line = "Paused";
    else if (next) line = `${next.name} ${until(next.next)}`;
    else if (watching) line = `Watching GitHub · ${watching} automation${watching > 1 ? "s" : ""}`;
    else line = b.description ?? "No job yet. Open its chat to give it one.";
    const status = b.running || chats.some((c) => c.status === "working") ? "working" : needs ? "blocked" : null;
    return row(t, `bot-${b.id}`, (cx) => this.go(cx, { page: "bot", id: b.id, tab: "home" }), { tall: true }).gap(10)
      .child(avatar(b, 30))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().min_w(0).truncate().text_color(t.foreground).child(b.name))
          .child(icon(ICONS[b.agent], 12)))
        .child(div().truncate().text_size(11.5).text_color(lineColor).child(line)))
      .when(Boolean(status), (el) => el.child(mark(t, status)));
  }

  empty(t) {
    const tpls = [["pr-review", "git-pull-request", "#3b82f6", "Review pull requests I'm asked to review"], ["ci-failures", "zap", "#ef4444", "Explain failing checks on my pull requests"], ["daily-standup", "calendar", "#f59e0b", "Write my standup every weekday morning"]];
    return v_flex().w_full()
      .child(v_flex().items_center().gap(8).px(16).pt(28).pb(18)
        .child(div().size(44).rounded(12).bg(t.surface).border_1().border_color(t.border).flex().items_center().justify_center().child(icon(ICONS.bot, 20, t.muted)))
        .child(div().pt(4).text_size(14).font_semibold().child("No bots yet"))
        .child(div().text_size(12.5).line_height("18px").text_color(t.muted).text_center()
          .child("A bot does a job for you with Claude Code, Codex or Antigravity: when you ask, on a schedule, or when something happens on GitHub. It reports back here and remembers what it learns."))
        .child(div().pt(6).child(solidButton(t, "first-bot", "New bot", () => NEW_BOT()))))
      .child(groupHead(t, "Start from a template"))
      .children(tpls.map(([id, icon, color, text]) => row(t, `tpl-${id}`, () => NEW_BOT(id))
        .child(avatar({ icon, color }, 20)).child(div().flex_1().min_w(0).truncate().child(text))
        .child(svg(ICONS.right).size(12).flex_none().text_color(t.dim))));
  }

  // ---- a bot: Home -----------------------------------------------------------------------------

  home(t, b) {
    const out = [];
    if (b.running) {
      out.push(row(t, "running", (cx) => this.go(cx, { page: "run", id: b.id, run: b.running.id }), { tall: true })
        .child(mark(t, "working"))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().truncate().child(`Running ${b.running.name}`))
          .child(div().text_size(11.5).text_color(t.dim).child(`Started ${since(b.running.started)} · open to watch`)))
        .child(button(t, "stop-run", this.busy === "stop" ? "Stopping…" : "Stop", (cx) => this.act(cx, "stop", () => cli(["run-cancel", b.running.id, "--bot", b.id])), { disabled: Boolean(this.busy) })));
    }
    const chats = chatsOf(b);
    if (chats.length) {
      out.push(groupHead(t, "Chats", chats.length));
      out.push(...chats.map((c, i) => row(t, `chat-${i}`, () => run("agent.focus", { terminal: c.terminal }))
        .child(mark(t, c.status === "blocked" ? "blocked" : c.status ?? "idle"))
        .child(div().flex_1().min_w(0).truncate().child(c.title || `${AGENT_NAME[b.agent]} chat`))
        .when(c.status !== "blocked", (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(STATUS_WORD[c.status] ?? "")))));
    }
    const open = b.items.filter((i) => !["done", "cancelled"].includes(i.status));
    const needs = open.filter((i) => i.status === "needs-you");
    if (needs.length) out.push(groupHead(t, "Needs you", needs.length), ...needs.map((i) => this.question(t, b, i, false)));
    const work = open.filter((i) => i.status !== "needs-you");
    const workers = b.workers.filter((w) => w.live || w.status === "running" || w.status === "blocked");
    if (work.length || workers.length) out.push(groupHead(t, "Working on", work.length + workers.length), ...work.map((i) => this.itemRow(t, b, i)), ...workers.map((w) => this.workerRow(t, b, w)));
    if (b.runs.length) out.push(groupHead(t, "Recent runs"), ...b.runs.slice(0, 12).map((r) => this.runRow(t, b, r)));
    if (!out.length) {
      const autos = b.automations.filter((a) => a.enabled).length;
      out.push(div().px(8).py(10).text_size(12.5).line_height("18px").text_color(t.muted)
        .child(autos ? `Nothing yet. Its ${autos > 1 ? "automations report" : "automation reports"} here after each run.`
          : "Nothing yet. Chat with it to hand it work, or add an automation so it works on its own."));
    }
    return out;
  }

  itemRow(t, b, i) {
    const key = `item:${b.id}:${i.n}`, open = this.open.has(key);
    const last = i.note ?? [...(i.comments ?? [])].reverse()[0]?.text;
    return v_flex().id(key).rounded(8).when(open, (el) => el.bg(t.surface))
      .child(row(t, `${key}-row`, (cx) => { open ? this.open.delete(key) : this.open.add(key); cx.notify(); }, { tall: true }).items_start()
        .child(div().pt(5).child(mark(t, i.status === "waiting" ? "idle" : "done", t.working)))
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().when(!open, (el) => el.truncate()).child(i.title))
          .when(Boolean(last) && !open, (el) => el.child(div().truncate().text_size(11.5).text_color(t.dim).child(i.status === "waiting" ? `Waiting on ${firstLine(i.note ?? last)}` : firstLine(last)))))
        .child(svg(open ? ICONS.down : ICONS.right).size(12).mt(3).flex_none().text_color(t.dim)))
      .when(open, (el) => el.child(v_flex().px(8).pl(28).pb(10).gap(8)
        .when(Boolean(i.doneMeans), (e) => e.child(div().text_size(12).text_color(t.muted).child(`Done when: ${i.doneMeans}`)))
        .when(Boolean(i.note), (e) => e.child(div().text_size(12).text_color(t.muted).child(`Waiting on: ${i.note}`)))
        .children((i.comments ?? []).slice(-6).map((c) => v_flex().gap(1)
          .child(div().text_size(11).text_color(t.dim).child(`${c.by === "owner" ? "You" : b.name} · ${ago(c.at)}`))
          .child(div().text_size(12.5).line_height("18px").child(c.text))))
        .when(i.links?.length > 0, (e) => e.child(v_flex().min_w(0).text_size(11.5).text_color(t.dim).children(i.links.map((l) => div().truncate().child(l)))))
        .child(h_flex().pt(2).gap(6)
          .child(button(t, `tell-${key}`, "Reply…", () => this.answerDialog(b, i)))
          .child(button(t, `done-${key}`, "Mark done", (cx) => this.act(cx, "done", () => cli(["item", "done", String(i.n), "--bot", b.id])), { disabled: Boolean(this.busy) })))));
  }

  workerRow(t, b, w) {
    const st = w.live ? w.agentStatus ?? "working" : w.status === "blocked" ? "blocked" : "idle";
    return row(t, `worker-${w.id}`, w.live ? () => run("agent.focus", { terminal: w.terminal }) : null, { tall: true })
      .child(mark(t, st))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(5).items_center().min_w(0).child(svg(ICONS.branch).size(12).flex_none().text_color(t.dim)).child(div().truncate().child(w.branch)))
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(w.report ? firstLine(w.report) : w.task)));
  }

  runRow(t, b, r) {
    const status = r.status === "running" ? "working" : null;
    const color = r.status === "failed" ? t.ansi1 : r.status === "done" && !r.quiet ? t.done : t.dim;
    const text = r.status === "running" ? "Running…" : r.status === "failed" ? firstLine(r.error) || "Didn't finish" : r.status === "cancelled" ? "Stopped" : r.quiet ? "Nothing to report" : firstLine(r.result);
    return row(t, `run-${r.id}`, (cx) => this.go(cx, { page: "run", id: b.id, run: r.id }), { tall: true }).items_start()
      .child(div().pt(5).child(status ? mark(t, status) : mark(t, "done", color)))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(h_flex().gap(6).items_center().min_w(0)
          .child(div().min_w(0).truncate().child(r.name))
          .when(r.kind === "github", (el) => el.child(svg(ICONS.github).size(11).flex_none().text_color(t.dim))))
        .child(div().truncate().text_size(11.5).text_color(r.status === "failed" ? t.ansi1 : t.dim).child(text)))
      .child(div().pt(1).flex_none().text_size(11).text_color(t.dim).child(ago(r.started)));
  }

  // ---- a bot: Automations ----------------------------------------------------------------------

  automations(t, b) {
    const out = [];
    if (b.paused) out.push(this.notice(t, "Paused. Its automations won't run until you resume it.", t.ansi3,
      button(t, "resume", "Resume", (cx) => this.act(cx, "paused", () => cli(["set", "paused", "false", "--bot", b.id])), { disabled: Boolean(this.busy) })));
    // Without the scheduler nothing below runs: say so here, where it matters, instead of promising times.
    const stopped = !this.data?.daemon;
    if (!b.paused && stopped && b.automations.some((a) => a.enabled)) out.push(this.notice(t, "Background work is stopped, so these won't run.", t.ansi3,
      button(t, "start-daemon", "Start", (cx) => this.act(cx, "daemon", () => cli(["daemon", "ensure"])), { disabled: Boolean(this.busy) })));
    const gh = this.data?.github;
    if (!b.paused && !stopped && gh && !gh.ok && b.automations.some((a) => a.enabled && a.trigger.kind === "github")) {
      out.push(this.notice(t, `GitHub automations are on hold: ${gh.error}. Run gh auth login in a terminal.`, t.ansi3));
    }
    // Empty, the body explains and holds the one button; with some, the heading carries it.
    if (!b.automations.length) {
      out.push(v_flex().px(8).pt(10).gap(10)
        .child(div().text_size(13).font_medium().child("No automations yet"))
        .child(div().text_size(12.5).line_height("18px").text_color(t.muted)
          .child("An automation runs this bot on its own: on a schedule, or when something happens on GitHub. You can also ask for one in its chat, like \"every weekday at 9, summarize my open PRs\"."))
        .child(h_flex().child(button(t, "add-auto", "New automation", () => this.editAutomation(b), { primary: true }))));
      return out;
    }
    out.push(groupHead(t, "Automations", b.automations.length, chip(t, "add-auto", ICONS.plus, "New", () => this.editAutomation(b), { tip: "New automation" })));
    out.push(...b.automations.map((a) => this.autoRow(t, b, a)));
    return out;
  }

  autoRow(t, b, a) {
    const isGh = a.trigger.kind === "github";
    const live = a.enabled && !b.paused && Boolean(this.data?.daemon);
    // The second line says what happens next, only while it can happen.
    let state = null, stateColor = t.dim;
    if (live) {
      if (a.pollError) { state = `GitHub: ${a.pollError}`; stateColor = t.ansi1; }
      else if (a.pending?.length) { state = `${a.pending.length} event${a.pending.length > 1 ? "s" : ""} queued until it's free`; stateColor = t.ansi3; }
      else if (isGh) state = a.seen ? (a.lastRun ? `Watching · last ran ${since(a.lastRun)}` : "Watching") : "Starts watching within 2 minutes";
      else if (a.next) state = `Next ${until(a.next)}${a.lastRun ? ` · last ran ${since(a.lastRun)}` : ""}`;
    }
    if (live && a.lastStatus === "failed" && !a.pollError) { state = `Last run didn't finish · ${state ?? ""}`; stateColor = t.ansi1; }
    return row(t, `auto-${a.id}`, () => this.editAutomation(b, a), { tall: true }).items_start()
      .child(svg(isGh ? ICONS.github : ICONS.clock).size(14).mt(2).flex_none().text_color(a.enabled ? t.muted : t.dim))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_color(a.enabled && !b.paused ? t.foreground : t.muted).child(a.name))
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(a.when ?? whenLabel(a.trigger)))
        .when(Boolean(state), (el) => el.child(div().truncate().text_size(11.5).text_color(stateColor).child(state))))
      .child(h_flex().flex_none().gap(4).items_center()
        // A paused bot's switches would change nothing you could see: Resume is above.
        .when(!b.paused, (el) => el.child(toggle(t, `toggle-${a.id}`, a.enabled, (cx) => this.act(cx, `toggle:${a.id}`, () => cli(["automation", a.enabled ? "pause" : "resume", a.id, "--bot", b.id])))))
        .child(iconButton(t, `more-${a.id}`, ICONS.more, () => this.menu("automation", b, { auto: a }), { tip: "More", size: 22 })));
  }

  // ---- a bot: Memory ---------------------------------------------------------------------------

  memory(t, b) {
    const f = this.files?.bot === b.id ? this.files : null;
    if (!f) return [div().p(4).text_size(12).text_color(t.dim).child("Loading…")];
    const doc = (name, text, title, about) => {
      const editing = this.edit?.name === name;
      const right = editing
        ? h_flex().gap(6).child(button(t, `cancel-${name}`, "Cancel", (cx) => { this.edit = null; cx.notify(); }))
          .child(button(t, `save-${name}`, this.busy === "save" ? "Saving…" : "Save", (cx) => this.saveEdit(cx), { primary: true, disabled: Boolean(this.busy) }))
        : this.edit ? null : button(t, `edit-${name}`, "Edit", (cx) => { this.startEdit(name, text); cx.notify(); });
      // Who it is reads once; its memory is what changes. SOUL.md shows its start until you ask for more.
      const key = `full:${b.id}:${name}`, long = name === "SOUL.md" && (text ?? "").split("\n").length > 8, full = !long || this.open.has(key);
      return group(t, title, [editing
        ? div().h(300).p(4).child(Editor.new(this.edit.state).size_full().text_size(12.5))
        : div().px(16).py(12).text_size(13).when(!full, (el) => el.max_h(150).overflow_hidden()).child(TextView.markdown(`md-${name}`, text?.trim().replace(/^# [^\n]*\n+/, "") || "_Empty._").selectable(true)),
        long && !editing ? h_flex().id(`${key}-more`).h(36).px(16).items_center().text_size(12.5).text_color(t.muted).cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => { full ? this.open.delete(key) : this.open.add(key); cx.notify(); }).child(full ? "Show less" : "Show all") : null], about, right);
    };
    const out = [
      doc("SOUL.md", f.soul, "Who it is", "From SOUL.md. Its first paragraph is the line under its name in the list."),
      doc("MEMORY.md", f.memory, "Memory", `From MEMORY.md · ${b.memoryLines} fact${b.memoryLines === 1 ? "" : "s"}. Every chat and run starts by reading it, and it adds a dated line when it learns something worth keeping.`),
    ];
    const topics = b.topics.filter((x) => x !== "archive.md").concat(b.topics.includes("archive.md") ? ["archive.md"] : []);
    if (topics.length) {
      out.push(group(t, "Notes", topics.map((name) => {
        const key = `topic:${b.id}:${name}`, open = this.open.has(key);
        return v_flex().id(key)
          .child(h_flex().id(`${key}-row`).min_h(44).px(16).gap(8).items_center().cursor_pointer().hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { open ? this.open.delete(key) : this.open.add(key); this.loadFiles(cx); cx.notify(); })
            .child(svg(open ? ICONS.down : ICONS.right).size(12).flex_none().text_color(t.dim))
            .child(div().flex_1().min_w(0).truncate().text_size(13).child(`memory/${name}`))
            .when(name === "archive.md", (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child("retired lines"))))
          .when(open, (el) => el.child(div().px(16).pb(12).pl(36).text_size(12.5).child(TextView.markdown(`md-${key}`, f.topics[name] ?? "…").selectable(true))));
      }), "Longer notes it looks up when it needs them."));
    }
    const rows = [settingRow(t, "Tidy memory", UPKEEP[b.upkeep],
      segmented(t, "upkeep", [["nightly", "Nightly"], ["weekly", "Weekly"], ["off", "Off"]], b.upkeep, (v, cx) => this.act(cx, "upkeep", () => cli(["set", "upkeep", v, "--bot", b.id]))))];
    // Undo is there only while there's a tidy to undo.
    if (b.lastTidy) rows.push(settingRow(t, "Last tidied", `${since(b.lastTidy.at).replace(/^./, (c) => c.toUpperCase())}: ${b.lastTidy.text}`,
      button(t, "undo-tidy", this.busy === "undo" ? "Undoing…" : "Undo", (cx) => this.act(cx, "undo", () => cli(["memory", "undo", "--bot", b.id]), (_r, cx) => this.loadFiles(cx)), { disabled: Boolean(this.busy) })));
    rows.push(settingRow(t, "Tidy now", b.running ? `Available when ${b.running.name} finishes.` : b.memoryLines < 2 ? "Nothing to tidy yet." : "Runs one tidy right away.",
      button(t, "tidy-now", this.busy === "tidy" ? "Starting…" : "Tidy", (cx) => this.act(cx, "tidy", () => cli(["memory", "tidy", "--bot", b.id])), { disabled: Boolean(b.running || this.busy) || b.memoryLines < 2 })));
    out.push(group(t, "Upkeep", rows, b.paused ? "Paused, so no upkeep runs. Resume it in Settings." : null));
    return out;
  }

  // ---- a bot: Settings -------------------------------------------------------------------------

  settingsTab(t, b) {
    const set = (key, value) => (cx) => this.act(cx, key, () => cli(["set", key, value, "--bot", b.id]));
    return [
      group(t, "Bot", [
        h_flex().min_h(52).px(16).py(12).gap(12).items_center().child(avatar(b, 32))
          .child(v_flex().flex_1().min_w(0).gap(2).child(div().text_size(13.5).child(b.name)).child(div().truncate().text_size(12).text_color(t.muted).child(b.description ?? "No description yet")))
          .child(button(t, "edit-look", "Edit", () => openDialog({ role: "edit", bot: { id: b.id, name: b.name, icon: b.icon, emoji: b.emoji, color: b.color } }))),
        settingRow(t, "Paused", "No automations or memory upkeep while paused. Chats still work.", toggle(t, "paused", b.paused, set("paused", String(!b.paused)))),
      ]),
      group(t, "Runs on", [
        settingRow(t, "Agent", "Uses its sign-in on this Mac. Switching resets model and effort.",
          segmented(t, "agent", [["claude", "Claude Code"], ["codex", "Codex"], ["antigravity", "Antigravity"]], b.agent, (v, cx) => { if (v !== b.agent) { this.loadCatalog(cx, v); set("agent", v)(cx); } })),
        ...this.modelRows(t, b),
        settingRow(t, "Permissions", PERMISSION[b.permission], segmented(t, "perm", [["ask", "Ask"], ["auto", "Auto"], ["full", "Full"]], b.permission, (v, cx) => set("permission", v)(cx))),
      ]),
      group(t, "Projects", b.projects.length
        ? b.projects.map((p, i) => h_flex().min_h(44).px(16).gap(10).items_center()
          .child(svg(ICONS.folder).size(14).flex_none().text_color(t.dim))
          .child(v_flex().flex_1().min_w(0).child(div().truncate().text_size(13).child(p.split("/").pop())).child(div().truncate().text_size(11.5).text_color(t.dim).child(p.replace(/^\/Users\/[^/]+/, "~"))))
          .child(iconButton(t, `rm-project-${i}`, ICONS.x, (cx) => this.act(cx, "project", () => cli(["projects", "remove", p, "--bot", b.id])), { tip: "Remove" })))
        : [div().px(16).py(14).text_size(12.5).text_color(t.muted).child("None yet. It works in its own folder.")],
      "Repositories it works in. Its chats can read them, and its workers check them out in their own worktrees.",
      button(t, "add-project", "Add folder…", (cx) => cx.spawn(async (cx) => {
        const p = await pickFolder({ prompt: "Add" });
        if (p) this.act(cx, "project", () => cli(["projects", "add", p, "--bot", b.id]));
      }))),
      group(t, "Files", [
        h_flex().min_h(52).px(16).py(10).gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.muted).child(b.home.replace(/^\/Users\/[^/]+/, "~")))
          .child(button(t, "finder", "Finder", () => exec("open", [b.home]).catch(() => null)))
          .child(button(t, "terminal", "Terminal", () => run("tab.new", { folder: b.home }))),
      ], "Its memory, rules and run history. Memory changes are saved in git, so they can be undone."),
      group(t, "Delete", [settingRow(t, "Delete this bot", "Stops its automations and moves its folder to ~/.herdr/bots/.trash.",
        button(t, "delete-bot", "Delete…", () => openDialog({ role: "confirm", kind: "delete-bot", bot: { id: b.id, name: b.name } })))]),
    ];
  }

  // ---- a run -----------------------------------------------------------------------------------

  runPage(t, b) {
    const r = this.runDoc;
    if (!r) return [div().p(4).text_size(12).text_color(t.dim).child("Loading…")];
    if (r.missing) return [div().p(4).text_size(12).text_color(t.dim).child("This run was deleted.")];
    const auto = b.automations.find((a) => a.id === r.automation);
    const state = r.status === "running" ? ["Running", t.working] : r.status === "done" ? [r.quiet ? "Nothing to report" : "Done", r.quiet ? t.dim : t.done]
      : r.status === "cancelled" ? ["Stopped", t.dim] : ["Didn't finish", t.ansi1];
    const why = { schedule: auto?.when ?? "On a schedule", github: "A GitHub event", upkeep: "Memory upkeep", answer: "Your answer", worker: "A worker's report", manual: "You asked" }[r.kind] ?? "You asked";
    const meta = [why, dateLabel(r.started, true),
      r.ended ? duration(r.ended - r.started) : `${duration(Date.now() - r.started)} so far`, r.cost ? `$${r.cost.toFixed(2)}` : null].filter(Boolean).join(" · ");
    // Continue resumes the run's own session; it only exists once the run has ended.
    const canContinue = Boolean(r.session) && r.status !== "running" && r.agent === b.agent && r.kind !== "upkeep";
    const canAgain = Boolean(auto) && r.status !== "running" && !b.running;
    const out = [
      v_flex().gap(6).px(2)
        .child(h_flex().gap(8).items_center()
          .child(r.status === "running" ? mark(t, "working") : mark(t, "done", state[1]))
          .child(div().flex_1().min_w(0).truncate().text_size(15).font_semibold().child(r.name)))
        .child(div().text_size(12).text_color(t.muted).child(`${state[0]} · ${meta}`))
        .when(r.status === "running" || canContinue || canAgain, (el) => el.child(h_flex().pt(6).gap(6).flex_wrap()
          .when(r.status === "running", (e) => e.child(button(t, "stop", this.busy === "stop" ? "Stopping…" : "Stop", (cx) => this.act(cx, "stop", () => cli(["run-cancel", r.id, "--bot", b.id])), { disabled: Boolean(this.busy) })))
          .when(canContinue, (e) => e.child(button(t, "continue", "Continue in chat", (cx) => this.chat(cx, b, { resume: r.session }), { primary: true })))
          .when(canAgain, (e) => e.child(button(t, "again", "Run again", (cx) => this.act(cx, "again", () => cli(["automation", "run", auto.id, "--bot", b.id, "--json"]), (res, cx) => { if (res?.id) this.go(cx, { page: "run", id: b.id, run: res.id }); }), { disabled: Boolean(this.busy) }))))),
    ];
    if (r.status === "failed" && r.error) out.push(card(t, [div().min_w(0).px(16).py(12).text_size(12.5).text_color(t.ansi1).child(r.error)]));
    if (r.result && !r.quiet) out.push(card(t, [div().w_full().min_w(0).overflow_hidden().px(16).py(12).text_size(13).child(TextView.markdown("run-result", r.result).w_full().selectable(true))]));
    const fold = (key, title, count, body) => {
      const open = this.open.has(key);
      return v_flex()
        .child(row(t, `${key}-head`, (cx) => { open ? this.open.delete(key) : this.open.add(key); cx.notify(); })
          .child(svg(open ? ICONS.down : ICONS.right).size(12).flex_none().text_color(t.dim))
          .child(div().flex_1().text_size(12.5).text_color(t.muted).child(title))
          .when(count != null, (el) => el.child(div().text_size(11).text_color(t.dim).child(String(count)))))
        .when(open, (el) => el.child(body()));
    };
    if (r.steps?.length) {
      // While it runs, the steps are the thing to watch: open, newest last.
      if (r.status === "running") this.open.add(`steps:${r.id}`);
      // What it said wraps, cut short; a tool call is one line: its short name, then its arguments ending in "…".
      // The whole step is in the tooltip.
      out.push(fold(`steps:${r.id}`, "What it did", `${r.steps.length} step${r.steps.length > 1 ? "s" : ""}`, () => v_flex().pl(28).pr(8).pb(4).gap(6).min_w(0)
        .children(r.steps.slice(-40).map((s, i) => {
          const text = oneLine(s.text);
          if (s.kind === "says") return div().min_w(0).text_size(12).line_height("17px").text_color(t.foreground).child(clip(text, 220));
          const [name, server] = toolName(s.kind);
          return h_flex().id(`step-${i}`).gap(8).items_center().min_w(0).tooltip(clip(`${server ? `${server}: ` : ""}${name}  ${text}`, 600))
            .child(div().flex_none().max_w(110).truncate().text_size(11.5).font_medium().text_color(t.muted).child(name))
            .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(clip(text, 200)));
        }))));
    }
    out.push(fold(`prompt:${r.id}`, "What it was asked", null, () => div().pl(28).pr(8).pb(4).text_size(12).line_height("17px").text_color(t.muted).child(r.prompt ?? "")));
    return out;
  }

  // ---- render ----------------------------------------------------------------------------------

  render(cx) {
    const t = theme();
    const nav = shared(NAV);
    if (nav?.at > this.navAt) {
      this.navAt = nav.at;
      // A toast moves the panel only when it shows the list: it never pulls you off a page you're reading.
      if (nav.page === "list") this.go(cx, { page: "list" });
      else if (nav.bot && (!nav.fromToast || this.view.page === "list")) {
        this.go(cx, nav.page === "run" && nav.run ? { page: "run", id: nav.bot, run: nav.run } : { page: "bot", id: nav.bot, tab: nav.tab ?? "home" });
      }
    }
    if ((shared(REV) ?? 0) !== this.rev) { this.rev = shared(REV) ?? 0; this.load(cx); }
    let b = this.view.page !== "list" ? this.bot() : null;
    if (this.view.page !== "list" && this.data && !b) { this.view = { page: "list" }; b = null; }
    const settingsLike = b && this.view.page === "bot" && (this.view.tab === "memory" || this.view.tab === "settings");
    let body;
    if (!this.data) body = [this.error ? this.notice(t, this.error, t.ansi1) : div().p(8).text_size(12).text_color(t.dim).child("Loading…")];
    else if (!b) body = this.list(t);
    else if (this.view.page === "run") body = this.runPage(t, b);
    else body = { automations: () => this.automations(t, b), memory: () => this.memory(t, b), settings: () => this.settingsTab(t, b) }[this.view.tab]?.() ?? this.home(t, b);
    if (this.error && this.data) body.unshift(this.notice(t, this.error, t.ansi1, iconButton(t, "dismiss", ICONS.x, (cx) => { this.error = null; cx.notify(); }, { color: t.ansi1 })));
    return panelFrame(t, "bots-panel")
      .child(this.header(t, b))
      .when(Boolean(b) && this.view.page === "bot", (el) => el.child(this.tabs(t)))
      .child(v_flex().id(`bots-body-${this.view.page}-${this.view.tab ?? ""}-${this.view.id ?? ""}`).flex_1().min_h(0).overflow_y_scrollbar()
        .when(settingsLike || this.view.page === "run", (el) => el.p(14).gap(20))
        .when(!settingsLike && this.view.page !== "run", (el) => el.p(6).pb(12))
        .children(body.filter(Boolean)));
  }
}

// A step's text on one line, and cut to n characters.
const oneLine = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
// "mcp__mixpanel__Run-Query" → ["Run-Query", "mixpanel"]; a built-in tool keeps its name.
const toolName = (kind) => { const m = /^mcp__(.+?)__(.+)$/.exec(kind ?? ""); return m ? [m[2], m[1]] : [kind ?? "Tool", null]; };
// A tool's arguments as "key: value, …", which wraps and reads better than packed JSON.
const argsText = (i) => Object.entries(i).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join(", ").slice(0, 300);

// What a run did, step by step, from its log: what it said and the tools it used.
function steps(log, agent) {
  const out = [], said = new Map();
  for (const line of log.split("\n")) {
    if (!line.startsWith("{")) continue;
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (agent === "claude" && e.type === "assistant") {
      for (const c of e.message?.content ?? []) {
        if (c.type === "text" && c.text?.trim()) out.push({ kind: "says", text: c.text.trim() });
        if (c.type === "tool_use") {
          const i = c.input ?? {};
          out.push({ kind: c.name, text: i.description ?? i.command ?? i.file_path ?? i.pattern ?? i.url ?? i.query ?? argsText(i) });
        }
      }
    }
    if (agent === "codex" && e.type === "item.completed") {
      const it = e.item ?? {};
      if (it.type === "agent_message") out.push({ kind: "says", text: it.text });
      else if (it.type === "command_execution") out.push({ kind: "Shell", text: it.command });
      else if (it.type === "file_change") out.push({ kind: "Edit", text: (it.changes ?? []).map((c) => c.path).join(", ") });
      else if (it.type === "web_search") out.push({ kind: "Search", text: it.query });
      else if (it.type === "mcp_tool_call") out.push({ kind: "Tool", text: `${it.server}.${it.tool}` });
    }
    if (agent === "antigravity" && e.step_update?.state === "DONE") {
      const st = e.step_update;
      if (st.step_type === "tool") {
        const p = st.tool_info?.parameters ?? {};
        out.push({ kind: st.tool_name ?? "Tool", text: p.CommandLine ?? p.AbsolutePath ?? p.TargetFile ?? p.Query ?? p.Url ?? Object.values(p).find((v) => typeof v === "string") ?? "" });
      }
      if (st.step_type === "agent_response") { const t = (said.get(st.step_index) ?? "") + (st.text_delta ?? ""); if (t.trim()) out.push({ kind: "says", text: t.trim() }); }
    } else if (agent === "antigravity" && e.step_update?.step_type === "agent_response" && e.step_update.text_delta) {
      said.set(e.step_update.step_index, (said.get(e.step_update.step_index) ?? "") + e.step_update.text_delta);
    }
  }
  return out;
}
