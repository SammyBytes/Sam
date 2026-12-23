import { For, Show, createSignal, onSettled } from "solid-js";
import { PROVIDERS, type ProviderId, type Var, providerOf } from "../../core/providers";
import { envState, loadEnv, saveEnv } from "../../state/env";
import { keychain } from "../../state/keys";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

const [open, setOpen] = createSignal<{ only?: ProviderId } | null>(null);

export const connections = open;

export const showConnections = (only?: ProviderId) => setOpen({ only });

export const hideConnections = () => setOpen(null);

function Row(props: { item: Var; title: string; keys?: string }) {
  const [value, setValue] = createSignal("");
  const [error, setError] = createSignal("");
  const where = () => envState().set[props.item.name];
  const save = async (text: string) => {
    if (!text.trim()) return;
    const problem = await saveEnv(props.item.name, text.trim());
    setError(problem);
    if (!problem) setValue("");
  };
  const ask = () => (props.item.secret ? tr("paste-key-of", { who: props.title }) : props.item.usual ?? "");
  return (
    <div class="var">
      <div class="var__name">
        <span>{props.item.label}</span>
        <span class="var__state" data-state={where() ? "ok" : props.item.optional ? "optional" : "missing"}>{where() ? tr("key-state-saved") : props.item.optional ? tr("key-optional") : tr("key-missing")}</span>
      </div>
      <div class="var__write">
        <input type={props.item.secret ? "password" : "text"} autocomplete="off" spellcheck={false} aria-label={props.item.label} placeholder={where() ? tr("paste-another") : ask()} value={value()} onInput={(e) => { setValue(e.currentTarget.value); setError(""); }} onPaste={(e) => { e.preventDefault(); void save(e.clipboardData?.getData("text/plain") ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(value()); }} />
        <Show when={value()}><button type="button" onClick={() => void save(value())}>{tr("save")}</button></Show>
        <Show when={!value() && !where() && props.item.usual}><button type="button" onClick={() => void save(props.item.usual!)}>{tr("use-value", { value: props.item.usual! })}</button></Show>
        <Show when={!value() && !where() && props.item.secret}><a href={props.keys} target="_blank" rel="noreferrer">{tr("get-one")}</a></Show>
      </div>
      <Show when={error()}><p class="help help--warn">{error()}</p></Show>
    </div>
  );
}

export function Connections(props: { used: ProviderId[] }) {
  const [all, setAll] = createSignal(false);
  onSettled(() => void loadEnv());
  const shown = () => {
    const only = open()?.only;
    const wanted = only ? [only] : props.used.length ? props.used : (["claude"] as ProviderId[]);
    return all() ? PROVIDERS : PROVIDERS.filter((p) => wanted.includes(p.id));
  };
  return (
    <div class="scrim" onClick={hideConnections}>
      <Layer close={hideConnections} modal />
      <div class="sheet connections" role="dialog" aria-label={tr("connections")} onClick={(e) => e.stopPropagation()}>
        <h2>{tr("connections")}</h2>
        <For each={shown().map((p) => p.id)}>
          {(id) => (
            <section>
              <h3><Mark id={id} />{providerOf(id).title}</h3>
              <Show when={id === "claude"}><p class="help">{tr("claude-session-note")}</p></Show>
              <Show when={providerOf(id).env.length === 0}><p class="help">{tr(id === "ollama" ? "needs-ollama" : "needs-nothing")}</p></Show>
              <For each={providerOf(id).env}>{(item) => <Row item={item} title={providerOf(id).title} keys={providerOf(id).keys} />}</For>
            </section>
          )}
        </For>
        <details class="help"><summary>{tr("where-kept")}</summary><Show when={keychain()} fallback={<code>{tr("in-file", { file: envState().file || ".env" })}</code>}>{tr("in-keychain")}</Show>{tr("kept-note", { names: shown().flatMap((p) => p.env.map((v) => v.name)).join(", ") || tr("as-needed") })}</details>
        <footer>
          <Show when={!all()}><button type="button" class="top__button" onClick={() => setAll(true)}>{tr("all-providers")}</button></Show>
          <button type="button" class="top__run" onClick={hideConnections}>{tr("done")}</button>
        </footer>
      </div>
    </div>
  );
}
