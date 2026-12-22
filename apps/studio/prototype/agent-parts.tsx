// The pieces that say which agent a node is: its drawing and colour, its models and its key.

import { createSignal, For, Show } from "solid-js";
import { envState, saveEnv } from "./env";
import { LOGOS } from "./logos";
import { providerOf, type ProviderId } from "./providers";

export function Mark(props: { id: ProviderId }) {
  return (
    <span class="mark" data-provider={props.id} style={{ "--mark": providerOf(props.id).color }} title={providerOf(props.id).title} aria-hidden="true">
      <svg viewBox="0 0 24 24" data-logo={LOGOS[props.id] ? "" : undefined}><path d={LOGOS[props.id] ?? providerOf(props.id).glyph} fill-rule="evenodd" /></svg>
    </span>
  );
}

/** Any model by its name, for the ones nobody listed. */
export function OtherModel(props: { provider: ProviderId; onPick: (model: string) => void }) {
  const [typing, setTyping] = createSignal(false);
  const send = (raw: string) => { const v = raw.trim().replace(/["\\\s]/g, ""); setTyping(false); if (v) props.onPick(v); };
  return (
    <Show when={typing()} fallback={<button type="button" class="other" onClick={() => setTyping(true)}><b>Otro…</b><small>el que quieras</small></button>}>
      <input class="other__name mono" aria-label={`Nombre del modelo de ${providerOf(props.provider).title}`} placeholder="nombre del modelo ↵" ref={(el) => queueMicrotask(() => el.focus())} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") send(e.currentTarget.value); else if (e.key === "Escape") setTyping(false); }} onBlur={(e) => { if (!e.currentTarget.value.trim()) setTyping(false); }} />
    </Show>
  );
}

/** The models as buttons side by side: one click to switch. */
export function Models(props: { provider: ProviderId; model: string; onPick: (model: string) => void }) {
  const p = () => providerOf(props.provider);
  const known = () => p().models.some((m) => m.id === props.model);
  return (
    <div class="models" role="radiogroup" aria-label="Modelo">
      <For each={p().models}>{(m) => <button type="button" role="radio" aria-checked={props.model === m.id ? "true" : "false"} onClick={() => props.onPick(m.id)}><b>{m.label}</b><small>{m.short}</small></button>}</For>
      <Show when={!known()}><button type="button" role="radio" aria-checked="true"><b>el tuyo</b><small>{props.model}</small></button></Show>
      <OtherModel provider={props.provider} onPick={props.onPick} />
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
          <input type="password" autocomplete="off" placeholder={props.id === "custom" ? "Pega la clave de tu servidor" : `Pega tu clave de ${providerOf(props.id).title}`} aria-label={`Clave de ${providerOf(props.id).title}`} onPaste={(e) => { e.preventDefault(); void save(e.clipboardData?.getData("text/plain") ?? ""); }} onKeyDown={(e) => { if (e.key === "Enter") void save(e.currentTarget.value); }} />
          <a href={providerOf(props.id).keys} target="_blank" rel="noreferrer">Consigue una</a>
          <Show when={error()}><p class="help help--warn">{error()}</p></Show>
        </div>
      </Show>
      <Show when={saved() && !need()}><p class="paste__ok">✓ Clave guardada (sin comprobar)</p></Show>
    </>
  );
}
