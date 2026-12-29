// What this flow answered the other times it ran.
import { For, Show } from "solid-js";
import { shortTokens } from "../../core/events";
import { type Past } from "../../core/past";
import { history, setHistory } from "../../state/execution";
import { language, tr } from "../../i18n";
import { Close } from "../../ui/Close";
import { Layer } from "../../ui/layers";
import { Markdown } from "../../ui/Markdown";
import { textOf } from "../../core/report";
import { keepDraft } from "../../state/draft";
import { save } from "../../state/save";
import { resultReport, runReport, stepReport } from "../../state/reports";
import { say } from "../../state/ui";
import { Keep, SavedAt } from "./Keep";

const when = (past: Past) => new Date(past.at).toLocaleString(language(), { dateStyle: "medium", timeStyle: "short" });

export function HistoryPanel() {
  return (
    <aside class="bench bench--side bench--run" aria-label={tr("history")}>
      <Layer close={() => setHistory(null)} />
      <header class="bench__head">
        <div><b>{tr("history")}</b><small>{tr("history-note")}</small></div>
        <span class="bench__space" />
        <Close label={tr("close")} onClick={() => setHistory(null)} />
      </header>
      <div class="bench__body log past">
        <Show when={history()?.length === 0}><p class="help">{tr("history-empty")}</p></Show>
        <For each={history() ?? []}>
          {(past) => (
            <details>
              <summary><b>{when(past)}</b><span data-tone={past.error ? "warn" : "good"}>{past.error ? tr("not-finished") : tr("finished")}</span><Show when={past.cost}><small>{past.cost.toFixed(3)} USD</small></Show><Show when={past.tokens}><small>{tr("tokens-used", { n: shortTokens(past.tokens!) })}</small></Show></summary>
              <p class="past__input">{past.input}</p>
              <For each={past.entries}>{(entry) => <div class="past__step"><b>{entry.name}<Show when={entry.tokens}><small> · {tr("tokens-used", { n: shortTokens(entry.tokens!) })}</small></Show></b><Markdown text={textOf(entry.answer)} /><Show when={entry.answer.length}><Keep report={() => stepReport(entry.name, entry.answer)} /></Show></div>}</For>
              <For each={past.notes}>{(note) => <p class="log__note">{note}</p>}</For>
              <Show when={past.error}><p class="log__error">{past.error}</p></Show>
              <Show when={past.result}><div class="log__final"><small>{tr("flow-gives")}</small><Markdown text={past.result} /><Keep report={() => resultReport(past.result)} /></div></Show>
              <div class="keep">
                <button type="button" onClick={() => void save(runReport(past), "html")}>{tr("save-all")}</button>
                <Show when={past.input}><button type="button" onClick={() => { keepDraft(past.input); say(tr("used-set")); }}>{tr("use-again")}</button></Show>
              </div>
            </details>
          )}
        </For>
      </div>
      <SavedAt />
    </aside>
  );
}
