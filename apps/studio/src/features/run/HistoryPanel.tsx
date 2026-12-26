// What this flow answered the other times it ran.
import { For, Show } from "solid-js";
import { shortTokens } from "../../core/events";
import { type Past } from "../../core/past";
import { history, setHistory } from "../../state/execution";
import { Markdown } from "../../ui/Markdown";
import { language, tr } from "../../i18n";
import { Close } from "../../ui/Close";
import { Layer } from "../../ui/layers";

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
              <For each={past.entries}>{(entry) => <div class="past__step"><b>{entry.name}<Show when={entry.tokens}><small> · {tr("tokens-used", { n: shortTokens(entry.tokens!) })}</small></Show></b><Markdown text={entry.answer.map((a) => (entry.answer.length === 1 ? a.value : `**${a.label}:** ${a.value}`)).join("\n\n")} /></div>}</For>
              <For each={past.notes}>{(note) => <p class="log__note">{note}</p>}</For>
              <Show when={past.error}><p class="log__error">{past.error}</p></Show>
              <Show when={past.result}><div class="log__final"><small>{tr("flow-gives")}</small><Markdown text={past.result} /><div><button type="button" onClick={() => void navigator.clipboard.writeText(past.result)}>{tr("copy")}</button></div></div></Show>
            </details>
          )}
        </For>
      </div>
    </aside>
  );
}
