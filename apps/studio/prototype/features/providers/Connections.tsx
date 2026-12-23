import { For, Show, createSignal, onSettled } from "solid-js";
import { PROVIDERS, type ProviderId, type Var, providerOf } from "../../core/providers";
import { envState, loadEnv, saveEnv } from "../../state/env";
import { keychain } from "../../state/keys";
import { Mark } from "../../ui/Mark";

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
  const ask = () => (props.item.secret ? `pega tu clave de ${props.title}` : props.item.usual ?? "");
  return (
    <div class="var">
      <div class="var__name">
        <span>{props.item.label}</span>
        <span class="var__state" data-state={where() ? "ok" : props.item.optional ? "optional" : "missing"}>{where() ? "✓ guardada" : props.item.optional ? "opcional" : "falta"}</span>
      </div>
      <div class="var__write">
        <input type={props.item.secret ? "password" : "text"} autocomplete="off" spellcheck={false} aria-label={props.item.label} placeholder={where() ? "pega otra para cambiarla" : ask()} value={value()} onInput={(e) => { setValue(e.currentTarget.value); setError(""); }} onPaste={(e) => { e.preventDefault(); void save(e.clipboardData?.getData("text/plain") ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(value()); }} />
        <Show when={value()}><button type="button" onClick={() => void save(value())}>Guardar</button></Show>
        <Show when={!value() && !where() && props.item.usual}><button type="button" onClick={() => void save(props.item.usual!)}>Usar {props.item.usual}</button></Show>
        <Show when={!value() && !where() && props.item.secret}><a href={props.keys} target="_blank" rel="noreferrer">Consigue una</a></Show>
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
      <div class="sheet connections" role="dialog" aria-label="Conexiones" onClick={(e) => e.stopPropagation()}>
        <h2>Conexiones</h2>
        <For each={shown().map((p) => p.id)}>
          {(id) => (
            <section>
              <h3><Mark id={id} />{providerOf(id).title}</h3>
              <Show when={id === "claude"}><p class="help">Ya funciona con tu sesión de Claude Code. Solo pega una clave si quieres pagar por uso.</p></Show>
              <Show when={providerOf(id).env.length === 0}><p class="help">No necesita nada{id === "ollama" ? ": ten Ollama encendido" : ""}.</p></Show>
              <For each={providerOf(id).env}>{(item) => <Row item={item} title={providerOf(id).title} keys={providerOf(id).keys} />}</For>
            </section>
          )}
        </For>
        <details class="help"><summary>Dónde se guardan</summary>En {keychain() ? "el llavero de tu sistema" : <code>{envState().file || ".env"}</code>}, solo en tu equipo, con los nombres {shown().flatMap((p) => p.env.map((v) => v.name)).join(", ") || "que hagan falta"}. La pantalla no vuelve a ver los valores.</details>
        <footer>
          <Show when={!all()}><button type="button" class="top__button" onClick={() => setAll(true)}>Ver todos los proveedores</button></Show>
          <button type="button" class="top__run" onClick={hideConnections}>Listo</button>
        </footer>
      </div>
    </div>
  );
}
