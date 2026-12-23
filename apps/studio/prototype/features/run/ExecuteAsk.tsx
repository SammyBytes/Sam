// What a real run is about to do and what it can cost, before doing it.
import { For, Show, createSignal, untrack } from "solid-js";
import { spendingCap } from "../../core/events";
import { providerOf } from "../../core/providers";
import { keysNeeded, type Needed } from "../../core/sb";
import { execute, setConfirming } from "../../state/execution";
import { run } from "../../state/rehearsal";
import { runner } from "../../state/runner";
import { now, project } from "../../state/store";
import { Mark } from "../../ui/Mark";

export function ExecuteAsk() {
  // read once: the sheet is made when it opens
  const flow = now();
  const agents = Object.values(flow.steps).filter((s) => s.kind === "agent");
  const cap = spendingCap(flow);
  const paid = [...new Set(agents.map((a) => a.provider))].filter((p) => p !== "claude" && p !== "ollama");
  const [input, setInput] = createSignal(untrack(run).input);
  const [lacking, setLacking] = createSignal<Needed[]>([]);
  void runner()!.lacking(keysNeeded(flow)).then(setLacking);
  const go = () => {
    if (lacking().length) return;
    setConfirming(false);
    void execute(project!, now(), input());
  };
  return (
    <div class="scrim" onClick={() => setConfirming(false)}>
      <div class="sheet ask" role="dialog" aria-label="Ejecutar el flujo" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); }}>
        <h2>Ejecutar de verdad</h2>
        <label>Texto de entrada<textarea rows={3} value={input()} onInput={(e) => setInput(e.currentTarget.value)} /></label>
        <ul class="ask__who">
          <For each={agents}>{(a) => <li><Mark id={a.provider} /><b>{a.name}</b><span>{providerOf(a.provider).title} · {a.model}</span></li>}</For>
        </ul>
        <p class="ask__cost">
          <Show when={cap.usd > 0}>Claude: como mucho <b>{cap.usd.toFixed(2)} USD</b>{cap.open ? " por cada elemento de la lista" : ""}. </Show>
          <Show when={paid.length}>{paid.map((p) => providerOf(p).title).join(", ")}: cobra por uso y aquí no tiene tope. </Show>
          <Show when={agents.every((a) => a.provider === "ollama")}>Todo corre en tu equipo: no cuesta nada. </Show>
        </p>
        <Show when={lacking().length}><p class="ask__lacks">Falta la clave de {[...new Set(lacking().map((n) => providerOf(n.provider).title))].join(", ")}. Añádela en «API keys».</p></Show>
        <footer>
          <button type="button" class="top__button" onClick={() => setConfirming(false)}>Cancelar</button>
          <button type="button" class="top__run" disabled={lacking().length > 0} onClick={go}>Ejecutar <kbd>Ctrl Enter</kbd></button>
        </footer>
      </div>
    </div>
  );
}
