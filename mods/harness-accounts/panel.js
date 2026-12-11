import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme, run, checking, notify, openOverlay, shared, setShared } from "herdr";
import { menuHeight } from "./menu.js";
import {
  TOOLS, NAME, REV, SUMMARY, USE, ICONS, cli, cliPath, tone, tightest, shownPct, untilReset, planLabel, accountTitle,
  icon, bar, heading, card, settingRow, toggle, segmented, stepper, button, primary, iconButton, tag,
} from "./ui.js";

// The Accounts panel: per agent, a card of accounts (the one in use checked and opened up
// with its 5-hour and weekly bars), then automatic switching, laid out as Herdr's Settings.

const USAGE_EVERY = 5 * 60 * 1000;
const TICK_EVERY = 30 * 1000;
const LOGIN_WATCH = 15 * 60 * 1000;
const DAY = 24 * 60 * 60;
const EXPIRY_TAG = 7 * DAY;     // the row's tag shows from a week before a sign-in runs out
const EXPIRY_NOTICE = 3 * DAY;  // the banner, from three days before

// Seconds until this account's sign-in runs out (negative: it has), or null when unknown.
const signinLeft = (r) => (r.signinExpires ? r.signinExpires - Date.now() / 1000 : null);

export class Panel {
  init(cx) {
    this.data = null;        // `harness-accounts list`
    this.panes = [];         // running Claude/Codex panes from `tick`
    this.busy = null;        // what's running
    this.error = null;
    this.doctor = null;
    this.prompt = null;      // { tool, from, to }: sessions still on the previous account
    this.dismissed = new Set();
    this.loginUntil = 0;
    this.rev = shared(REV) ?? 0;
    this.useSeen = shared(USE)?.n; // a request from before this panel loaded isn't replayed
    this.load(cx);
    if (checking()) return;
    this.refresh(cx);
    this.tick(cx);
    cx.timer.every(4000, (cx) => { if (Date.now() < this.loginUntil) this.load(cx); });
    cx.timer.every(60000, (cx) => this.load(cx));
    cx.timer.every(USAGE_EVERY, (cx) => this.refresh(cx));
    cx.timer.every(TICK_EVERY, (cx) => this.tick(cx));
    cx.timer.every(30000, (cx) => cx.notify()); // reset countdowns
    cx.spawn(async (cx) => { try { this.doctor = await cli(["doctor"]); } catch { /* unknown */ } cx.notify(); });
  }

  // ---- data ----------------------------------------------------------------------

  load(cx) {
    if (this.loading) return;
    this.loading = true;
    cx.spawn(async (cx) => {
      try {
        const before = this.data;
        this.data = await cli(["list"]);
        this.error = null;
        for (const [tool] of TOOLS) for (const r of this.data.accounts[tool]) {
          if (before && r.identity && !r.default && !before.accounts[tool].find((b) => b.id === r.id)?.identity) {
            notify({ title: `Signed in as ${r.identity.email}`, level: "success" });
            this.refreshOne(cx, tool, r.id);
          }
        }
        if (!TOOLS.some(([tool]) => this.data.accounts[tool].some((r) => !r.identity && !r.default))) this.loginUntil = 0;
        this.publishSummary();
      } catch (e) { this.error = String(e.message ?? e); }
      this.loading = false;
      cx.notify();
    });
  }

  refresh(cx) {
    if (this.refreshing) return;
    this.refreshing = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try { await cli(["refresh"], 60000); } catch (e) { this.error = String(e.message ?? e); }
      this.refreshing = false;
      this.load(cx);
    });
  }

  refreshOne(cx, tool, id) {
    cx.spawn(async (cx) => { try { await cli(["usage", tool, id]); } catch { /* stays stale */ } this.load(cx); });
  }

  tick(cx) {
    if (this.ticking) return;
    this.ticking = true;
    cx.spawn(async (cx) => {
      try {
        const r = await cli(["tick"], 180000);
        if (r.panes) this.panes = r.panes;
        for (const e of r.events ?? []) notify({ title: e.title, body: e.body, level: e.level, timeout: 10000 });
        // An automatic switch follows "Sessions on a switch" as a manual one does. A pane that hit
        // its limit is left out: the tick resumed it already, or its own notice offers that.
        for (const [tool, to] of Object.entries(r.switched ?? {})) {
          const from = r.previous?.[tool];
          if (!from || !this.panes.some((p) => p.tool === tool && p.account === from && !p.limit)) continue;
          const mode = this.data?.settings.onSwitch;
          if (mode === "restart") await this.moveIdle(cx, tool, from, to, true);
          else if (mode === "ask") this.prompt = { tool, from, to, auto: true };
        }
        if (r.events?.length || Object.keys(r.switched ?? {}).length) this.load(cx);
      } catch { /* the next tick tries again */ }
      this.ticking = false;
      cx.notify();
    });
  }

  publishSummary() {
    const summary = { left: Boolean(this.data.settings.showLeft) };
    for (const [tool] of TOOLS) {
      const w = tightest(this.data.accounts[tool].find((a) => a.selected)?.usage);
      summary[tool] = w ? Math.round(w.pct) : null;
    }
    if (JSON.stringify(summary) !== JSON.stringify(shared(SUMMARY))) setShared(SUMMARY, summary);
  }

  // ---- actions -------------------------------------------------------------------

  act(cx, label, work) {
    if (this.busy) return;
    this.busy = label; this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try { await work(cx); } catch (e) { this.error = String(e.message ?? e); }
      this.busy = null;
      this.load(cx);
      cx.notify();
    });
  }

  account(tool, id) { return this.data?.accounts[tool].find((a) => a.id === id); }
  label(tool, id) { const r = this.account(tool, id); return r ? accountTitle(r) : id; }

  use(cx, tool, r) {
    if (r.selected || !(r.identity || r.default) || this.busy) return;
    const from = this.data.accounts[tool].find((a) => a.selected)?.id;
    this.prompt = null; // a new pick replaces any earlier banner
    this.act(cx, `use:${tool}:${r.id}`, async (cx) => {
      await cli(["use", tool, r.id]);
      // Mark the pick now: until the next `list`, the old account still reads as selected.
      for (const a of this.data.accounts[tool]) a.selected = a.id === r.id;
      notify({ title: `${NAME[tool]}: ${accountTitle(r)}`, level: "info", timeout: 4000 });
      if (!this.panes.some((p) => p.tool === tool && p.account === from)) return;
      const mode = this.data.settings.onSwitch;
      if (mode === "restart") await this.moveIdle(cx, tool, from, r.id);
      else if (mode === "ask") this.prompt = { tool, from, to: r.id };
    });
  }

  // Sessions on `from` that this switch moves; `auto` leaves out panes that hit their limit.
  onAccount(tool, from, auto) {
    return this.panes.filter((p) => p.tool === tool && p.account === from && !(auto && p.limit));
  }

  async moveIdle(cx, tool, from, to, auto = false) {
    let moved = 0;
    for (const p of this.onAccount(tool, from, auto).filter((p) => p.status !== "working")) {
      try { await cli(["move", p.address, to], 60000); moved++; } catch (e) { this.error = `${p.where}: ${e.message ?? e}`; }
    }
    if (moved) notify({ title: `Restarted ${moved} ${NAME[tool]} session${moved > 1 ? "s" : ""}`, level: "success", timeout: 4000 });
    this.prompt = null;
    this.tick(cx);
  }

  move(cx, pane, to) {
    this.act(cx, `move:${pane.address}`, async (cx) => {
      await cli(["move", pane.address, to], 60000);
      notify({ title: `Moved to ${this.label(pane.tool, to)}`, level: "success", timeout: 4000 });
      this.tick(cx);
    });
  }

  handoff(cx, pane) {
    this.act(cx, `handoff:${pane.address}`, async () => {
      const r = await cli(["handoff", pane.address], 60000);
      notify({ title: `Handed off to ${NAME[r.to]}`, level: "success", timeout: 4000 });
      this.dismissed.add(this.limitKey(pane));
    });
  }

  signIn(tool, id) {
    this.loginUntil = Date.now() + LOGIN_WATCH;
    run("tab.new", { name: `${NAME[tool]} sign-in`, argv: [cliPath(), "login", tool, id] });
  }

  // An account that never signed in: nothing to lose, so no confirmation.
  discard(cx, tool, id) {
    this.act(cx, `discard:${tool}:${id}`, async () => { await cli(["remove", tool, id], 60000); });
  }

  add(cx, tool) {
    this.act(cx, `add:${tool}`, async () => { const made = await cli(["new", tool]); this.signIn(tool, made.id); });
  }

  set(cx, key, value) {
    this.act(cx, `set:${key}`, async () => { await cli(["set", key, JSON.stringify(value)]); });
  }

  menu(tool, r) {
    const rows = this.data.accounts[tool];
    const p = { role: "menu", tool, account: r, auto: this.data.settings.autoSwitch, first: rows[0]?.id === r.id, last: rows.at(-1)?.id === r.id,
      running: this.onAccount(tool, r.id).length };
    openOverlay({ mod: "harness-accounts", kind: "popup", at: "pointer", width: 232, height: menuHeight(p), props: p });
  }

  limitKey(p) { return `${p.address}:${p.session}:${p.limit?.key}`; }

  // ---- drawing -------------------------------------------------------------------

  header(t) {
    const left = Boolean(this.data?.settings.showLeft);
    return h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
      .child(div().flex_1().font_semibold().child("Accounts"))
      .when(Boolean(this.data), (el) => el.child(segmented(t, "units", [[false, "Used"], [true, "Left"]], left, (v, cx) => this.set(cx, "showLeft", v), true)))
      .child(iconButton(t, "refresh", ICONS.refresh, (cx) => this.refresh(cx), this.refreshing));
  }

  // One line of news with its actions, on Settings' card.
  notice(t, id, title, detail, actions, color) {
    return card(t, [v_flex().px(14).py(10).gap(8)
      .child(h_flex().gap(8).items_start()
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13).text_color(color ?? t.foreground).child(title))
          .when(Boolean(detail), (el) => el.child(div().text_size(12).text_color(t.muted).child(detail))))
        .child(iconButton(t, `${id}-dismiss`, ICONS.x, actions.dismiss)))
      .when(actions.buttons.length > 0, (el) => el.child(h_flex().gap(6).flex_wrap().children(actions.buttons)))]);
  }

  alerts(t) {
    const out = [];
    const d = this.doctor;
    if (d && (!d.claude || !d.codex) && !this.dismissed.has("doctor")) {
      out.push(this.notice(t, "doctor", "The claude/codex wrapper isn't first on PATH", `zsh finds ${d.claude_path || "no claude"}`,
        { buttons: [], dismiss: () => this.dismissed.add("doctor") }, t.ansi3));
    }
    for (const [tool] of TOOLS) for (const r of this.data?.accounts[tool] ?? []) {
      const left = signinLeft(r), key = `expiry:${tool}:${r.id}:${r.signinExpires}`;
      if (left === null || left > EXPIRY_NOTICE || this.dismissed.has(key)) continue;
      const gone = left <= 0;
      out.push(this.notice(t, `expiry-${tool}-${r.id}`,
        gone ? `${accountTitle(r)} is signed out` : `${accountTitle(r)} needs signing in again in ${untilReset(r.signinExpires)}`,
        gone ? `Its sign-in ran out. ${NAME[tool]} can't start on it until you sign in again.`
          : `${NAME[tool]} renews its login on its own for about a month, then it has to sign in again.`,
        { dismiss: () => this.dismissed.add(key), buttons: [
          primary(t, `resign-${tool}-${r.id}`, "Sign in again", () => this.signIn(tool, r.id)),
        ] }, gone ? t.ansi1 : t.ansi3));
    }
    if (this.error) out.push(this.notice(t, "error", this.error, null, { buttons: [], dismiss: () => { this.error = null; } }, t.ansi1));
    for (const p of this.panes) {
      if (!p.limit || p.status === "working" || this.dismissed.has(this.limitKey(p))) continue;
      const accounts = this.data?.accounts[p.tool] ?? [];
      const current = accounts.find((a) => a.selected);
      const target = current && current.id !== p.account ? current
        : accounts.find((a) => a.id !== p.account && (a.identity || a.default) && !a.paused && !a.cooldown);
      const other = p.tool === "claude" ? "codex" : "claude";
      const canTake = (this.data?.accounts[other] ?? []).some((a) => (a.identity || a.default)
        && a.usage?.status !== "signed-out" && !(signinLeft(a) !== null && signinLeft(a) <= 0) && (tightest(a.usage)?.pct ?? 0) < 100);
      out.push(this.notice(t, `limit-${p.address}`, `${NAME[p.tool]} hit its limit`,
        [p.where, p.limit.resets && `resets in ${untilReset(p.limit.resets)}`].filter(Boolean).join(" · "),
        { dismiss: () => this.dismissed.add(this.limitKey(p)), buttons: [
          target && primary(t, `move-${p.address}`, this.busy === `move:${p.address}` ? "Restarting…" : `Continue on ${accountTitle(target)}`,
            (cx) => this.move(cx, p, target.id), Boolean(this.busy)),
          canTake && button(t, `handoff-${p.address}`, this.busy === `handoff:${p.address}` ? "Handing off…" : `Hand off to ${NAME[other]}`,
            (cx) => this.handoff(cx, p), Boolean(this.busy)),
        ].filter(Boolean) }, t.ansi3));
    }
    if (this.prompt) {
      const { tool, from, to, auto } = this.prompt;
      const still = this.onAccount(tool, from, auto);
      const idle = still.filter((p) => p.status !== "working").length;
      // Gone once nothing is left on `from`, or `from` is the pick again.
      const current = this.data?.accounts[tool].find((a) => a.selected)?.id;
      if (!still.length || current === from) this.prompt = null;
      else out.push(this.notice(t, "switched", `${still.length} ${NAME[tool]} session${still.length > 1 ? "s" : ""} still on ${this.label(tool, from)}`,
        idle < still.length ? "Busy sessions keep running." : null,
        { dismiss: () => { this.prompt = null; }, buttons: [
          primary(t, "restart-idle", this.busy === "restart" ? "Restarting…" : `Restart ${idle > 1 ? `${idle} ` : ""}on ${this.label(tool, to)}`,
            (cx) => this.act(cx, "restart", (cx) => this.moveIdle(cx, tool, from, to, auto)), !idle || Boolean(this.busy)),
          button(t, "keep", "Keep", () => { this.prompt = null; }),
        ] }));
    }
    return out;
  }

  // A window's line: name, bar, percent, time to reset.
  windowLine(t, name, w, left) {
    return h_flex().gap(8).items_center().text_size(12)
      .child(div().w(36).flex_none().text_color(t.muted).child(name))
      .child(div().flex_1().min_w(0).child(bar(shownPct(w.pct, left), tone(w.pct, t), t)))
      .child(div().w(34).flex_none().text_right().text_color(t.foreground).child(`${shownPct(w.pct, left)}%`))
      .child(div().w(54).flex_none().text_right().truncate().text_size(11.5).text_color(t.dim).child(untilReset(w.resets)));
  }

  accountRow(t, tool, r) {
    const key = `${tool}:${r.id}`, u = r.usage, left = Boolean(this.data.settings.showLeft);
    const pending = !r.default && !r.identity;
    const ends = signinLeft(r);
    const signedOut = Boolean(r.identity) && (u?.status === "signed-out" || (ends !== null && ends <= 0));
    const expiring = !signedOut && ends !== null && ends <= EXPIRY_TAG;
    const running = this.panes.filter((p) => p.tool === tool && p.account === r.id).length;
    const sub = [planLabel(u?.plan), r.name && r.identity?.email, running && `${running} running`].filter(Boolean).join(" · ");
    const w = tightest(u);
    const windows = [["5h", u?.session], ["Week", u?.week]].filter(([, x]) => x);
    const pickable = !r.selected && (r.identity || r.default) && !this.busy;
    let right = null;
    if (pending) right = h_flex().gap(4).items_center()
      .child(button(t, `signin-${key}`, "Sign in", () => this.signIn(tool, r.id)))
      .child(iconButton(t, `discard-${key}`, ICONS.x, (cx) => this.discard(cx, tool, r.id), Boolean(this.busy)));
    else if (!r.selected || !windows.length) {
      right = w
        ? v_flex().w(52).flex_none().items_end().gap(4).child(div().text_size(12.5).child(`${shownPct(w.pct, left)}%`)).child(bar(shownPct(w.pct, left), tone(w.pct, t), t, 44))
        : div().max_w(96).truncate().text_size(11.5).text_color(t.dim).child(u ? (u.status === "waiting" ? "Not checked" : u.error ?? "—") : "—");
    }
    return v_flex().id(`row-${key}`).px(12).py(10).gap(8)
      .when(Boolean(pickable), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.use(cx, tool, r))
      .on_mouse_down("right", () => this.menu(tool, r))
      .child(h_flex().gap(10).items_center()
        .child(div().w(14).flex_none().child(r.selected ? icon(ICONS.check, 14, t.accent) : div()))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center().min_w(0)
            .child(div().min_w(0).truncate().text_size(13).text_color(pending ? t.muted : t.foreground).when(r.selected, (el) => el.font_medium())
              .child(this.busy === `use:${key}` ? "Switching…" : accountTitle(r)))
            .when(r.default, (el) => el.child(tag(t, "Default")))
            .when(r.paused && this.data.settings.autoSwitch, (el) => el.child(tag(t, "Paused")))
            .when(Boolean(r.cooldown), (el) => el.child(tag(t, `Out · ${untilReset(r.cooldown)}`, t.ansi3)))
            .when(signedOut, (el) => el.child(tag(t, "Signed out", t.ansi1)))
            .when(expiring, (el) => el.child(tag(t, `Sign-in ends · ${untilReset(r.signinExpires)}`, t.ansi3))))
          .when(Boolean(sub), (el) => el.child(div().truncate().text_size(12).text_color(t.muted).child(sub))))
        .when(Boolean(right), (el) => el.child(right))
        .when(!pending, (el) => el.child(iconButton(t, `more-${key}`, ICONS.more, () => this.menu(tool, r)))))
      .when(r.selected && windows.length > 0, (el) => el.child(v_flex().pl(24).pr(28).gap(5)
        .children(windows.map(([name, x]) => this.windowLine(t, name, x, left)))));
  }

  agent(t, tool) {
    return v_flex().w_full()
      .child(heading(t, [icon(ICONS[tool], 14), div().flex_1().child(NAME[tool]),
        iconButton(t, `add-${tool}`, ICONS.plus, (cx) => this.add(cx, tool), Boolean(this.busy))]))
      .child(card(t, this.data.accounts[tool].map((r) => this.accountRow(t, tool, r))))
      // agy has one login per Mac: say what Use does, since it isn't what it does for the others.
      .when(tool === "antigravity", (el) => el.child(div().pt(7).px(2).text_size(12).line_height("17px").text_color(t.dim)
        .child(this.data.accounts[tool].length
          ? "agy keeps one login on this Mac: using an account switches it for new agy sessions. Running ones keep theirs. Not part of automatic switching."
          : "Sign in to agy in a terminal and it shows here. + adds another Google account.")));
  }

  automation(t) {
    const s = this.data.settings, on = s.autoSwitch;
    return v_flex().w_full()
      .child(heading(t, ["Automatic switching"]))
      .child(card(t, [
        settingRow(t, "Switch automatically", toggle(t, "auto", on, (cx) => this.set(cx, "autoSwitch", !on))),
        on && settingRow(t, "Switch at", stepper(t, "threshold", `${s.threshold}%`,
          (cx) => this.set(cx, "threshold", Math.max(50, s.threshold - 5)), (cx) => this.set(cx, "threshold", Math.min(100, s.threshold + 5)))),
        on && settingRow(t, "Resume limited sessions", toggle(t, "retry", s.retryLimited, (cx) => this.set(cx, "retryLimited", !s.retryLimited))),
        on && settingRow(t, "Hand off to the other agent", toggle(t, "handoff", s.handoff, (cx) => this.set(cx, "handoff", !s.handoff))),
        settingRow(t, "Sessions on a switch", segmented(t, "on-switch", [["ask", "Ask"], ["restart", "Restart"], ["keep", "Keep"]], s.onSwitch,
          (v, cx) => this.set(cx, "onSwitch", v), true), "Yours and automatic ones"),
      ]));
  }

  render(cx) {
    const t = theme();
    if ((shared(REV) ?? 0) !== this.rev) { this.rev = shared(REV) ?? 0; this.load(cx); }
    const req = shared(USE);
    if (req && req.n !== this.useSeen) {
      this.useSeen = req.n;
      const r = this.account(req.tool, req.id);
      if (r) this.use(cx, req.tool, r);
    }
    return v_flex().id("harness-accounts").size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
      .rounded(10).bg(t.background).border_1().border_color(t.border)
      .child(this.header(t))
      .child(v_flex().id("accounts-list").flex_1().min_h(0).overflow_y_scrollbar().p(12).gap(20)
        .children(this.alerts(t))
        .when(!this.data && !this.error, (el) => el.child(div().p(2).text_color(t.dim).child("Loading…")))
        .when(Boolean(this.data), (el) => el
          .children(TOOLS.map(([tool]) => this.agent(t, tool)))
          .child(this.automation(t))));
  }
}
