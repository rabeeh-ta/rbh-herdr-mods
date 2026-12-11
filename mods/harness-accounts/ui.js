import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, setShared, shared } from "herdr";

// Shared by the panel, the account menu and the dialogs. The controls are Herdr's own,
// as its Settings (frame/settings), menu and confirm dialog draw them; icons are Herdr's
// shipped Lucide set (mods/workspace-chrome, frame/settings) plus two of ours.

export const TOOLS = [["claude", "Claude"], ["codex", "Codex"], ["antigravity", "Antigravity"]];
export const NAME = Object.fromEntries(TOOLS);
export const REV = "harness-accounts.rev";        // bumped after any change; the panel reloads
export const SUMMARY = "harness-accounts.summary"; // the top bar's usage chip
export const USE = "harness-accounts.use";         // the menu's Use, done by the panel: { tool, id, n }

const CHROME = (n) => `mods/workspace-chrome/${n}.svg`;
export const ICONS = {
  claude: "icons/claude.svg", codex: "icons/codex.svg", antigravity: "icons/antigravity.svg",
  plus: CHROME("plus"), check: CHROME("check"), x: CHROME("x"), rename: CHROME("square-pen"),
  terminal: CHROME("terminal"), use: CHROME("circle-check"), pause: CHROME("pin-off"), resume: CHROME("pin"),
  down: CHROME("chevron-down"), up: "mods/harness-accounts/icons/chevron-up.svg",
  more: "mods/harness-accounts/icons/ellipsis.svg", refresh: "frame/settings/refresh.svg",
};

export const cliPath = () => `${home()}/.config/harness-accounts/bin/harness-accounts`;

export async function cli(args, timeout = 30000) {
  const r = await exec(cliPath(), args, { timeout });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || `exit ${r.code}`).trim().replace(/^harness-accounts: /, ""));
  return r.stdout.trim() ? JSON.parse(r.stdout) : null;
}

export const changed = () => setShared(REV, (shared(REV) ?? 0) + 1);

// ---- usage --------------------------------------------------------------------------

// Orca's tones: below 80% used healthy, below 90% warning, then urgent. Colour follows
// what's used even when the percent shown is what's left.
export const tone = (used, t) => (used == null ? t.dim : used >= 90 ? t.ansi1 : used >= 80 ? t.ansi3 : t.ansi2);

export function tightest(u) {
  if (!u || u.status !== "ok") return null;
  const ws = [u.session, u.week].filter(Boolean);
  return ws.length ? ws.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
}

export const shownPct = (used, left) => (left ? 100 - Math.round(used) : Math.round(used));

// "47m", "3h 54m", "6d 7h": floored, never a clock time.
export function duration(seconds) {
  const m = Math.max(0, Math.floor(seconds / 60));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 1) return h % 24 ? `${d}d ${h % 24}h` : `${d}d`;
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

export const untilReset = (epoch) => (!epoch ? "" : epoch - Date.now() / 1000 <= 60 ? "now" : duration(epoch - Date.now() / 1000));

export function planLabel(plan) {
  if (!plan || plan === "unknown") return "";
  if (plan === "max_5x" || plan === "max") return "Max";
  if (plan === "max_20x") return "Ultra";
  return plan.split(/[_\s-]+/).map((w) => (w.toLowerCase() === "chatgpt" ? "ChatGPT" : w[0].toUpperCase() + w.slice(1))).join(" ");
}

export const accountTitle = (r) => r.name || r.identity?.email || (r.default ? "Default login" : "Signing in…");

// ---- Herdr's controls ---------------------------------------------------------------

export const icon = (path, size, color) =>
  (path.startsWith("icons/") ? image(path) : svg(path).text_color(color)).size(size).flex_none();

export function bar(pct, color, t, w = "100%") {
  return div().w(w).h(4).flex_none().rounded(2).bg(t.hover).overflow_hidden()
    .child(div().h_full().w(`${Math.max(0, Math.min(100, pct))}%`).rounded(2).bg(color));
}

// Settings' heading: a group's title over its card.
export const heading = (t, children) =>
  h_flex().items_center().gap(6).px(2).pb(8).text_size(13).font_semibold().text_color(t.foreground).children(children);

// Settings' card: rows split by hairlines on the surface colour.
export const card = (t, rows) =>
  v_flex().w_full().rounded(11).border_1().border_color(t.border).bg(t.surface).overflow_hidden()
    .children(rows.filter(Boolean).map((r, i) => (i ? r.border_t(1).border_color(t.border) : r)));

// Settings' row: what it is on the left, the control on the right.
export const settingRow = (t, title, control, about) =>
  h_flex().w_full().min_h(44).px(14).py(10).gap(12).items_center()
    .child(v_flex().flex_1().min_w(0).gap(2)
      .child(div().text_size(13).text_color(t.foreground).child(title))
      .when(Boolean(about), (el) => el.child(div().text_size(12).text_color(t.muted).child(about))))
    .child(div().flex_none().child(control));

// Settings' switch.
export const toggle = (t, id, on, onClick) =>
  div().id(id).w(36).h(20).rounded(10).p(2).flex().flex_none().cursor_pointer().bg(on ? t.accent : t.hover)
    .when(on, (el) => el.justify_end()).on_click((_e, cx) => onClick(cx))
    .child(div().w(16).h(16).rounded(8).bg(on ? t.accent_foreground : t.muted));

// Settings' segmented choice.
export const segmented = (t, id, options, current, select, small = false) =>
  h_flex().p(2).gap(2).rounded(8).border_1().border_color(t.border).bg(t.background).children(options.map(([value, label]) =>
    div().id(`${id}-${value}`).px(small ? 8 : 12).py(small ? 2 : 4).rounded(6).text_size(small ? 12 : 13).cursor_pointer()
      .when(current === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
      .when(current !== value, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .on_click((_e, cx) => select(value, cx)).child(label)));

// Settings' − value + stepper.
export function stepper(t, id, value, onMinus, onPlus) {
  const b = (k, label, f) => div().id(`${id}-${k}`).w(28).h(28).flex().items_center().justify_center().cursor_pointer()
    .text_size(15).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => f(cx)).child(label);
  return h_flex().items_center().rounded(7).border_1().border_color(t.border).bg(t.raised).overflow_hidden()
    .child(b("minus", "−", onMinus))
    .child(div().w(46).text_size(13).text_color(t.foreground).flex().justify_center().child(value))
    .child(b("plus", "+", onPlus));
}

// Settings' buttons: plain and primary.
export const button = (t, id, label, onClick, disabled = false) =>
  div().id(id).px(10).py(4).rounded(7).border_1().border_color(t.border).bg(t.raised).text_size(12.5)
    .text_color(disabled ? t.dim : t.foreground).when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx); }).child(label);

export const primary = (t, id, label, onClick, disabled = false) =>
  div().id(id).px(10).py(4).rounded(7).bg(t.accent).text_color(t.accent_foreground).text_size(12.5).font_semibold()
    .when(disabled, (el) => el.opacity(0.5)).when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.9)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx); }).child(label);

// The tab bar's icon button.
export const iconButton = (t, id, path, onClick, disabled = false) =>
  div().id(id).size(24).flex().flex_none().items_center().justify_center().rounded(6)
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx, e); })
    .child(icon(path, 14, disabled ? t.dim : t.muted));

// A small label beside a name.
export const tag = (t, text, color) =>
  div().px(5).rounded(4).border_1().border_color(color ?? t.border).text_size(10.5).text_color(color ?? t.muted).flex_none().child(text);

// The menu mod's item.
export const menuItem = (t, id, path, label, onClick, { active = false, enabled = true } = {}) =>
  h_flex().id(id).h(31).px(8).gap(9).rounded(7).items_center().flex_none()
    .text_color(enabled ? t.foreground : t.dim).when(active && enabled, (el) => el.bg(t.selected))
    .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
    .on_click((_e, cx) => { if (enabled) onClick(cx); })
    .child(icon(path, 14, t.muted)).child(div().flex_1().child(label));

export const separator = (t) => div().mx(7).my(4).h(1).bg(t.border);

// The confirm dialog's buttons.
export const dialogButton = (t, id, label, solid, onClick, disabled = false) =>
  h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(solid ? t.solid : t.input)
    .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground)
    .when(disabled, (el) => el.opacity(0.6)).when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)))
    .on_click((_e, cx) => { if (!disabled) onClick(cx); }).child(label);
