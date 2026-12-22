// What the step does: the instructions and what it may touch.

import { For, Show, untrack } from "solid-js";
import { asRole } from "../../../core/compose";
import { freeName } from "../../../core/graph";
import { isDefaultName } from "../../../core/providers";
import { roleFor, wantsToChange } from "../../../core/rules";
import { change, now } from "../../../state/store";
import { Editor } from "../../editor/PromptEditor";
import { useStep } from "../shared";

export function TaskSection(props: { id: string; rename: (name: string) => void; onClick: () => void }) {
  const { step, data, set } = useStep(() => props.id);
  return (
      <section class="does" onClick={props.onClick} ref={(el) => setTimeout(() => { if (!untrack(() => step().prompt.trim())) el.querySelector<HTMLElement>(".editor__box")?.focus({ preventScroll: true }); }, 60)}>
        <h3>Qué hace</h3>
        <Show when={!step().prompt.trim()}>
          <div class="roles"><span>Empezar como</span><For each={[["review", "Revisor"], ["summary", "Resumidor"], ["plan", "Planificador"]]}>{(r) => <button type="button" onClick={() => change((f) => asRole(f, props.id, r[0]!))}>{r[1]}</button>}</For></div>
        </Show>
        <div onFocusOut={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node | null)) return; const s = now().steps[props.id]; const role = s && isDefaultName(s.name) ? roleFor(s.prompt) : undefined; if (role) props.rename(freeName(now(), role)); }}>
        <Editor value={step().prompt} data={data()} onChange={(prompt) => set({ prompt }, "prompt")} />
        </div>
        <Show when={step().provider === "claude"} fallback={<p class="help">Solo responde: para cambiar archivos, usa un agente Anthropic.</p>}>
        <div class="may" data-warn={wantsToChange(step()) ? "" : undefined}>
          <div class="seg" role="group" aria-label="Qué puede hacer con tu proyecto">
            <button type="button" aria-pressed={step().writes ? "false" : "true"} onClick={() => set({ writes: "" })}>Solo propone</button>
            <button type="button" aria-pressed={step().writes ? "true" : "false"} onClick={() => set({ writes: "**" })}>Cambia archivos</button>
          </div>
          <p>{step().writes ? "Trabaja en una copia: tu proyecto no se toca hasta que tú lo aceptes." : wantsToChange(step()) ? "Si quieres que haga el cambio, elige «Cambia archivos»." : "Lee y responde. No toca tu proyecto."}</p>
        </div>
        </Show>
      </section>
  );
}
