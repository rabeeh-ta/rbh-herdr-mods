import { div, svg } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, TextareaState, Textarea, Popup } from "gpui-base";
import { theme, props, closeOverlay, readTextFile, appHome, knownAgents, pickFolder, openOverlay, checking, exec, panes } from "herdr";
import {
  ICONS, BOT_ICONS, avatar, segmented, stepper, dialog, fieldLabel, hint, inputBox, areaBox, dialogButton, dialogButtons, row, groupHead,
  menuItem, iconButton,
} from "./ui.js";
import { cli, changed, go, openChat, showPanel, chatsOf, openDialog } from "./data.js";

// The Bots mod's dialogs and menus, drawn as Herdr's own: the picker (a search field over rows
// you can arrow through), the prompt (labels over fields, buttons at the bottom right), the
// confirm dialog and the new-tab menu. A field shows only while it means something: the time
// only for daily, weekday and weekly schedules, the days only for weekly, the repository only
// for GitHub events.

const COLORS = ["#3b82f6", "#a855f7", "#ec4899", "#ef4444", "#f97316", "#f59e0b", "#22c55e", "#14b8a6", "#0ea5e9", "#64748b"];
const EVENTS = [
  ["review-requested", "Your review is requested", false],
  ["ci-failed", "A check fails on your pull request", false],
  ["issue-assigned", "An issue is assigned to you", false],
  ["mention", "You're mentioned", false],
  ["pr-opened", "A pull request opens", true],
  ["pr-merged", "A pull request merges", true],
  ["issue-opened", "An issue opens", true],
];
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const close = () => closeOverlay(props().overlay);

export function whenLabel(tr) {
  if (!tr) return "When you ask";
  if (tr.kind === "github") return (EVENTS.find((e) => e[0] === tr.event)?.[1] ?? tr.event);
  const at = (s) => { const [h, m] = s.split(":").map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`; };
  if (tr.kind === "daily") return `Daily at ${at(tr.at)}`;
  if (tr.kind === "weekdays") return `Weekdays at ${at(tr.at)}`;
  if (tr.kind === "weekly") return `${tr.days.map((d) => DAY[d]).join(", ")} at ${at(tr.at)}`;
  return "On a schedule";
}

// The same, short enough for the template list's right edge.
const SHORT = { "review-requested": "Review requested", "ci-failed": "A check fails", "issue-assigned": "Issue assigned", mention: "Mentioned",
  "pr-opened": "PR opens", "pr-merged": "PR merges", "issue-opened": "Issue opens" };
function whenShort(tr) {
  if (!tr) return "When you ask";
  if (tr.kind === "github") return SHORT[tr.event] ?? tr.event;
  return whenLabel(tr).replace(/^Weekdays at /, "Weekdays ").replace(/ at /, " ");
}

// Inputs remember whether they have focus, for the accent edge.
function watchFocus(state, self, key) {
  state.on("focus", (_e, cx) => { self.focused = key; cx.notify(); });
  state.on("blur", (_e, cx) => { if (self.focused === key) self.focused = null; cx.notify(); });
}

const errorLine = (t, e) => div().pt(10).text_size(12).text_color(t.ansi1).child(e);

// The icon and colour pickers, shared by New bot and Name and picture. The icons show in the chosen colour.
function looks(t, self) {
  return v_flex().gap(8)
    .child(h_flex().gap(2).flex_wrap().children(BOT_ICONS.map((n) => div().id(`icon-${n}`).size(28).rounded(7).flex().items_center().justify_center()
      .cursor_pointer().when(n === self.icon, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip(n)
      .on_click((_ev, cx) => { self.icon = n; cx.notify(); })
      .child(svg(`mods/bots/icons/${n}.svg`).size(16).text_color(n === self.icon ? self.color : t.muted)))))
    .child(h_flex().gap(6).px(4).children(COLORS.map((c) => div().id(`color-${c}`).size(18).rounded(9).bg(c).cursor_pointer()
      .border_2().border_color(c === self.color ? t.foreground : t.popover)
      .on_click((_ev, cx) => { self.color = c; cx.notify(); }))));
}

// The picture as a button: a click opens the icon and colour choices under it.
function picture(t, self, size = 36) {
  const trigger = div().id("picture").rounded(Math.max(5, Math.round(size * 0.26))).border_1().border_color(self.picking ? t.accent : t.input)
    .cursor_pointer().hover((s) => s.border_color(t.accent)).tooltip("Change the picture")
    .on_click((_e, cx) => { self.picking = !self.picking; cx.notify(); })
    .child(avatar({ icon: self.icon, emoji: self.emoji, color: self.color }, size - 2));
  return Popup.new("picture-popover", trigger).when(Boolean(self.picking), (el) => el.content(
    v_flex().w(300).mt(4).p(10).rounded(8).border_1().border_color(t.border).bg(t.popover).shadow_md()
      .on_mouse_down_out((_e, cx) => { self.picking = false; cx.notify(); })
      .child(looks(t, self))));
}

// ---- new bot ---------------------------------------------------------------------------------------

export class NewBot {
  init(cx) {
    this.handle = cx.focus_handle();
    this.templates = [];
    this.page = "pick"; this.at = 0; this.filter = "";
    this.icon = "bot"; this.color = COLORS[0]; this.agent = "claude"; this.permission = "auto"; this.projects = [];
    this.installed = null; this.busy = false; this.error = null; this.focused = "search";
    this.search = InputState.new({ placeholder: "Search templates…" });
    this.search.on("change", (_e, cx) => { this.filter = this.search.value(); this.at = 0; cx.notify(); });
    this.search.on("submit", (_e, cx) => this.choose(cx, this.choices()[this.at]));
    watchFocus(this.search, this, "search");
    this.name = InputState.new({ placeholder: "Scout" });
    this.name.on("submit", (_e, cx) => this.create(cx));
    watchFocus(this.name, this, "name");
    this.purpose = TextareaState.new({ placeholder: "e.g. Reviews the PRs I'm asked to review and flags risky changes. Optional: you can tell it in its first chat.", rows: 3 });
    watchFocus(this.purpose, this, "purpose");
    this.search.focus();
    cx.timer.after(600, () => { if (this.page === "pick") this.search.focus(); });
    cx.spawn(async (cx) => {
      try { this.templates = JSON.parse(await readTextFile(`${appHome()}/mods/bots/templates.json`)); } catch { this.templates = []; }
      const want = props()?.template;
      if (want) this.choose(cx, this.templates.find((x) => x.id === want) ?? null);
      cx.notify();
    });
    // The repository of the pane you're in, offered as its first project.
    const here = panes().find((p) => p.focused)?.cwd;
    if (here && !checking()) cx.spawn(async (cx) => {
      try {
        const r = await exec("git", ["-C", here, "rev-parse", "--show-toplevel"], { timeout: 5000 });
        if (r.code === 0 && r.stdout.trim()) { this.suggested = r.stdout.trim(); cx.notify(); }
      } catch { /* not a repository */ }
    });
    if (!checking()) cx.spawn(async (cx) => {
      try {
        const list = await knownAgents();
        const has = (k) => list.some((a) => a.key === k && a.installed);
        this.installed = { claude: has("claude"), codex: has("codex"), antigravity: has("antigravity") };
        if (!this.installed.claude) this.agent = ["codex", "antigravity"].find((k) => this.installed[k]) ?? this.agent;
      } catch { this.installed = null; }
      cx.notify();
    });
  }

  // null stands for "start from scratch", the first row.
  choices() {
    const f = this.filter.trim().toLowerCase();
    const tpls = this.templates.filter((x) => !f || `${x.name} ${x.line}`.toLowerCase().includes(f));
    return f ? tpls : [null, ...tpls];
  }

  choose(cx, tpl) {
    if (tpl === undefined) return;
    this.tpl = tpl; this.page = "form"; this.error = null;
    this.name.set_value(tpl?.name ?? "");
    this.purpose.set_value("");
    this.icon = tpl?.icon ?? "bot";
    this.color = tpl?.color ?? COLORS[Math.floor(Math.random() * COLORS.length)];
    this.name.focus();
    cx.timer.after(150, () => this.name.focus());
    cx.notify();
  }

  create(cx) {
    if (this.busy) return;
    const name = this.name.value().trim();
    if (!name) { this.error = "Give it a name."; cx.notify(); return; }
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const purpose = this.purpose.value().trim();
        const bot = await cli(["create", "--json", "--name", name, "--agent", this.agent, "--permission", this.permission, "--icon", this.icon, "--color", this.color,
          ...(this.tpl ? ["--template", this.tpl.id] : []), ...(purpose ? ["--purpose", purpose] : []), ...this.projects.flatMap((p) => ["--project", p])]);
        changed();
        showPanel();
        go({ bot: bot.id, page: "bot", tab: "home" });
        await openChat(bot);
        close();
      } catch (e) { this.error = String(e.message ?? e); this.busy = false; cx.notify(); }
    });
  }

  key(e, cx) {
    if (this.page === "form") {
      if (e.key === "enter" && (e.modifiers?.platform || e.modifiers?.control)) { this.create(cx); cx.stop_propagation(); }
      return;
    }
    const n = this.choices().length;
    if (!n) return;
    if (e.key === "down") this.at = (this.at + 1) % n;
    else if (e.key === "up") this.at = (this.at + n - 1) % n;
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  pickPage(t) {
    const list = this.choices();
    const item = (tpl, i) => row(t, tpl ? `tpl-${tpl.id}` : "scratch", (cx) => this.choose(cx, tpl), { selected: i === this.at, tall: true })
      .gap(10)
      .child(avatar(tpl ?? { icon: "bot", color: "#64748b" }, 30))
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().text_color(t.foreground).child(tpl ? tpl.name : "Start from scratch"))
        .child(div().truncate().text_size(11.5).text_color(t.dim).child(tpl ? tpl.line : "Name it and give it a job.")))
      .when(Boolean(tpl), (el) => el.child(h_flex().flex_none().gap(5).items_center().text_size(11).text_color(t.dim)
        .child(svg(tpl.automations[0]?.trigger?.kind === "github" ? ICONS.github : tpl.automations.length ? ICONS.clock : ICONS.message).size(12).flex_none())
        .child(whenShort(tpl.automations[0]?.trigger))));
    const scratch = !this.filter.trim();
    return v_flex().flex_1().min_h(0).gap(10).pt(12)
      .child(h_flex().h(36).flex_none().px(10).gap(8).items_center().rounded(9).border_1().border_color(this.focused === "search" ? t.accent : t.input).bg(t.background)
        .child(svg(ICONS.search).size(15).text_color(t.dim))
        .child(Input.new(this.search).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
      .child(v_flex().id("templates").flex_1().min_h(0).overflow_y_scrollbar()
        .children(list.map((tpl, i) => [...(scratch && i === 1 ? [groupHead(t, "Templates")] : []), item(tpl, i)]).flat())
        .when(!list.length, (el) => el.child(div().px(8).py(8).text_color(t.dim).child(this.templates.length ? "No template matches." : "Loading templates…"))));
  }

  addProject(cx) {
    cx.spawn(async (cx) => {
      const p = await pickFolder({ prompt: "Add" });
      if (p && !this.projects.includes(p)) this.projects.push(p);
      cx.notify();
    });
  }

  formPage(t) {
    const agentChoice = [["claude", "Claude Code", this.installed && !this.installed.claude], ["codex", "Codex", this.installed && !this.installed.codex],
      ["antigravity", "Antigravity", this.installed && !this.installed.antigravity]];
    const perm = {
      ask: "Asks before commands and edits. Background runs skip what needs approval.",
      auto: "Approves routine actions and refuses risky ones, in chats and runs.",
      full: "No approvals and no sandbox. Only for a bot you'd trust at your keyboard.",
    }[this.permission];
    const tilde = (p) => p.replace(/^\/Users\/[^/]+/, "~");
    const suggest = this.suggested && !this.projects.includes(this.suggested) ? this.suggested : null;
    return v_flex().id("new-form").flex_1().min_h(0).overflow_y_scrollbar().pr(4)
      .child(fieldLabel(t, "Name").pt(10))
      .child(h_flex().gap(10).items_center().child(picture(t, this)).child(inputBox(t, Input.new(this.name), this.focused === "name").flex_1()))
      .child(fieldLabel(t, "Who it is and what it does"))
      .child(areaBox(t, Textarea.new(this.purpose), this.focused === "purpose", 54))
      // Projects: the folders it works in. Each is a row; the button adds one.
      .child(h_flex().pt(14).pb(6).items_center()
        .child(div().flex_1().text_size(11.5).text_color(t.dim).child("Projects"))
        .child(dialogButton(t, "add-project", "Add folder…", false, (cx) => this.addProject(cx)).h(28).px(10)))
      .children(this.projects.map((p, i) => row(t, `project-${i}`, null).px(10).rounded(8).bg(t.background).border_1().border_color(t.input).mb(4)
        .child(svg(ICONS.folder).size(13).flex_none().text_color(t.dim))
        .child(div().flex_none().child(p.split("/").pop()))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(tilde(p)))
        .child(iconButton(t, `rm-${i}`, ICONS.x, (cx) => { this.projects.splice(i, 1); cx.notify(); }, { size: 20, tip: "Remove" }))))
      .when(Boolean(suggest), (el) => el.child(row(t, "suggest", (cx) => { this.projects.push(suggest); cx.notify(); }).px(10)
        .child(svg(ICONS.plus).size(13).flex_none().text_color(t.dim))
        .child(div().flex_none().text_color(t.muted).child(`Add ${suggest.split("/").pop()}`))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(`the folder you're in · ${tilde(suggest)}`))))
      .when(!this.projects.length && !suggest, (el) => el.child(div().text_size(12).text_color(t.dim).child("Optional. Without one it works in its own folder, and can still use gh.")))
      .child(h_flex().gap(16).items_start()
        .child(v_flex().child(fieldLabel(t, "Runs on").pt(14)).child(segmented(t, "agent", agentChoice, this.agent, (v, cx) => { this.agent = v; cx.notify(); })))
        .child(v_flex().child(fieldLabel(t, "Permissions").pt(14)).child(segmented(t, "perm", [["ask", "Ask"], ["auto", "Auto"], ["full", "Full"]], this.permission, (v, cx) => { this.permission = v; cx.notify(); }))))
      .child(hint(t, perm))
      .when(Boolean(this.tpl?.automations?.length), (el) => el.child(hint(t,
        `Comes with the ${this.tpl.automations.map((x) => `"${x.name}"`).join(" and ")} automation${this.tpl.automations.length > 1 ? "s" : ""}, turned on in its first chat.`).pt(4)));
  }

  render() {
    const t = theme();
    const form = this.page === "form";
    return dialog(t, "bots-new", this.handle, form && this.tpl ? `New bot: ${this.tpl.name}` : "New bot", (e, cx) => this.key(e, cx), close)
      .child(form ? this.formPage(t) : this.pickPage(t))
      .when(Boolean(this.error), (el) => el.child(errorLine(t, this.error)))
      .when(form, (el) => el.child(dialogButtons([
        dialogButton(t, "back", "Back", false, (cx) => { this.page = "pick"; this.error = null; this.search.focus(); cx.notify(); }),
        dialogButton(t, "create", this.busy ? "Creating…" : "Create and chat", true, (cx) => this.create(cx), { disabled: this.busy }),
      ])));
  }
}

// ---- add or edit an automation ---------------------------------------------------------------------

// "2026-12-14 15:00" in local time: what the engine reads back as local time.
function localStamp(t) {
  const d = new Date(t), p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export class AutomationDialog {
  init(cx) {
    const a = props().auto;
    const tr = a?.trigger ?? { kind: "weekdays", at: "09:00" };
    this.handle = cx.focus_handle();
    this.mode = tr.kind === "github" ? "github" : "schedule";
    this.kind = tr.kind === "github" ? "weekdays" : tr.kind;
    this.days = new Set(tr.days ?? [1]);
    this.hours = tr.kind === "every" ? Math.max(1, Math.round(tr.ms / 3600e3)) : 4;
    // An interval set in minutes (from a chat: "every 30m") stays as it is unless the stepper moves.
    this.everyMs = tr.kind === "every" ? tr.ms : null; this.hours0 = this.hours;
    this.event = tr.event ?? "review-requested";
    this.busy = false; this.error = null; this.focused = "name";
    const state = (key, opts, Kind = InputState) => { const s = Kind.new(opts); watchFocus(s, this, key); return s; };
    this.name = state("name", { value: a?.name ?? "", placeholder: "Morning digest" });
    this.prompt = state("prompt", { value: a?.prompt ?? "", placeholder: "What to do each time, as you'd ask it in a chat.", rows: 5 }, TextareaState);
    this.at = state("at", { value: typeof tr.at === "string" ? tr.at : "09:00", placeholder: "09:00" });
    this.once = state("once", { value: tr.kind === "once" ? localStamp(tr.at) : "", placeholder: "in 2h, or 2026-12-14 15:00" });
    this.cron = state("cron", { value: tr.cron ?? "", placeholder: "0 9 * * 1-5" });
    this.repo = state("repo", { value: tr.repo ?? "", placeholder: "owner/name" });
    this.name.on("submit", (_e, cx) => this.save(cx));
    this.name.focus();
    cx.timer.after(600, () => { if (this.focused === "name") this.name.focus(); });
  }

  whenArgs() {
    if (this.mode === "github") {
      const repo = this.repo.value().trim();
      return ["--github", this.event, ...(repo ? ["--repo", repo] : [])];
    }
    const at = this.at.value().trim() || "09:00";
    switch (this.kind) {
      case "daily": return ["--daily", at];
      case "weekdays": return ["--weekdays", at];
      case "weekly": return ["--weekly", [...this.days].sort().map((d) => DAY[d].toLowerCase()).join(",") || "mon", "--at", at];
      case "every": return ["--every", this.everyMs && this.hours === this.hours0 && this.everyMs % 3600e3 ? `${Math.round(this.everyMs / 60000)}m` : `${this.hours}h`];
      case "once": return ["--once", this.once.value().trim() || "in 1h"];
      case "cron": return ["--cron", this.cron.value().trim()];
      default: return [];
    }
  }

  save(cx) {
    if (this.busy) return;
    const { bot, auto } = props();
    const name = this.name.value().trim(), prompt = this.prompt.value().trim();
    if (!name || !prompt) { this.error = !name ? "Give it a name." : "Say what it should do."; cx.notify(); return; }
    if (this.mode === "github" && EVENTS.find((e) => e[0] === this.event)?.[2] && !this.repo.value().trim()) { this.error = "This event needs a repository."; cx.notify(); return; }
    if (this.mode === "schedule" && this.kind === "weekly" && !this.days.size) { this.error = "Pick at least one day."; cx.notify(); return; }
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const args = ["--bot", bot.id, "--name", name, "--prompt", prompt, ...this.whenArgs()];
        await cli(auto ? ["automation", "edit", auto.id, ...args] : ["automation", "add", ...args]);
        changed();
        close();
      } catch (e) { this.error = String(e.message ?? e); this.busy = false; cx.notify(); }
    });
  }

  render() {
    const t = theme();
    const { bot, auto } = props();
    const needsRepo = EVENTS.find((e) => e[0] === this.event)?.[2];
    const schedule = v_flex()
      .child(h_flex().pt(10).child(segmented(t, "kind", [["daily", "Daily"], ["weekdays", "Weekdays"], ["weekly", "Weekly"], ["every", "Every"], ["once", "Once"], ["cron", "Cron"]], this.kind, (v, cx) => { this.kind = v; cx.notify(); })))
      .when(this.kind === "weekly", (el) => el.child(fieldLabel(t, "On")).child(h_flex().gap(4).children(DAY.map((d, i) => div().id(`day-${i}`).w(42).h(30).flex().items_center().justify_center().rounded(8)
        .border_1().border_color(this.days.has(i) ? t.accent : t.input).bg(this.days.has(i) ? t.selected : t.background).text_size(12)
        .text_color(this.days.has(i) ? t.foreground : t.muted).cursor_pointer()
        .on_click((_e, cx) => { this.days.has(i) ? this.days.delete(i) : this.days.add(i); cx.notify(); }).child(d)))))
      .when(["daily", "weekdays", "weekly"].includes(this.kind), (el) => el.child(fieldLabel(t, "Time (24-hour)")).child(inputBox(t, Input.new(this.at), this.focused === "at").w(120)))
      .when(this.kind === "every", (el) => el.child(fieldLabel(t, "Every")).child(h_flex().child(stepper(t, "hours", `${this.hours}h`,
        (cx) => { this.hours = Math.max(1, this.hours - 1); cx.notify(); }, (cx) => { this.hours = Math.min(48, this.hours + 1); cx.notify(); }))))
      .when(this.kind === "once", (el) => el.child(fieldLabel(t, "When")).child(inputBox(t, Input.new(this.once), this.focused === "once")).child(hint(t, "A date and time, or how long from now. It turns itself off after it runs.")))
      .when(this.kind === "cron", (el) => el.child(fieldLabel(t, "Cron expression")).child(inputBox(t, Input.new(this.cron), this.focused === "cron").w(220)).child(hint(t, "minute hour day month weekday, in local time")));
    const github = v_flex()
      .child(v_flex().pt(8).children(EVENTS.map(([id, text, repo]) => row(t, `ev-${id}`, (cx) => { this.event = id; cx.notify(); }, { selected: this.event === id })
        .child(div().size(14).flex_none().rounded(7).border_1().border_color(this.event === id ? t.accent : t.input).flex().items_center().justify_center()
          .child(this.event === id ? div().size(7).rounded(4).bg(t.accent) : div()))
        .child(div().flex_1().child(text)).when(repo, (el) => el.child(div().text_size(11).text_color(t.dim).child("one repository"))))))
      .child(fieldLabel(t, needsRepo ? "Repository" : "Repository (optional)"))
      .child(inputBox(t, Input.new(this.repo), this.focused === "repo"))
      .child(hint(t, `${needsRepo ? "" : "Empty watches every repository you're in. "}Checked every 2 minutes with your gh sign-in; only new events start a run.`));
    return dialog(t, "bots-automation", this.handle, auto ? "Edit automation" : `New automation for ${bot.name}`, null, close)
      .child(v_flex().id("auto-form").flex_1().min_h(0).overflow_y_scrollbar().pr(4)
        .child(fieldLabel(t, "Name"))
        .child(inputBox(t, Input.new(this.name), this.focused === "name"))
        .child(h_flex().pt(16).items_center().child(div().flex_1().text_size(11.5).text_color(t.dim).child("When"))
          .child(segmented(t, "mode", [["schedule", "On a schedule"], ["github", "On GitHub"]], this.mode, (v, cx) => { this.mode = v; this.error = null; cx.notify(); })))
        .child(this.mode === "github" ? github : schedule)
        .child(fieldLabel(t, "What to do"))
        .child(areaBox(t, Textarea.new(this.prompt), this.focused === "prompt", 104))
        .child(hint(t, "Each report shows in the bot's Home, with a notification. It stays quiet when there's nothing to report.")))
      .when(Boolean(this.error), (el) => el.child(errorLine(t, this.error)))
      .child(dialogButtons([
        dialogButton(t, "cancel", "Cancel", false, close),
        dialogButton(t, "save", this.busy ? "Saving…" : auto ? "Save" : "Add", true, (cx) => this.save(cx), { disabled: this.busy }),
      ]));
  }
}

// ---- answer, run in background ---------------------------------------------------------------------

export class TextDialog {
  init(cx) {
    const { role } = props();
    this.handle = cx.focus_handle();
    this.busy = false; this.error = null; this.focused = "text";
    this.text = TextareaState.new({ placeholder: role === "answer" ? "Your reply" : "e.g. Check my open PRs for failing checks", rows: 5 });
    watchFocus(this.text, this, "text");
    this.text.focus();
    cx.timer.after(600, () => this.text.focus());
  }

  send(cx) {
    const { role, bot, item } = props();
    const text = this.text.value().trim();
    if (!text || this.busy) return;
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (role === "answer") await cli(["item", "answer", String(item.n), "--bot", bot.id, "--text", text]);
        else {
          const r = await cli(["run", "--bot", bot.id, "--prompt", text, "--json"]);
          go({ bot: bot.id, page: "run", run: r.id });
        }
        changed();
        close();
      } catch (e) { this.error = String(e.message ?? e); this.busy = false; cx.notify(); }
    });
  }

  render() {
    const t = theme();
    const { role, bot, item } = props();
    const answer = role === "answer";
    return dialog(t, "bots-text", this.handle, answer ? (item.ask?.length ? `Answer ${bot.name}` : `Reply to ${bot.name}`) : `Run ${bot.name} in the background`,
      (e, cx) => { if (e.key === "enter" && (e.modifiers?.platform || e.modifiers?.control)) { this.send(cx); cx.stop_propagation(); } }, close)
      .child(fieldLabel(t, answer ? (item.ask?.[0]?.q ?? item.title) : "What should it do? It reports in its Home, with a notification."))
      .child(areaBox(t, Textarea.new(this.text), this.focused === "text", 120))
      .child(hint(t, "⌘↩ sends"))
      .when(Boolean(this.error), (el) => el.child(errorLine(t, this.error)))
      .child(div().flex_1())
      .child(dialogButtons([
        dialogButton(t, "cancel", "Cancel", false, close),
        dialogButton(t, "send", this.busy ? "Sending…" : answer ? "Send" : "Run", true, (cx) => this.send(cx), { disabled: this.busy }),
      ]));
  }
}

// ---- name and picture --------------------------------------------------------------------------------

export class EditDialog {
  init(cx) {
    const { bot } = props();
    this.handle = cx.focus_handle();
    this.icon = bot.icon ?? null; this.emoji = bot.emoji; this.color = bot.color; this.busy = false; this.error = null; this.focused = "name";
    this.name = InputState.new({ value: bot.name });
    this.name.set_selected_range({ start: 0, end: bot.name.length });
    this.name.on("submit", (_e, cx) => this.save(cx));
    watchFocus(this.name, this, "name");
    this.name.focus();
    cx.timer.after(600, () => this.name.focus());
  }
  save(cx) {
    const { bot } = props();
    if (this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const name = this.name.value().trim();
        if (name && name !== bot.name) await cli(["set", "name", name, "--bot", bot.id]);
        if (this.icon && this.icon !== bot.icon) await cli(["set", "icon", this.icon, "--bot", bot.id]);
        if (this.color !== bot.color) await cli(["set", "color", this.color, "--bot", bot.id]);
        changed(); close();
      } catch (e) { this.error = String(e.message ?? e); this.busy = false; cx.notify(); }
    });
  }
  render() {
    const t = theme();
    return dialog(t, "bots-edit", this.handle, "Name and picture", null, close)
      .child(fieldLabel(t, "Name"))
      .child(h_flex().gap(10).items_center().child(avatar({ icon: this.icon, emoji: this.emoji, color: this.color }, 36)).child(inputBox(t, Input.new(this.name), this.focused === "name").flex_1()))
      .child(fieldLabel(t, "Picture"))
      .child(looks(t, this))
      .when(Boolean(this.error), (el) => el.child(errorLine(t, this.error)))
      .child(div().flex_1())
      .child(dialogButtons([
        dialogButton(t, "cancel", "Cancel", false, close),
        dialogButton(t, "save", this.busy ? "Saving…" : "Save", true, (cx) => this.save(cx), { disabled: this.busy }),
      ]));
  }
}

// ---- confirm (mods/confirm, with the work done here) -------------------------------------------------

export class Confirm {
  init(cx) { this.handle = cx.focus_handle(); this.handle.focus(); this.busy = false; this.error = null; }
  yes(cx) {
    const { kind, bot, auto } = props();
    if (this.busy) return;
    this.busy = true; cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (kind === "delete-bot") { await cli(["delete", "--bot", bot.id]); go({ page: "list" }); }
        else await cli(["automation", "remove", auto.id, "--bot", bot.id]);
        changed(); close();
      } catch (e) { this.error = String(e.message ?? e); this.busy = false; cx.notify(); }
    });
  }
  render() {
    const t = theme();
    const { kind, bot, auto } = props();
    const del = kind === "delete-bot";
    return dialog(t, "bots-confirm", this.handle, del ? `Delete ${bot.name}?` : `Remove "${auto.name}"?`,
      (e, cx) => { if (e.key === "enter") { this.yes(cx); cx.stop_propagation(); } }, close)
      .child(div().pt(12).flex_1().min_h(0).text_color(t.muted).child(del
        ? "Its automations stop and its folder moves to ~/.herdr/bots/.trash, so you can still get it back. Open chats and worktrees are left as they are."
        : "It stops running. Its past runs stay in the bot's Home."))
      .when(Boolean(this.error), (el) => el.child(errorLine(t, this.error)))
      .child(h_flex().flex_none().justify_end().gap(8)
        .child(dialogButton(t, "no", "Cancel", false, close))
        .child(dialogButton(t, "yes", this.busy ? "…" : del ? "Delete" : "Remove", true, (cx) => this.yes(cx), { disabled: this.busy })));
  }
}

// ---- menus (mods/new-menu) ---------------------------------------------------------------------------
// Only what has no other home: chats and runs for a bot, run and remove for an automation.
// Pause, Finder and Delete live in the bot's Settings, edit is a click on the automation.

export function menuItems(kind, bot) {
  if (kind === "bot") return [Boolean(chatsOf(bot).length), true, true].filter(Boolean).length;
  return 2;
}

export class Menu {
  init(cx) { this.handle = cx.focus_handle(); this.handle.focus(); }
  render() {
    const t = theme();
    const { kind, bot, auto } = props();
    const later = (f) => (cx) => { close(); cx.spawn(async () => { try { await f(); } catch { /* the panel shows state */ } }); };
    const items = kind === "bot" ? [
      chatsOf(bot).length ? menuItem(t, "m-chat", ICONS.plus, "New chat", later(() => openChat(bot, { fresh: true }))) : null,
      menuItem(t, "m-continue", ICONS.undo, "Continue last chat", later(() => openChat(bot, { last: true }))),
      menuItem(t, "m-run", ICONS.play, "Run in background…", () => { close(); openDialog({ role: "prompt", bot: { id: bot.id, name: bot.name } }); },
        { enabled: !bot.running, hint: bot.running ? "busy" : "" }),
    ] : [
      menuItem(t, "m-now", ICONS.play, "Run now", later(async () => { await cli(["automation", "run", auto.id, "--bot", bot.id]); changed(); }),
        { enabled: !bot.running, hint: bot.running ? "busy" : "" }),
      menuItem(t, "m-remove", ICONS.trash, "Remove…", () => { close(); openDialog({ role: "confirm", kind: "remove-automation", bot: { id: bot.id, name: bot.name }, auto: { id: auto.id, name: auto.name } }); }),
    ];
    return v_flex().id("bots-menu").track_focus(this.handle).size_full().p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => { if (e.key === "escape") { close(); cx.stop_propagation(); } })
      .children(items.filter(Boolean));
  }
}
