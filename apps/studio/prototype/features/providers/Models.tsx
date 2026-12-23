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

/** The models as buttons side by side: one click to switch. A long list, as a tool with many has, goes in a drop-down. */
export function Models(props: { provider: ProviderId; model: string; onPick: (model: string) => void }) {
  const p = () => providerOf(props.provider);
  const known = () => p().models.some((m) => m.id === props.model);
  /** By where they come from: `opencode-go/…`, `ollama/…`. */
  const groups = () => [...new Set(p().models.map((m) => (m.id.includes("/") ? m.id.split("/")[0]! : "")))];
  const inGroup = (group: string) => p().models.filter((m) => (m.id.includes("/") ? m.id.split("/")[0] : "") === group);
  const option = (m: { id: string; label: string; short: string }) => <option value={m.id} selected={props.model === m.id}>{m.id === "default" ? m.label : m.short}</option>;
  return (
    <div class="models" role="radiogroup" aria-label="Modelo">
      <Show
        when={p().models.length > 4}
        fallback={
          <>
            <For each={p().models}>{(m) => <button type="button" role="radio" aria-checked={props.model === m.id ? "true" : "false"} onClick={() => props.onPick(m.id)}><b>{m.label}</b><small>{m.short}</small></button>}</For>
            <Show when={!known()}><button type="button" role="radio" aria-checked="true"><b>el tuyo</b><small>{props.model}</small></button></Show>
          </>
        }
      >
        <select class="models__list" aria-label="Modelo" onChange={(e) => props.onPick(e.currentTarget.value)}>
          <Show when={!known()}><option value={props.model} selected>{props.model} (no está)</option></Show>
          <For each={groups()}>{(group) => (group ? <optgroup label={group}><For each={inGroup(group)}>{option}</For></optgroup> : <For each={inGroup(group)}>{option}</For>)}</For>
        </select>
      </Show>
      <OtherModel provider={props.provider} onPick={props.onPick} />
    </div>
  );
}
