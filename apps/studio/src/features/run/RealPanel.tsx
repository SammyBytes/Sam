// What the agents are doing and answered, as it happens.
import { For, Show } from "solid-js";
import { shortTokens } from "../../core/events";
import { KIND } from "../../core/presets";
import { Branches } from "./Branches";
import { Screen } from "./Screen";
import { halt, setConfirming } from "../../state/execution";
import { run, stopRun } from "../../state/rehearsal";
import { flow, selected, setSelected } from "../../state/store";
import { Mark } from "../../ui/Mark";
import { Markdown } from "../../ui/Markdown";
import { tr } from "../../i18n";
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
                    <Show when={entry().kind === "agent" && entry().state === "running"}>
                      <Show when={entry().activity?.length} fallback={<p class="log__quiet">{tr(flow().steps[entry().id]?.provider === "claude" || flow().steps[entry().id]?.provider === "opencode" ? "screen-waiting" : "screen-none")}</p>}>
                        <Screen lines={entry().activity!} />
                      </Show>
                    </Show>
                    <Show when={entry().state === "done" && entry().activity?.length}>
                      <details class="log__seen" onClick={(e) => e.stopPropagation()}><summary>{tr("screen-seen")}</summary><Screen lines={entry().activity!} /></details>
                    </Show>
                    <Show when={entry().answer.length}><Markdown class="log__told" text={entry().answer.map((a) => (entry().answer.length === 1 ? a.value : `**${a.label}:** ${a.value}`)).join("\n\n")} /></Show>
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
        <Show when={run().done && run().result}>
          <div class="log__final">
            <small>{tr("flow-gives")}</small>
            <Markdown text={run().result} />
            <div><button type="button" onClick={() => void navigator.clipboard.writeText(run().result)}>{tr("copy")}</button></div>
          </div>
        </Show>
      </div>
      <footer class="bench__foot">
        <Show when={run().done} fallback={<button type="button" class="top__button" onClick={halt}>{tr("stop")}</button>}>
          <button type="button" class="top__button" onClick={() => setConfirming(true)}>{tr("run-again")}</button>
        </Show>
      </footer>
    </aside>
  );
}
