// The pieces that say which agent a node is: its mark, the tiles to add one and the model on its chip.

import { createSignal, For, Show } from "solid-js";
import { envState, missingFor, saveEnv } from "./env";
import { PROVIDERS, providerOf, type ProviderId } from "./providers";

export function Mark(props: { id: ProviderId }) {
  return <span class="mark" style={{ "--mark": providerOf(props.id).color }} aria-hidden="true">{providerOf(props.id).mark}</span>;
}
export const AGENT_GROUPS = [
  { title: "En tu equipo", note: "Anthropic puede cambiar archivos", ids: PROVIDERS.filter((p) => p.local).map((p) => p.id) },
  { title: "Por internet", note: "solo responden", ids: PROVIDERS.filter((p) => !p.local).map((p) => p.id) },
];
/** A dot that says whether this kind of agent can run right now. */
export const Ready = (props: { id: ProviderId }) => <Show when={providerOf(props.id).env.some((v) => !v.optional)}><i class="ready" data-ok={missingFor(props.id).length === 0 ? "" : undefined} title={missingFor(props.id).length ? "Falta su clave" : "Lista"} /></Show>;

/** The model, as a chip that opens its choices in place. */
export function ModelPicker(props: { provider: ProviderId; model: string; onPick: (model: string) => void }) {
  const [open, setOpen] = createSignal(false);
  const p = () => providerOf(props.provider);
  const pick = (model: string) => { if (model) props.onPick(model); setOpen(false); };
  return (
    <div class="model">
      <button type="button" class="model__chip" aria-expanded={open() ? "true" : "false"} title="Cambiar de modelo" onClick={() => setOpen(!open())}>{props.model}</button>
      <Show when={open()}>
        <div class="model__choices">
          <For each={p().models}>{(m) => <button type="button" aria-pressed={props.model === m.id ? "true" : "false"} onClick={() => pick(m.id)}><b>{m.label}</b><small>{m.id}</small></button>}</For>
          <input placeholder="otro modelo, y Enter" aria-label="Otro modelo" onKeyDown={(e) => { if (e.key === "Enter") pick(e.currentTarget.value.trim().replace(/["\\]/g, "")); }} />
        </div>
      </Show>
    </div>
  );
}

/** Paste the key where it is missed; it is saved on the spot. */
export function KeyPaste(props: { id: ProviderId }) {
  const [error, setError] = createSignal("");
  const need = () => providerOf(props.id).env.find((v) => v.secret && !v.optional && !envState().set[v.name]);
  const save = async (value: string) => { const name = need()?.name; if (name && value.trim()) setError(await saveEnv(name, value.trim())); };
  return (
    <Show when={need()}>
      <div class="paste">
        <span>Falta tu clave de {providerOf(props.id).title}</span>
        <input type="password" autocomplete="off" placeholder="pégala aquí" aria-label={`Clave de ${providerOf(props.id).title}`} onPaste={(e) => { e.preventDefault(); void save(e.clipboardData?.getData("text/plain") ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(e.currentTarget.value); }} />
        <a href={providerOf(props.id).keys} target="_blank" rel="noreferrer">Consigue una</a>
        <Show when={error()}><p class="help help--warn">{error()}</p></Show>
      </div>
    </Show>
  );
}
