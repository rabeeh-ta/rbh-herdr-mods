import { View } from "gpui-kit";
import { props } from "herdr";
import { Panel } from "./panel.js";
import { Menu } from "./menu.js";
import { Dialog } from "./dialog.js";

// Accounts: several Claude Code and Codex logins, one picked per agent, switched by hand
// or automatically. The work is done by ~/.config/harness-accounts/bin/harness-accounts;
// `claude` and `codex` on PATH are its wrapper, which starts the real program on the
// picked account's folder.
//
// One mod, three roles (props().role): none, the panel; "menu", an account's ⋯ popup;
// "rename" / "remove", the dialogs.
export default class Accounts extends View {
  init(_props, cx) {
    const role = props()?.role;
    this.part = role === "menu" ? new Menu() : role === "rename" || role === "remove" ? new Dialog() : new Panel();
    this.part.init(cx);
  }

  render(cx) { return this.part.render(cx); }
}
