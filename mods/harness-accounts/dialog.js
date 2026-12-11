import { div } from "gpui-kit";
import { h_flex, v_flex, InputState, Input } from "gpui-base";
import { theme, props, closeOverlay } from "herdr";
import { NAME, cli, changed, dialogButton } from "./ui.js";

// Rename and Remove, drawn as Herdr's confirm dialog. Enter confirms, Esc cancels.

export class Dialog {
  init(cx) {
    const { role, account } = props();
    this.handle = cx.focus_handle();
    this.busy = false;
    this.error = null;
    if (role === "rename") {
      this.input = InputState.new({ value: account.name ?? "", placeholder: account.identity?.email ?? "" });
      this.input.on("submit", (_e, cx) => this.confirm(cx));
      this.input.focus();
      cx.timer.after(300, () => this.input.focus());
    } else this.handle.focus();
  }

  close() { closeOverlay(props().overlay); }

  confirm(cx) {
    if (this.busy) return;
    const { role, tool, account } = props();
    this.busy = true; this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        if (role === "rename") await cli(["name", tool, account.id, this.input.value()]);
        else await cli(["remove", tool, account.id], 60000);
        changed();
        this.close();
      } catch (e) {
        this.error = String(e.message ?? e);
        this.busy = false;
        cx.notify();
      }
    });
  }

  render() {
    const t = theme();
    const { role, tool, account, running } = props();
    const rename = role === "rename";
    const email = account.identity?.email ?? "this account";
    return v_flex().id("harness-accounts-dialog").track_focus(this.handle).size_full().min_h(0).p(18).gap(12).rounded(8).bg(t.popover).text_size(13)
      .on_key_down((e, cx) => {
        if (e.key === "enter" && !rename) this.confirm(cx);
        else if (e.key === "escape") this.close();
        else return;
        cx.stop_propagation();
      })
      .child(h_flex().items_center()
        .child(div().flex_1().text_size(15).font_semibold().text_color(t.foreground).child(rename ? "Rename account" : `Remove ${NAME[tool]} account?`))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(rename
        ? div().h(32).px(10).flex().items_center().rounded(8).border_1().border_color(t.accent).child(Input.new(this.input).h_full().text_size(13).text_color(t.foreground))
        : v_flex().gap(6)
          .child(div().text_color(t.muted).child(`${email} and its sign-in are deleted. Shared settings and history stay.`))
          .when(running > 0, (el) => el.child(div().text_color(t.ansi3)
            .child(`${running} ${NAME[tool]} session${running > 1 ? "s" : ""} running on it will lose ${running > 1 ? "their" : "its"} sign-in.`))))
      .when(Boolean(this.error), (el) => el.child(div().text_size(12).text_color(t.ansi1).child(this.error)))
      .child(div().flex_1())
      .child(h_flex().justify_end().gap(8).text_size(12)
        .child(dialogButton(t, "no", "Cancel", false, () => this.close()))
        .child(dialogButton(t, "yes", this.busy ? (rename ? "Saving…" : "Removing…") : rename ? "Save" : "Remove", true, (cx) => this.confirm(cx), this.busy)));
  }
}
