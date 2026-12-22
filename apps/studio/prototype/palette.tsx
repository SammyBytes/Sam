// The menu that adds a step: one row per kind of agent, with its models ready to click, and the ways of going on.

import { createMemo, createSignal, For, Show } from "solid-js";
import { choose, dragAgent, type Palette, setPalette } from "./actions";
import { Mark } from "./agent-parts";
import { missingFor } from "./env";
import { KIND, presets } from "./model";
import { PROVIDERS, type ProviderId } from "./providers";

type Row = { key: string; group: "agent" | "role" | "flow"; title: string; provider?: ProviderId; models: { id: string; short: string }[] };
const ROLES = ["review", "summary", "plan"];

export function PaletteBox(props: { spot: Palette }) {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const [pick, setPick] = createSignal(0);
  const found = createMemo((): Row[] => {
    const words = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const q = words.join(" ");
    const agents = PROVIDERS.flatMap((p): Row[] => {
      const row: Row = { key: `ai-${p.id}`, group: "agent", title: p.title, provider: p.id, models: p.models };
      if (!q || `${p.title} ${p.hint}`.toLowerCase().includes(q)) return [row];
      const matching = p.models.filter((m) => words.every((w) => `${p.title} ${m.id} ${m.short}`.toLowerCase().includes(w)));
      if (matching.length) return [{ ...row, models: matching }];
      // "openrouter llama-70b": the second word is a model nobody listed
      return words.length === 2 && p.title.toLowerCase().startsWith(words[0]!) ? [{ ...row, models: [{ id: words[1]!, short: words[1]! }] }] : [];
    });
    const rest = presets().filter((p) => !p.key.startsWith("ai-") && (q ? `${p.title} ${p.hint}`.toLowerCase().includes(q) : p.kind !== "check" && !ROLES.includes(p.key)));
    return [...agents, ...rest.map((p): Row => ({ key: p.key, group: p.kind === "agent" ? "role" : "flow", title: p.title, models: [] }))];
  });
  const run = (row: Row, model?: string) => choose(row.key, props.spot, model ? { model } : {});
  const move = (to: number) => { setActive(to); setPick(0); };
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    const row = found()[active()];
    const n = found().length || 1;
    if (e.key === "Escape") setPalette(null);
    else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move((active() + (e.key === "ArrowDown" ? 1 : n - 1)) % n); }
    else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && row && row.models.length > 1) { e.preventDefault(); setPick((pick() + (e.key === "ArrowRight" ? 1 : row.models.length - 1)) % row.models.length); }
    else if (e.key === "Enter") { e.preventDefault(); if (row) run(row, row.models[pick()]?.id); }
  };
  const left = Math.max(12, Math.min(props.spot.screen.x, window.innerWidth - 472));
  const top = Math.max(64, Math.min(props.spot.screen.y - 40, window.innerHeight - 470));
  const of = (group: Row["group"]) => found().filter((r) => r.group === group);
  const index = (row: Row) => found().findIndex((r) => r.key === row.key);
  const icon = (k: string) => { const p = presets().find((x) => x.key === k)!; return p.icon ?? KIND[p.kind].icon; };
  return (
    <div class="palette" role="dialog" aria-label="Añadir un paso" style={{ left: `${left}px`, top: `${top}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <input class="palette__search" placeholder="¿Qué pasa después?" ref={(el) => queueMicrotask(() => el.focus())} onInput={(e) => { setQuery(e.currentTarget.value); move(0); }} onKeyDown={key} />
      <Show when={of("agent").length > 0}>
        <p class="palette__group">Agentes</p>
        <For each={of("agent")}>
          {(row) => (
            <div class="tile" data-active={active() === index(row) ? "" : undefined} style={{ "--mark": PROVIDERS.find((p) => p.id === row.provider)!.color }} onPointerEnter={() => move(index(row))} onPointerDown={(e) => dragAgent(e, row.provider!)}>
              <button type="button" tabindex="-1" class="tile__name" onClick={() => run(row, row.models[0]?.id)}><Mark id={row.provider!} /><b>{row.title}</b>
                <small>{PROVIDERS.find((p) => p.id === row.provider)!.local ? "en tu equipo" : missingFor(row.provider!).length ? "falta clave" : row.provider === "ollama" ? "sin clave" : ""}</small>
              </button>
              <span class="tile__models"><For each={row.models}>{(m, i) => <button type="button" tabindex="-1" data-on={active() === index(row) && pick() === i() ? "" : undefined} onClick={() => run(row, m.id)}>{m.short}</button>}</For></span>
            </div>
          )}
        </For>
      </Show>
      <For each={of("role")}>{(row) => <button type="button" tabindex="-1" class="tile tile--role" data-active={active() === index(row) ? "" : undefined} onClick={() => run(row)}>{row.title}</button>}</For>
      <Show when={of("flow").length > 0}>
        <p class="palette__group">Cómo sigue</p>
        <div class="steps">
          <For each={of("flow")}>{(row) => <button type="button" tabindex="-1" data-kind={presets().find((p) => p.key === row.key)!.kind} data-active={active() === index(row) ? "" : undefined} onPointerEnter={() => move(index(row))} onClick={() => run(row)}><span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={icon(row.key)} /></svg></span>{row.title}</button>}</For>
        </div>
      </Show>
      <Show when={found().length === 0}><p class="palette__none">Nada con ese nombre.</p></Show>
      <Show when={of("agent").length > 0}><p class="palette__tip">Arrastra un agente sobre otro para cambiar quién lo hace.</p></Show>
    </div>
  );
}
