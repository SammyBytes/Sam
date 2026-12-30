// The panel of the picked step: the project editor's inspector, in its own page, fed with what this file says.
import { createEffect, untrack } from "solid-js";
import { type Name } from "../../core/sbview/edit";
import { type Panel, type Ran, type Sheet } from "../../core/sbview/sheet";
import { t } from "../i18n";

const panelOf = (frame: HTMLIFrameElement): Panel | undefined => (frame.contentWindow as unknown as { sbPanel?: Panel } | null)?.sbPanel;

export function StepSheet(props: { /** Changes when the panel has to be filled again. */ stamp: string; sheet: () => Sheet; ran: Ran | null; change: (name: Name, value: string | number | null) => void; close: () => void }) {
  let frame: HTMLIFrameElement | undefined;
  const fill = () => {
    const panel = frame && panelOf(frame);
    if (!panel) return;
    panel.show(props.sheet(), (name, value) => props.change(name, value), () => props.close());
    panel.ran(props.ran);
  };
  // shown again for another step, or when the values stop being true; not on each key pressed
  createEffect(() => props.stamp, () => untrack(fill));
  createEffect(() => props.ran, (ran) => { if (frame) panelOf(frame)?.ran(ran); });
  return <iframe class="sb-sheet" src="sbpanel.html?lent" title={t("sb-edit-panel")} ref={(el) => (frame = el)} onLoad={() => untrack(fill)} />;
}
