// The branches still waiting, read outside a run.
import { setReviewing } from "../../state/branches";
import { Branches } from "./Branches";

export function ReviewPanel() {
  return (
    <aside class="bench bench--side bench--run" aria-label="Las ramas">
      <header class="bench__head">
        <div>
          <b>Ramas</b>
          <small>Lo que los agentes cambiaron en sus copias</small>
        </div>
        <span class="bench__space" />
        <button type="button" class="bench__close" onClick={() => setReviewing(false)}>Listo</button>
      </header>
      <div class="bench__body log log--real"><Branches /></div>
    </aside>
  );
}
