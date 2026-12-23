// What the agents are doing and answered, as it happens.
import { For, Show } from "solid-js";
import { KIND } from "../../core/presets";
import { Branches } from "./Branches";
import { halt, setConfirming } from "../../state/execution";
import { run } from "../../state/rehearsal";
import { flow, selected, setSelected } from "../../state/store";
import { Mark } from "../../ui/Mark";

export function RealPanel() {
  const failed = (entry: ReturnType<typeof run>["entries"][number]) => entry.answer[0]?.label === "error";
  const headline = () => (!run().done ? "Ejecutando…" : run().error ? "No terminó" : "Terminado");
  return (
    <aside class="bench bench--side bench--run" aria-label="La ejecución">
      <header class="bench__head">
        <div>
          <b>{headline()}</b>
          <small>Agentes de verdad{run().cost ? ` · ${run().cost.toFixed(3)} USD` : ""}</small>
        </div>
      </header>
      <div class="bench__body log log--real">
        <div class="log__line">
          <For each={run().entries.map((e) => e.key)}>
            {(key) => {
              const entry = () => run().entries.find((e) => e.key === key)!;
              return (
                <Show when={run().entries.some((e) => e.key === key)}>
                  <div class="log__row" data-kind={entry().kind} data-on={selected() === entry().id ? "" : undefined} onClick={() => setSelected(entry().id)}>
                    <span class="log__head">
                      <Show when={entry().kind === "agent" && flow().steps[entry().id]} fallback={<span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={KIND[entry().kind].icon} /></svg></span>}><Mark id={flow().steps[entry().id]!.provider} /></Show>
                      <b>{entry().name}</b>
                      <span class="log__verdict" data-tone={entry().state === "running" ? undefined : failed(entry()) ? "warn" : "good"}>{entry().state === "running" ? entry().note ?? "Trabajando…" : failed(entry()) ? "Falló" : "Listo"}</span>
                    </span>
                    <Show when={entry().answer.length}><span class="log__told">{entry().answer.map((a) => (entry().answer.length === 1 ? a.value : `${a.label}: ${a.value}`)).join("\n")}</span></Show>
                  </div>
                </Show>
              );
            }}
          </For>
        </div>
        <Branches />
        <Show when={run().error}><p class="log__error" role="alert">{run().error}</p></Show>
        <Show when={run().done && run().result}>
          <div class="log__final">
            <small>El flujo entrega</small>
            <p>{run().result}</p>
            <div><button type="button" onClick={() => void navigator.clipboard.writeText(run().result)}>Copiar</button></div>
          </div>
        </Show>
      </div>
      <footer class="bench__foot">
        <Show when={run().done} fallback={<button type="button" class="top__button" onClick={halt}>Detener</button>}>
          <button type="button" class="top__button" onClick={() => setConfirming(true)}>Ejecutar otra vez</button>
        </Show>
      </footer>
    </aside>
  );
}
