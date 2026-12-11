import { div, svg, image } from "gpui-kit";
import { h_flex, v_flex, Popup } from "gpui-base";

// Herdr's own pieces, with Herdr's own numbers, so the Bots panel and dialogs read as part of the
// app. Each says where it comes from: the Agents list (mods/agents), the Changes panel
// (mods/changes), the picker and prompt dialogs (mods/picker, mods/prompt), the new-tab menu
// (mods/new-menu), the confirm dialog (mods/confirm) and Settings (frame/settings).
// Icons: Herdr's shipped Lucide set (mods/workspace-chrome) plus a few of ours (mods/bots/icons, Lucide, ISC).

const CHROME = (n) => `mods/workspace-chrome/${n}.svg`;
const OURS = (n) => `mods/bots/icons/${n}.svg`;
export const ICONS = {
  bot: OURS("bot"), play: OURS("play"), stop: OURS("square"), github: OURS("github"), message: OURS("message"),
  book: OURS("book"), more: OURS("ellipsis"), back: CHROME("chevron-left"), right: CHROME("chevron-right"),
  down: CHROME("chevron-down"), plus: CHROME("plus"), check: CHROME("check"), x: CHROME("x"), clock: CHROME("clock"),
  folder: CHROME("folder"), branch: CHROME("git-branch"), terminal: CHROME("terminal"), pen: CHROME("square-pen"),
  file: CHROME("file-text"), spinner: CHROME("spinner"), pin: CHROME("pin"), search: CHROME("search"), undo: OURS("undo"),
  claude: "icons/claude.svg", codex: "icons/codex.svg", antigravity: "icons/antigravity.svg", trash: OURS("trash"),
};
export const AGENT_NAME = { claude: "Claude Code", codex: "Codex", antigravity: "Antigravity" };

const stop = (_e, cx) => cx.stop_propagation();

export const icon = (path, size, color) =>
  (path.startsWith("icons/") ? image(path) : svg(path).text_color(color)).size(size).flex_none();

export const spinner = (t, size = 12, color) => svg(ICONS.spinner).size(size).flex_none().text_color(color ?? t.working).spin(900);

// The icons a bot's picture can be: Lucide, in mods/bots/icons.
export const BOT_ICONS = ["bot", "trending-up", "chart-line", "message-circle", "shopping-bag", "newspaper", "mail", "globe", "code",
  "git-pull-request", "bug", "rocket", "calendar", "bell", "users", "database", "shield", "search", "file-text", "zap", "briefcase",
  "megaphone", "book-open", "wrench"];

// A bot's picture: its icon in its colour, on that colour's tint as the Agents list tints "Needs you".
// A bot from before icons has only an emoji, shown instead.
export const avatar = (bot, size = 30) => {
  const color = bot.color ?? "#64748b";
  const tile = div().size(size).flex_none().rounded(Math.max(5, Math.round(size * 0.26))).bg(`${color}26`).flex().items_center().justify_center();
  return /^[a-z0-9-]+$/.test(bot.icon ?? "") ? tile.child(svg(OURS(bot.icon)).size(Math.round(size * 0.58)).flex_none().text_color(color))
    : tile.text_size(Math.round(size * 0.58)).child(bot.emoji ?? "🤖");
};

// ---- the Agents list --------------------------------------------------------------------------

// The status mark: a spinner while working, the "Needs you" pill, an idle ring, a done dot.
export function mark(t, status, color) {
  if (status === "working") return svg(ICONS.spinner).size(12).mx(1).flex_none().text_color(t.working).spin(900);
  if (status === "blocked") return pill(t, "Needs you", t.blocked);
  if (status === "idle") return div().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(t.idle ?? t.dim);
  return div().size(7).mx(3).flex_none().rounded(4).bg(color ?? (status === "done" ? t.done : t.dim));
}

// A word on its colour's tint: the Agents list's "Needs you".
export const pill = (t, text, color) =>
  div().flex_none().px(6).h(18).rounded(5).bg(`${color}26`).text_size(10.5).font_semibold().text_color(color).flex().items_center().child(text);

// A group's title over its rows, as "Working 1" and "Idle 3" in the Agents list.
export const groupHead = (t, text, count, right) =>
  h_flex().px(8).pt(8).h(30).flex_none().gap(6).items_center().text_size(11).font_medium().text_color(t.dim)
    .child(text).when(count !== undefined && count !== null, (el) => el.child(String(count)))
    .when(Boolean(right), (el) => el.child(div().flex_1()).child(right));

// A clickable row: the Agents list's (30 tall, rounded 8, hover then selected).
export const row = (t, id, onClick, { selected = false, tall = false } = {}) =>
  h_flex().id(id).px(8).when(tall, (el) => el.py(6)).when(!tall, (el) => el.h(30)).flex_none().rounded(8).items_center().gap(9)
    .when(selected, (el) => el.bg(t.selected))
    .when(Boolean(onClick), (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((e, cx) => onClick(cx, e)));

// The menus' hairline.
export const separator = (t) => div().h(1).mx(4).my(5).flex_none().bg(t.border);

// Small text under or beside a row.
export const dim = (t, text, size = 11) => div().text_size(size).text_color(t.dim).child(text);

// ---- the Changes panel --------------------------------------------------------------------------

// The panel: rounded, on the background, with its 42 high header.
export const panelFrame = (t, id) => v_flex().id(id).size_full().min_h(0).overflow_hidden().text_color(t.foreground).text_size(13)
  .rounded(10).bg(t.background).border_1().border_color(t.border);
export const panelHeader = (t) => h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border);

// "12 files".
export const countPill = (t, text) =>
  div().flex_none().px(5).py(1).rounded(4).border_1().border_color(t.border).text_size(10).text_color(t.muted).child(text);

// The Commit button and its input (32 high, rounded 8).
export const solidButton = (t, id, label, onClick, { disabled = false } = {}) =>
  div().id(id).h(32).px(14).flex().flex_none().items_center().rounded(8).text_size(12)
    .bg(disabled ? t.raised : t.solid).text_color(disabled ? t.dim : t.solid_foreground)
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)))
    .on_mouse_down("left", stop).on_click((e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx, e); }).child(label);

// The tab bar's panel button: an icon, a word, a chip.
export const chip = (t, id, path, label, onClick, { on = false, disabled = false, tip } = {}) =>
  h_flex().id(id).when(Boolean(tip), (el) => el.tooltip(tip)).h(26).px(8).gap(5).flex_none().items_center().rounded(6).text_size(12)
    .bg(on ? t.selected : t.background).text_color(disabled ? t.dim : on ? t.foreground : t.muted)
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
    .on_mouse_down("left", stop).on_click((e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx, e); })
    .when(Boolean(path), (el) => el.child(svg(path).size(14))).child(label);

// The Agents header's icon button (sort), and the tab bar's.
export const iconButton = (t, id, path, onClick, { disabled = false, size = 24, color, tip } = {}) =>
  div().id(id).size(size).flex().flex_none().items_center().justify_center().rounded(6)
    .text_color(disabled ? t.dim : color ?? t.muted)
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(t.foreground)))
    .when(Boolean(tip), (el) => el.tooltip(tip))
    .on_mouse_down("left", stop).on_click((e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx, e); })
    .child(svg(path).size(14));

// ---- Settings -----------------------------------------------------------------------------------

export const heading = (t, text, count, right) =>
  h_flex().items_center().gap(6).px(2).pb(8).text_size(13).font_semibold().text_color(t.foreground)
    .child(text).when(count !== undefined && count !== null, (el) => el.child(div().text_color(t.muted).font_medium().child(String(count))))
    .when(Boolean(right), (el) => el.child(div().flex_1()).child(right));

export const caption = (t, text) => div().px(2).pt(8).text_size(12).line_height("17px").text_color(t.muted).child(text);

export const card = (t, rows) =>
  v_flex().w_full().rounded(11).border_1().border_color(t.border).bg(t.surface).overflow_hidden()
    .children(rows.filter(Boolean).map((r, i) => (i ? r.border_t(1).border_color(t.border) : r)));

export const group = (t, title, rows, captionText, right) =>
  v_flex().w_full().child(heading(t, title, null, right)).child(card(t, rows)).when(Boolean(captionText), (el) => el.child(caption(t, captionText)));

// One setting: what it is on the left, the control on the right; it wraps when the panel is narrow.
export const settingRow = (t, title, about, control) =>
  h_flex().w_full().min_h(52).px(16).py(12).gap(12).items_center().flex_wrap()
    .child(v_flex().flex_grow(1).flex_basis(130).min_w(0).gap(3)
      .child(div().text_size(13.5).text_color(t.foreground).child(title))
      .when(Boolean(about), (el) => el.child(div().text_size(12).line_height("17px").text_color(t.muted).child(about))))
    .when(Boolean(control), (el) => el.child(div().flex_none().max_w_full().child(control)));

export const toggle = (t, id, on, onClick) =>
  div().id(id).w(36).h(20).rounded(10).p(2).flex().flex_none().cursor_pointer().bg(on ? t.accent : t.hover)
    .when(on, (el) => el.justify_end())
    .on_mouse_down("left", stop).on_click((_e, cx) => { cx.stop_propagation(); onClick(cx); })
    .child(div().w(16).h(16).rounded(8).bg(on ? t.accent_foreground : t.muted));

// options: [value, label, disabled?]. In a narrow panel the options shrink and end in "…".
export const segmented = (t, id, options, current, select) =>
  h_flex().p(2).gap(2).rounded(8).border_1().border_color(t.border).bg(t.background).flex_none().max_w_full().min_w(0).children(options.map(([value, label, disabled]) =>
    div().id(`${id}-${value}`).px(12).py(4).min_w(0).truncate().rounded(6).text_size(13)
      .when(current === value, (el) => el.bg(t.raised).text_color(t.foreground).border_1().border_color(t.border))
      .when(current !== value && !disabled, (el) => el.cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground)))
      .when(current !== value && Boolean(disabled), (el) => el.text_color(t.dim))
      .on_click((_e, cx) => { if (!disabled) select(value, cx); }).child(label)));

// Settings' dropdown (its WSL choice): a button with a chevron, and under it a list with a check on
// the current choice. options: [{ value, label, about? }]. The caller keeps which one is open.
export function dropdown(t, id, options, current, { open, toggle, pick, close, width = 170, fallback = "Default" }) {
  const now = options.find((o) => o.value === current);
  const trigger = h_flex().id(`${id}-button`).w(width).px(12).py(5).gap(8).items_center().justify_between().rounded(7).border_1()
    .border_color(open ? t.accent : t.border).bg(t.raised).cursor_pointer().hover((s) => s.bg(t.hover))
    .on_mouse_down("left", stop)
    .on_click((_e, cx) => { cx.stop_propagation(); toggle(cx); })
    .child(div().flex_1().min_w(0).truncate().text_size(13).text_color(t.foreground).child(now?.label ?? fallback))
    .child(svg(CHROME("chevron-down")).size(12).flex_none().text_color(t.muted));
  const list = v_flex().id(`${id}-list`).w(Math.max(width, 290)).max_h(340).overflow_y_scrollbar().mt(4).p(4).rounded(8).border_1().border_color(t.border)
    .bg(t.popover).shadow_md().on_mouse_down_out((_e, cx) => close(cx))
    .children(options.map((o) => {
      const on = o.value === current;
      return h_flex().id(`${id}-${o.value ?? "default"}`).px(10).py(6).gap(12).items_center().justify_between().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { cx.stop_propagation(); pick(o.value, cx); })
        .child(v_flex().flex_1().min_w(0).gap(1)
          .child(div().truncate().text_size(13).text_color(on ? t.foreground : t.muted).child(o.label))
          .when(Boolean(o.about), (el) => el.child(div().text_size(11.5).line_height("16px").text_color(t.dim).child(o.about))))
        .when(on, (el) => el.child(svg(CHROME("check")).size(12).flex_none().text_color(t.accent)));
    }));
  return Popup.new(`${id}-popover`, trigger).when(open, (el) => el.content(list));
}

export function stepper(t, id, value, onMinus, onPlus) {
  const b = (k, label, f) => div().id(`${id}-${k}`).w(28).h(28).flex().items_center().justify_center().cursor_pointer()
    .text_size(15).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => f(cx)).child(label);
  return h_flex().items_center().rounded(7).border_1().border_color(t.border).bg(t.raised).overflow_hidden()
    .child(b("minus", "−", onMinus))
    .child(div().w(54).text_size(13).text_color(t.foreground).flex().justify_center().child(value))
    .child(b("plus", "+", onPlus));
}

// primary: the solid colour the dialogs use for their main button (a suggested reply).
// wrap: a label that can be a sentence wraps inside the width it's given instead of running off it.
export const button = (t, id, label, onClick, { disabled = false, primary = false, wrap = false } = {}) =>
  div().id(id).px(12).py(5).flex_none().when(wrap, (el) => el.max_w_full().min_w(0).line_height("17px")).rounded(7).border_1().border_color(primary ? t.solid : t.border).bg(primary ? t.solid : t.raised).text_size(13)
    .text_color(disabled ? t.dim : primary ? t.solid_foreground : t.foreground)
    .when(disabled, (el) => el.opacity(0.6))
    .when(!disabled, (el) => el.cursor_pointer().hover((s) => (primary ? s.opacity(0.88) : s.bg(t.hover))))
    .on_mouse_down("left", stop).on_click((e, cx) => { cx.stop_propagation(); if (!disabled) onClick(cx, e); }).child(label);

// ---- the prompt and confirm dialogs ---------------------------------------------------------------

// Title and Esc at the top, the body, the buttons at the bottom right.
export const dialog = (t, id, handle, title, onKey, close) =>
  v_flex().id(id).track_focus(handle).size_full().min_h(0).p(18).bg(t.popover).text_size(13).text_color(t.foreground)
    .on_key_down((e, cx) => {
      if (e.key === "escape") { close(); cx.stop_propagation(); return; }
      onKey?.(e, cx);
    })
    .child(h_flex().flex_none().items_center().child(div().flex_1().text_size(15).font_semibold().child(title))
      .child(div().id(`${id}-esc`).px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => close()).child("Esc")));

export const fieldLabel = (t, text) => div().pt(16).pb(7).text_size(11.5).text_color(t.dim).child(text);
export const hint = (t, text) => div().pt(6).text_size(11.5).text_color(t.dim).child(text);

// The prompt's input: 36 high, rounded 9, the accent edge while focused.
export const inputBox = (t, el, focused) =>
  el.h(36).px(10).rounded(9).border_1().border_color(focused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground);
export const areaBox = (t, el, focused, h = 96) =>
  el.w_full().h(h).px(10).py(8).rounded(9).border_1().border_color(focused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground);

export const dialogButton = (t, id, text, primary, onClick, { disabled = false } = {}) =>
  h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1()
    .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
    .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium()
    .when(disabled, (el) => el.opacity(0.6)).when(!disabled, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)))
    .on_click((_e, cx) => { if (!disabled) onClick(cx); }).child(text);

export const dialogButtons = (children) => h_flex().flex_none().pt(20).gap(8).justify_end().children(children);

// ---- the new-tab menu ---------------------------------------------------------------------------

// 31 high, an icon, a name, a dim hint on the right.
export const menuItem = (t, id, path, name, onClick, { enabled = true, hint: h = "" } = {}) =>
  h_flex().id(id).h(31).px(9).gap(10).rounded(7).items_center().flex_none()
    .text_color(enabled ? t.foreground : t.dim).when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.selected)))
    .on_click((_e, cx) => { if (enabled) onClick(cx); })
    .child(path ? svg(path).size(14).flex_none().text_color(enabled ? t.foreground : t.dim) : div().w(14))
    .child(div().flex_1().child(name)).child(div().text_size(11).text_color(t.dim).child(h));

export const menuHead = (t, text) => div().px(9).pt(8).pb(4).text_size(11).text_color(t.dim).child(text);

// ---- time ---------------------------------------------------------------------------------------

// Herdr's JavaScript ignores toLocaleString's options ("12/11/2026, 03:11:44 PM"), so dates are spelled out here.
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = (d) => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`;
// "Dec 11", or with the time "Dec 11, 3:11 PM".
export const dateLabel = (t, withTime = false) => { const d = new Date(t); return `${MONTH[d.getMonth()]} ${d.getDate()}${withTime ? `, ${clock(d)}` : ""}`; };

// "just now" / "5m ago", for sentences; ago() is the bare form for right-hand columns.
export function since(t) {
  if (!t) return "";
  const s = ago(t);
  return s === "now" ? "just now" : /^\d/.test(s) ? `${s} ago` : `on ${s}`;
}
export function ago(t) {
  if (!t) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return dateLabel(t);
}
export function until(t) {
  if (!t) return "";
  const s = (t - Date.now()) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `in ${Math.round(s / 60)}m`;
  if (s < 86400) { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return m && h < 6 ? `in ${h}h ${m}m` : `in ${h}h`; }
  const d = new Date(t);
  return `${WEEKDAY[d.getDay()]} ${clock(d)}`;
}
export function duration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}
export const firstLine = (s) => String(s ?? "").split("\n").map((l) => l.replace(/^[#>*\-\s`]+/, "").replace(/\*\*/g, "").trim()).find(Boolean) ?? "";
