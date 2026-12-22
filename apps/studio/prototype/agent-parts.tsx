// The pieces that say which agent a node is: its drawing and colour, its models and its key.

import { createSignal, For, Show } from "solid-js";
import { envState, saveEnv } from "./env";
import { providerOf, type ProviderId } from "./providers";

export function Mark(props: { id: ProviderId }) {
  return (
    <span class="mark" style={{ "--mark": providerOf(props.id).color }} title={providerOf(props.id).title} aria-hidden="true">
      <svg viewBox="0 0 24 24"><path d={providerOf(props.id).glyph} /></svg>
    </span>
  );
}

/** The models as buttons side by side: one click to switch. */
export function Models(props: { provider: ProviderId; model: string; onPick: (model: string) => void }) {
  const p = () => providerOf(props.provider);
  const known = () => p().models.some((m) => m.id === props.model);
  return (
    <div class="models" role="radiogroup" aria-label="Modelo">
      <For each={p().models}>{(m) => <button type="button" role="radio" title={m.label} aria-checked={props.model === m.id ? "true" : "false"} onClick={() => props.onPick(m.id)}>{m.short}</button>}</For>
      <Show when={!known() && props.provider !== "custom"}><button type="button" role="radio" aria-checked="true">{props.model}</button></Show>
      {/* a server of one's own has model names nobody can guess */}
      <Show when={props.provider === "custom"}><input class="mono" aria-label="Nombre del modelo en tu servidor" value={props.model} onChange={(e) => { const v = e.currentTarget.value.trim().replace(/["\\]/g, ""); if (v) props.onPick(v); }} /></Show>
    </div>
  );
}

/** Paste the key where it is missed; it is saved on the spot. */
export function KeyPaste(props: { id: ProviderId }) {
  const [error, setError] = createSignal("");
  const [saved, setSaved] = createSignal(false);
  const need = () => providerOf(props.id).env.find((v) => v.secret && !v.optional && !envState().set[v.name]);
  const save = async (value: string) => { const name = need()?.name; if (!name || !value.trim()) return; const problem = await saveEnv(name, value.trim()); setError(problem); setSaved(!problem); };
  return (
    <>
      <Show when={need()}>
        <div class="paste">
          <input type="password" autocomplete="off" placeholder={`Pega tu clave de ${providerOf(props.id).title}`} aria-label={`Clave de ${providerOf(props.id).title}`} onPaste={(e) => { e.preventDefault(); void save(e.clipboardData?.getData("text/plain") ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(e.currentTarget.value); }} />
          <a href={providerOf(props.id).keys} target="_blank" rel="noreferrer">Consigue una</a>
          <Show when={error()}><p class="help help--warn">{error()}</p></Show>
        </div>
      </Show>
      <Show when={saved() && !need()}><p class="paste__ok">✓ Clave guardada (sin comprobar)</p></Show>
    </>
  );
}
