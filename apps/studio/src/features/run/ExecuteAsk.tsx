// What a real run is about to do and what it can cost, before doing it.
import { For, Show, createSignal, untrack } from "solid-js";
import { spendingCap } from "../../core/events";
import { providerOf, runnable, useInstalled, type Installed } from "../../core/providers";
import { keysNeeded, type Needed } from "../../core/sb";
import { execute, setConfirming } from "../../state/execution";
import { run } from "../../state/rehearsal";
import { runner } from "../../state/runner";
import { change, now, project } from "../../state/store";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

export function ExecuteAsk() {
  // read once: the sheet is made when it opens
  const flow = now();
  const agents = Object.values(flow.steps).filter((s) => s.kind === "agent");
  const cap = spendingCap(flow);
  const paid = [...new Set(agents.map((a) => a.provider))].filter((p) => p !== "claude" && p !== "ollama");
  const [input, setInput] = createSignal(untrack(run).input);
  const [lacking, setLacking] = createSignal<Needed[]>([]);
  void runner()!.lacking(keysNeeded(flow)).then(setLacking);
  // a model the tool does not have would fail after starting: say so here
  const [have, setHave] = createSignal<Installed>({});
  void runner()!.models().then((found) => { useInstalled(found); setHave(found); });
  const gone = () => agents.filter((s) => !runnable(s.provider, s.model, have()));
  const absent = () => [...new Set(gone().map((s) => `${s.model} (${providerOf(s.provider).title})`))];
  const swap = () => {
    const ids = new Set(gone().map((s) => s.id));
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([k, s]) => [k, ids.has(s.id) ? { ...s, model: providerOf(s.provider).models[0]!.id } : s])) }));
    setConfirming(false);
    queueMicrotask(() => setConfirming(true));
  };
  // changes are made in a copy that git keeps apart: say it before anything is spent
  const writes = agents.filter((a) => a.provider === "claude" && a.writes);
  const [history, setHistory] = createSignal(true);
  const [trouble, setTrouble] = createSignal("");
  if (writes.length) void runner()!.hasHistory(project!).then(setHistory);
  const prepare = () => void runner()!.startHistory(project!).then(() => setHistory(true), (error) => setTrouble(String(error)));
  const go = () => {
    if (lacking().length || absent().length || !history()) return;
    setConfirming(false);
    void execute(project!, now(), input());
  };
  return (
    <div class="scrim" onClick={() => setConfirming(false)}>
      <Layer close={() => setConfirming(false)} modal />
      <div class="sheet ask" role="dialog" aria-label={tr("run-flow")} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) go(); }}>
        <h2>{tr("run-real")}</h2>
        <label>{tr("input-text")}<textarea rows={3} value={input()} onInput={(e) => setInput(e.currentTarget.value)} /></label>
        <ul class="ask__who">
          <For each={agents}>{(a) => <li><Mark id={a.provider} /><b>{a.name}</b><span>{providerOf(a.provider).title} · {a.model}</span></li>}</For>
        </ul>
        <p class="ask__cost">
          <Show when={cap.usd > 0}>{tr("claude-at-most")} <b>{cap.usd.toFixed(2)} USD</b>{cap.open ? tr("per-item") : ""}. </Show>
          <Show when={paid.length}>{tr("no-cap", { who: paid.map((p) => providerOf(p).title).join(", ") })} </Show>
          <Show when={agents.every((a) => a.provider === "ollama")}>{tr("runs-free")} </Show>
        </p>
        <Show when={lacking().length}><p class="ask__lacks">{tr("key-lacking", { who: [...new Set(lacking().map((n) => providerOf(n.provider).title))].join(", ") })}</p></Show>
        <Show when={absent().length}>
          <p class="ask__lacks">{tr("unavailable", { what: absent().join(", ") })} <button type="button" class="ask__swap" onClick={swap}>{tr("use-available")}</button></p>
        </Show>
        <Show when={writes.length}>
          <Show when={history()} fallback={<p class="ask__lacks">{tr("needs-history", { who: writes.map((a) => a.name).join(", ") })} <button type="button" class="ask__swap" onClick={prepare}>{tr("prepare-project")}</button> {trouble()}</p>}>
            <p class="ask__cost">{tr("works-on-copy", { who: writes.map((a) => a.name).join(", ") })}</p>
          </Show>
        </Show>
        <footer>
          <button type="button" class="top__button" onClick={() => setConfirming(false)}>{tr("cancel")}</button>
          <button type="button" class="top__run" disabled={lacking().length > 0 || absent().length > 0 || !history()} onClick={go}>{tr("run")} <kbd>Ctrl Enter</kbd></button>
        </footer>
      </div>
    </div>
  );
}
