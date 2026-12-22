import { For, Show } from "solid-js";
import { drop } from "../../actions/steps";
import { toSb } from "../../core/sb";
import { flow } from "../../state/store";
import { asking, setAsking, setSheet, sheet } from "../../state/ui";

export function Sheet() {
  return (
    <>
      <Show when={sheet()}>
        <div class="scrim" onClick={() => setSheet(null)}>
          <div class="sheet" role="dialog" aria-label={sheet() === "help" ? "Atajos" : "El archivo .sb"} onClick={(e) => e.stopPropagation()}>
            <Show when={sheet() === "help"} fallback={<><h2>Lo que estás dibujando</h2><pre>{toSb(flow())}</pre></>}>
              <h2>Todo sin soltar el teclado</h2>
              <dl>
                <For each={[["A", "Añadir después del paso elegido"], ["Enter", "Abrir el paso"], ["← → ↑ ↓", "Moverte entre pasos"], ["Supr", "Quitar (Ctrl Z lo devuelve)"], ["Ctrl D", "Duplicar"], ["Ctrl Z / Ctrl Y", "Deshacer / rehacer"], ["F", "Ver todo"], ["T", "Ordenar"], ["R", "Ensayar"], ["Esc", "Cerrar"]]}>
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
            <div class="sheet ask" role="dialog" aria-label="Quitar la decisión" onClick={(e) => e.stopPropagation()}>
              <h2>Quitar «{flow().steps[id]?.name}»: ¿qué camino se queda?</h2>
              <p class="help">El otro se quita con la decisión. Ctrl Z lo devuelve.</p>
              <footer>
                <button type="button" class="top__button" onClick={() => setAsking(null)}>Cancelar</button>
                <button type="button" class="top__button" onClick={() => drop(id, "yes")}>Queda «si es sí»</button>
                <button type="button" class="top__button" onClick={() => drop(id, "no")}>Queda «si es no»</button>
                <button type="button" class="top__button top__button--danger" onClick={() => drop(id, "none")}>Quitar los dos</button>
              </footer>
            </div>
          </div>
        )}
      </Show>
    </>
  );
}
