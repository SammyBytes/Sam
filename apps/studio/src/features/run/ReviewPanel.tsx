// The branches still waiting, read outside a run.
import { setReviewing } from "../../state/branches";
import { Branches } from "./Branches";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

export function ReviewPanel() {
  return (
    <aside class="bench bench--side bench--run" aria-label={tr("the-branches")}>
      <Layer close={() => setReviewing(false)} />
      <header class="bench__head">
        <div>
          <b>{tr("branches")}</b>
          <small>{tr("branches-note")}</small>
        </div>
        <span class="bench__space" />
        <button type="button" class="bench__close" onClick={() => setReviewing(false)}>{tr("done")}</button>
      </header>
      <div class="bench__body log log--real"><Branches /></div>
    </aside>
  );
}
