import { For, Show } from "solid-js";
import { drop } from "../../actions/steps";
import { toSb } from "../../core/sb";
import { flow } from "../../state/store";
import { asking, setAsking, setSheet, sheet } from "../../state/ui";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";
import { Close } from "../../ui/Close";

export function Sheet() {
  return (
    <>
      <Show when={sheet()}>
        <div class="scrim" onClick={() => setSheet(null)}>
          <Layer close={() => setSheet(null)} modal />
          <div class="sheet" role="dialog" aria-label={sheet() === "help" ? tr("sheet-keyboard") : tr("sheet-drawing")} onClick={(e) => e.stopPropagation()}>
            <Close label={tr("close")} onClick={() => setSheet(null)} />
            <Show when={sheet() === "help"} fallback={<><h2>{tr("sheet-drawing")}</h2><pre>{toSb(flow())}</pre></>}>
              <h2>{tr("sheet-keyboard")}</h2>
              <dl>
                <For each={[["A", tr("keys-add-after")], ["Enter", tr("keys-open")], ["← → ↑ ↓", tr("keys-move")], [tr("key-delete"), tr("keys-remove")], ["Ctrl D", tr("keys-duplicate")], ["Ctrl Z / Ctrl Y", tr("keys-undo")], ["F", tr("see-all")], ["T", tr("tidy")], ["R", tr("rehearse")], ["Esc", tr("close")]]}>
                  {(row) => <><dt><kbd>{row[0]}</kbd></dt><dd>{row[1]}</dd></>}
                </For>
              </dl>
            </Show>
          </div>
        </div>
      </Show>
      <Show when={asking()} keyed>
        {(id) => (
          <div class="scrim" onClick={() => setAsking(null)}>
            <Layer close={() => setAsking(null)} modal />
            <div class="sheet ask" role="dialog" aria-label={tr("remove-decision")} onClick={(e) => e.stopPropagation()}>
              <h2>{tr("which-way-stays", { name: flow().steps[id]?.name ?? "" })}</h2>
              <p class="help">{tr("remove-note")}</p>
              <footer>
                <button type="button" class="top__button" onClick={() => setAsking(null)}>{tr("cancel")}</button>
                <button type="button" class="top__button" onClick={() => drop(id, "yes")}>{tr("keep-yes")}</button>
                <button type="button" class="top__button" onClick={() => drop(id, "no")}>{tr("keep-no")}</button>
                <button type="button" class="top__button top__button--danger" onClick={() => drop(id, "none")}>{tr("remove-both")}</button>
              </footer>
            </div>
          </div>
        )}
      </Show>
    </>
  );
}
