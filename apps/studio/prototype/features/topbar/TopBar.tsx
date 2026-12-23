import { Show } from "solid-js";
import { select } from "../../actions/navigate";
import { W, tidy } from "../../core/geometry";
import { emptyFlow } from "../../core/presets";
import { problems, usedProviders } from "../../core/rules";
import { showConnections } from "../providers/Connections";
import { requestMove } from "../providers/move";
import { fit, focusOn, view } from "../../state/camera";
import { missingFor } from "../../state/env";
import { setConfirming } from "../../state/execution";
import { runner } from "../../state/runner";
import { place } from "../../state/motion";
import { run, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, issues, list, now, redo, setOpen, setSelected, undo, project } from "../../state/store";
import { menu, say, setMenu, setSheet } from "../../state/ui";
import { Icon } from "../../ui/Icon";

export const testing = () => run().on && !run().asking;

/** Rehearses at once with the last text and answers; "Cambiar datos" changes them. */
export function play(): void {
  const first = problems(now())[0];
  if (first) { select(first.id, true); return say(first.text); }
  setOpen(false);
  setSelected(null);
  void startRun(now(), run().input, run().choices);
}

export function TopBar() {
  const empty = () => list().length < 2;
  const lacking = () => usedProviders(flow()).flatMap(missingFor).length;
  /** The beginning of the flow is out of sight to the left. */
  const offLeft = () => (place("start").x + W) * view().z + view().x < 40;
  return (
    <header class="top">
      <span class="top__brand">Sam Studio</span>
      <input class="top__name" aria-label="Nombre del flujo" value={flow().name} onInput={(e) => { const name = e.currentTarget.value; change((f) => ({ ...f, name }), "name"); }} />
      <span class="top__space" />
      <Show when={!run().on && !empty() && issues().length > 0}>
        <button type="button" class="top__todo" onClick={() => { const p = issues()[0]!; select(p.id, true); say(p.text); }}>{issues().length === 1 ? "Falta 1 cosa" : `Faltan ${issues().length} cosas`}</button>
      </Show>
      <Show when={!run().on && !empty()}>
        <button type="button" class="top__button" title="Deshacer (Ctrl Z)" aria-label="Deshacer" onClick={() => { if (!undo()) say("Nada que deshacer."); }}><Icon d="M9 7L4 12l5 5M4 12h10a6 6 0 016 6" /></button>
        <button type="button" class="top__button" title="Rehacer (Ctrl Y)" aria-label="Rehacer" onClick={() => { redo(); }}><Icon d="M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6" /></button>
        
      </Show>
      <Show when={!empty() && offLeft()}><button type="button" class="offstage" onClick={() => focusOn("start")}>← Entrada</button></Show>
      <Show when={!empty()}><button type="button" class="top__button" title="Ver todo (F)" onClick={fit}>Ver todo</button></Show>
      <button type="button" class="top__button" data-connections="" data-missing={lacking() > 0 ? "" : undefined} onClick={() => showConnections()}>{lacking() > 0 ? `Conexiones · falta${lacking() > 1 ? "n" : ""} ${lacking()}` : "Conexiones"}</button>
      <div class="top__more">
        <button type="button" class="top__button" aria-label="Más" aria-expanded={menu() ? "true" : "false"} onClick={() => setMenu(!menu())}>⋯</button>
        <Show when={menu()}>
          <ul onClick={() => setMenu(false)}>
            <li><button type="button" onClick={() => setSheet("help")}>Atajos de teclado</button></li>
            <li><button type="button" onClick={() => requestMove(list().filter((id) => flow().steps[id]?.kind === "agent"), null)}>Cambiar de proveedor todo el flujo…</button></li>
            <li><button type="button" onClick={() => { change(tidy); setTimeout(fit, 30); }}>Ordenar el flujo</button></li>
            <li><button type="button" onClick={() => setSheet("code")}>Ver el código (para expertos)</button></li>
            <li><button type="button" onClick={() => { stopRun(); change(() => emptyFlow()); setSelected(null); setOpen(false); setTimeout(fit, 30); say("Flujo nuevo.", true); }}>Empezar de cero</button></li>
          </ul>
        </Show>
      </div>
      <Show when={!testing()} fallback={<button type="button" class="top__run" onClick={stopRun}>Seguir editando</button>}><button type="button" class="top__run" data-quiet={issues().length > 0 || lacking() > 0 ? "" : undefined} disabled={empty()} onClick={play}><Icon d="M8 5.5v13l10.5-6.5z" />Ensayar</button></Show>
      <Show when={runner() && project && (!testing() || run().real)}><button type="button" class="top__button top__execute" title={issues().length ? "Falta completar algo" : "Ejecutar con los agentes de verdad"} disabled={empty() || issues().length > 0} onClick={() => setConfirming(true)}>Ejecutar</button></Show>
    </header>
  );
}
