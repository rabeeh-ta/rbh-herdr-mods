import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, checking, notify, watchFolder, nextCommand, openOverlay, readTextFile, setShared, setBadge } from "herdr";
import { ICONS, spinner } from "./ui.js";
import { cli, ROOT, go, panelState, togglePanel, showPanel, openDialog } from "./data.js";

// The top bar's Bots button, after Git. It's always on screen, so it also keeps the daemon
// running (schedules, GitHub events, memory upkeep) and turns the bots' events into Herdr
// notifications: a report, a question that needs you, a worker that finished.

const SUMMARY = "bots.summary"; // { needs, running } for anyone who wants it
const TOAST = { "run-done": "success", "run-failed": "error", "needs-you": "warning", worker: "info", upkeep: "info" };

export class Bar {
  init(cx) {
    this.needs = 0; this.running = 0;
    this.seen = Number(localStorage.getItem("seen") ?? 0);
    cx.spawn(async (cx) => { for (;;) { const c = await nextCommand(); this.command(c); cx.notify(); } });
    if (checking()) return;
    this.start(cx);
    cx.timer.every(5 * 60 * 1000, (cx) => this.start(cx));   // the daemon came back after a crash or an update
    cx.timer.every(60 * 1000, (cx) => this.refresh(cx));
  }

  command(c) {
    if (c === "open" || c === "toggle") (c === "open" ? showPanel : togglePanel)();
    else if (c === "new") openDialog({ role: "new" });
  }

  start(cx) {
    cx.spawn(async (cx) => {
      try { await cli(["daemon", "ensure"], 20000); this.error = null; } catch (e) { this.error = String(e.message ?? e); }
      if (!this.watching) this.watch(cx);
      this.refresh(cx);
      cx.notify();
    });
  }

  watch(cx) {
    this.watching = true;
    cx.spawn(async (cx) => {
      for (;;) {
        try { await watchFolder(`${ROOT()}/.state`); } catch { await new Promise((r) => cx.timer.after(15000, r)); }
        this.refresh(cx);
      }
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      const ev = await readTextFile(`${ROOT()}/.state/events.json`).catch(() => null);
      if (ev) {
        try {
          const { seq, events } = JSON.parse(ev);
          // The first read only learns where the list is: nothing from before Herdr started pops up.
          if (!this.seen) this.seen = seq;
          for (const e of events.filter((x) => x.seq > this.seen)) this.toast(e);
          if (seq !== this.seen) { this.seen = seq; localStorage.setItem("seen", String(seq)); }
        } catch { /* half-written; the next change reads it */ }
      }
      try {
        const all = await cli(["ls", "--json"], 30000);
        const needs = all.bots.reduce((n, b) => n + b.items.filter((i) => i.status === "needs-you").length, 0);
        const running = all.bots.filter((b) => b.running).length;
        if (needs !== this.needs || running !== this.running) {
          this.needs = needs; this.running = running;
          setShared(SUMMARY, { needs, running });
          setBadge(needs ? String(needs) : null);
        }
      } catch { /* shown in the panel */ }
      cx.notify();
    });
  }

  toast(e) {
    const level = TOAST[e.kind];
    if (!level) return;
    // While the panel shows, a finished run still toasts, but quietly: the panel already shows it.
    notify({ title: e.title, body: e.body, level, timeout: e.kind === "needs-you" ? 20000 : 8000, action: { name: "bots.open" } });
    go({ bot: e.bot, page: e.run && e.kind !== "needs-you" ? "run" : "bot", run: e.run ?? null, fromToast: true });
  }

  render() {
    const t = theme();
    const { open } = panelState();
    return h_flex().id("bots-bar").size_full().pr(10).items_center().bg(t.chrome).border_b(1).border_color(t.border)
      .child(h_flex().id("panel-bots").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
        .text_size(12).bg(open ? t.selected : t.chrome).text_color(open ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => togglePanel())
        .child(svg(ICONS.bot).size(14)).child("Bots")
        .when(this.running > 0 && !this.needs, (el) => el.child(spinner(t, 11)))
        // The Agents list's "!" mark, with the count.
        .when(this.needs > 0, (el) => el.child(div().h(16).min_w(16).px(4).rounded(4).bg(`${t.blocked}26`).text_color(t.blocked)
          .text_size(10.5).font_bold().flex().items_center().justify_center().child(String(this.needs))))
        .when(Boolean(this.error), (el) => el.tooltip(`Bots: ${this.error}`).child(div().size(6).rounded(3).bg(t.ansi1))));
  }
}
