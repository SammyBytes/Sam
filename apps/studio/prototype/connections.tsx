// "Conexiones": what each provider needs, what is already defined, and a place to write what is not.

import { createSignal, For, onSettled, Show } from "solid-js";
import { envState, loadEnv, saveEnv } from "./env";
import { PROVIDERS, providerOf, type ProviderId, type Var } from "./providers";

const [open, setOpen] = createSignal<{ only?: ProviderId } | null>(null);
export const connections = open;
export const showConnections = (only?: ProviderId) => setOpen({ only });
export const hideConnections = () => setOpen(null);

function Row(props: { item: Var }) {
  const [value, setValue] = createSignal("");
  const [error, setError] = createSignal("");
  const where = () => envState().set[props.item.name];
  const save = async (text: string) => {
    if (!text.trim()) return;
    const problem = await saveEnv(props.item.name, text.trim());
    setError(problem);
    if (!problem) setValue("");
  };
  return (
    <div class="var">
      <div class="var__name">
        <code>{props.item.name}</code>
        <span class="var__state" data-state={where() ? "ok" : props.item.optional ? "optional" : "missing"}>{where() === "file" ? "guardada en .env" : where() === "env" ? "en tu entorno" : props.item.optional ? "opcional" : "falta"}</span>
      </div>
      <small>{props.item.label}</small>
      <div class="var__write">
        <input type={props.item.secret ? "password" : "text"} autocomplete="off" spellcheck={false} aria-label={props.item.name} placeholder={where() ? "escribe para cambiarla" : props.item.usual ?? "pega el valor"} value={value()} onInput={(e) => { setValue(e.currentTarget.value); setError(""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(value()); }} />
        <Show when={!value() && !where() && props.item.usual} fallback={<button type="button" disabled={!value().trim()} onClick={() => void save(value())}>Guardar</button>}>
          <button type="button" onClick={() => void save(props.item.usual!)}>Usar el habitual</button>
        </Show>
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
        <p class="help">Sam lee estas variables al ejecutar. Lo que guardes aquí va a <code>{envState().file || ".env"}</code>, en tu equipo; la página nunca vuelve a ver los valores.</p>
        <For each={shown().map((p) => p.id)}>
          {(id) => (
            <section>
              <h3>{providerOf(id).title}</h3>
              <Show when={providerOf(id).env.length > 0} fallback={<p class="help">No necesita nada: usa la configuración de OpenCode.</p>}>
                <Show when={id === "claude"}><p class="help">No necesita nada si ya usas Claude Code con tu sesión. Con una clave, se cobra por uso.</p></Show>
                <For each={providerOf(id).env}>{(item) => <Row item={item} />}</For>
              </Show>
            </section>
          )}
        </For>
        <footer>
          <Show when={!all()}><button type="button" class="top__button" onClick={() => setAll(true)}>Ver todos los proveedores</button></Show>
          <button type="button" class="top__run" onClick={hideConnections}>Listo</button>
        </footer>
      </div>
    </div>
  );
}
