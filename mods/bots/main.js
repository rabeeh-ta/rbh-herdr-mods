import { View } from "gpui-kit";
import { props } from "herdr";
import { Panel } from "./panel.js";
import { Bar } from "./bar.js";
import { NewBot, AutomationDialog, TextDialog, EditDialog, Confirm, Menu } from "./dialogs.js";

// Bots: Orca's bots, in Herdr. A bot has a purpose (SOUL.md), a memory (MEMORY.md, memory/),
// items it works on and asks you about, automations (schedules and GitHub events through gh)
// and workers (Claude Code, Codex or Antigravity in their own worktrees). The engine is bin/herdr-bot.mjs.
//
// One mod, several roles (props().role): none, the panel; "bar", the top bar's button, which also
// keeps the engine's daemon running and posts its notifications; "new", "automation", "answer",
// "prompt", "edit", "confirm", the dialogs; "menu", a ⋯ popup.
const ROLES = { bar: Bar, new: NewBot, automation: AutomationDialog, answer: TextDialog, prompt: TextDialog, edit: EditDialog, confirm: Confirm, menu: Menu };

export default class Bots extends View {
  init(_props, cx) {
    const Part = ROLES[props()?.role] ?? Panel;
    this.part = new Part();
    this.part.init(cx);
  }

  render(cx) { return this.part.render(cx); }
}
