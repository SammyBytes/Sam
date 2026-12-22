import { For, Show, createSignal } from "solid-js";
import { type ProviderId, providerOf } from "../../core/providers";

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
