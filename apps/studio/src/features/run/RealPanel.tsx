// What the agents are doing and answered, as it happens.
import { For, Show } from "solid-js";
import { shortTokens } from "../../core/events";
import { KIND } from "../../core/presets";
import { Branches } from "./Branches";
import { halt, setConfirming } from "../../state/execution";
import { run, stopRun } from "../../state/rehearsal";
import { flow, selected, setSelected } from "../../state/store";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";
import { Markdown } from "../../ui/Markdown";
import { textOf } from "../../core/report";
import { save } from "../../state/save";
import { resultReport, runReport, stepReport } from "../../state/reports";
import { Keep, SavedAt } from "./Keep";
import { Layer } from "../../ui/layers";
import { Close } from "../../ui/Close";

export function RealPanel() {
  const failed = (entry: ReturnType<typeof run>["entries"][number]) => entry.answer[0]?.label === "error";
  const headline = () => (!run().done ? tr("running") : run().error ? tr("not-finished") : tr("finished"));
  return (
    <aside class="bench bench--side bench--run" aria-label={tr("the-run")}>
      <Layer close={() => { if (run().done) stopRun(); }} />
      <header class="bench__head">
        <div>
          <b>{headline()}</b>
          <small>{tr("real-agents")}{run().cost ? ` · ${run().cost.toFixed(3)} USD` : ""}{run().tokens ? ` · ${tr("tokens-used", { n: shortTokens(run().tokens!) })}` : ""}</small>
        </div>
        <span class="bench__space" />
        <Show when={run().done}><Close label={tr("close")} onClick={stopRun} /></Show>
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
                      <Show when={entry().tokens}><small>{tr("tokens-used", { n: shortTokens(entry().tokens!) })}</small></Show>
                      <span class="log__verdict" data-tone={entry().state === "running" ? undefined : failed(entry()) ? "warn" : "good"}>{entry().state === "running" ? entry().note ?? tr("working") : failed(entry()) ? tr("failed-up") : tr("done")}</span>
                    </span>
                    <Show when={entry().answer.length}>
                      <Markdown class="log__told" text={textOf(entry().answer)} />
                      <Show when={entry().kind === "agent" || entry().kind === "api"}><Keep report={() => stepReport(entry().name, entry().answer)} /></Show>
                    </Show>
                  </div>
                </Show>
              );
            }}
          </For>
        </div>
        <For each={run().notes}>{(note) => <p class="log__note" role="status">{note}</p>}</For>
        <Branches />
        <Show when={run().error}><p class="log__error" role="alert">{run().error}</p></Show>
        <Show when={run().done && !run().error && !run().result && Object.values(flow().steps).some((s) => s.kind === "repeat")}><p class="log__error" role="status">{tr("never-passed")}</p></Show>
        <Show when={run().done && !run().error}><p class="log__over" role="status">{tr("run-over")}</p></Show>
        <Show when={run().done && run().result}>
          <div class="log__final">
            <small>{tr("flow-gives")}</small>
            <Markdown text={run().result} />
            <Keep report={() => resultReport(run().result)} />
          </div>
        </Show>
      </div>
      <SavedAt />
      <footer class="bench__foot">
        <Show when={run().done} fallback={<button type="button" class="top__button" onClick={halt}>{tr("stop")}</button>}>
          <button type="button" class="top__button" onClick={() => setConfirming(true)}>{tr("run-again")}</button>
          <Show when={run().entries.length}>
            <button type="button" class="top__button" title="Ctrl S" onClick={() => void save(runReport(run()), "html")}>{tr("save-all")}</button>
          </Show>
        </Show>
      </footer>
    </aside>
  );
}
