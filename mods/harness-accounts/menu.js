import { v_flex } from "gpui-base";
import { theme, props, closeOverlay, openOverlay, run, notify, setShared } from "herdr";
import { NAME, ICONS, USE, cli, cliPath, changed, menuItem, separator } from "./ui.js";

// An account's ⋯ menu (also its right-click), drawn as Herdr's context menu:
// ↑/↓ move, Enter runs, Esc closes.

// What the menu holds for these props: an action's key, or "-" for a separator. The panel
// sizes the popup from this same list, so the two can't disagree.
export function entries({ account: r, auto, first, last }) {
  const ready = Boolean(r.identity || r.default);
  return [
    !r.selected && ready && "use",
    r.identity && "rename",
    (!r.shared || !r.identity) && "signin",
    auto && !r.shared && "pause",       // pausing only steers automatic switching
    auto && !r.shared && !first && "up",
    auto && !r.shared && !last && "down",
    !r.default && !(r.shared && r.selected) && "-",
    !r.default && !(r.shared && r.selected) && "remove",
  ].filter(Boolean);
}

export const menuHeight = (p) => {
  const list = entries(p);
  return 12 + list.filter((e) => e !== "-").length * 31 + list.filter((e) => e === "-").length * 9;
};

export class Menu {
  init(cx) {
    this.handle = cx.focus_handle();
    this.handle.focus();
    this.at = 0;
    this.busy = false;
  }

  close() { closeOverlay(props().overlay); }

  engine(cx, args) {
    if (this.busy) return;
    this.busy = true;
    cx.notify();
    cx.spawn(async () => {
      try { await cli(args); } catch (e) { notify({ title: "Couldn't update the account", body: String(e.message ?? e), level: "error" }); }
      changed();
      this.close();
    });
  }

  dialog(role, height) {
    const { tool, account, running } = props();
    this.close();
    openOverlay({ mod: "harness-accounts", kind: "dialog", width: 400, height, props: { role, tool, account, running } });
  }

  items() {
    const p = props(), { tool, account: r } = p;
    const actions = {
      // The panel switches, so "Sessions on a switch" applies as it does to a click on the row.
      use: [ICONS.use, "Use", () => { setShared(USE, { tool, id: r.id, n: Date.now() }); this.close(); }],
      rename: [ICONS.rename, "Rename…", () => this.dialog("rename", 176)],
      signin: [ICONS.terminal, "Sign in again", () => {
        this.close();
        run("tab.new", { name: `${NAME[tool]} sign-in`, argv: [cliPath(), "login", tool, r.id] });
      }],
      pause: [r.paused ? ICONS.resume : ICONS.pause, r.paused ? "Resume auto switching" : "Pause auto switching",
        (cx) => this.engine(cx, ["pause", tool, r.id, r.paused ? "off" : "on"])],
      up: [ICONS.up, "Move up", (cx) => this.engine(cx, ["order", tool, r.id, "up"])],
      down: [ICONS.down, "Move down", (cx) => this.engine(cx, ["order", tool, r.id, "down"])],
      remove: [ICONS.x, "Remove…", () => this.dialog("remove", p.running ? 196 : 170)],
    };
    return entries(p).map((e) => (e === "-" ? "-" : actions[e]));
  }

  render() {
    const t = theme();
    const list = this.items();
    const actions = list.filter((it) => it !== "-");
    this.at = Math.min(this.at, actions.length - 1);
    let n = -1;
    return v_flex().id("harness-accounts-menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % actions.length;
        else if (e.key === "up") this.at = (this.at + actions.length - 1) % actions.length;
        else if (e.key === "enter") actions[this.at]?.[2](cx);
        else if (e.key === "escape") this.close();
        else return;
        cx.notify();
      })
      .children(list.map((it, i) => {
        if (it === "-") return separator(t);
        n++;
        return menuItem(t, `mi-${i}`, it[0], it[1], it[2], { active: n === this.at, enabled: !this.busy });
      }));
  }
}
