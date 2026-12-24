import { For, Show, createMemo, createSignal } from "solid-js";
import { dragAgent } from "../../actions/pointer";
import { choose } from "../../actions/steps";
import { KIND, presets } from "../../core/presets";
import { type Model, PROVIDERS, type ProviderId, providerOf, oneEach } from "../../core/providers";
import { coaching, found as here } from "../guide/lessons";
import { OtherModel } from "../providers/Models";
import { missingFor } from "../../state/env";
import { type Palette, setPalette } from "../../state/ui";
import { Mark } from "../../ui/Mark";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

type Row = { key: string; group: "agent" | "role" | "flow"; title: string; provider?: ProviderId; models: Model[] };

const ROLES = ["review", "summary", "plan"];

export function PaletteBox(props: { spot: Palette }) {
  const [query, setQuery] = createSignal("");
  const [active, setActive] = createSignal(0);
  const [pick, setPick] = createSignal(0);
  const found = createMemo((): Row[] => {
    const words = query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const q = words.join(" ");
    const agents = PROVIDERS.flatMap((p): Row[] => {
      const row: Row = { key: `ai-${p.id}`, group: "agent", title: tr("agent-named", { who: p.title }), provider: p.id, models: oneEach(p.models) };
      if (!q || `${row.title} ${p.hint}`.toLowerCase().includes(q)) return [row];
      const matching = p.models.filter((m) => words.every((w) => `${p.title} ${m.id} ${m.short}`.toLowerCase().includes(w)));
      if (matching.length) return [{ ...row, models: matching }];
      // "openrouter llama-70b": the second word is a model nobody listed
      return words.length === 2 && p.title.toLowerCase().startsWith(words[0]!) ? [{ ...row, models: [{ id: words[1]!, short: words[1]!, get label() { return tr("yours"); } }] }] : [];
    });
    const rest = presets().filter((p) => !p.key.startsWith("ai-") && (q ? `${p.title} ${p.hint}`.toLowerCase().includes(q) : p.kind !== "check" && !ROLES.includes(p.key)));
    return [...agents, ...rest.map((p): Row => ({ key: p.key, group: p.kind === "agent" ? "role" : "flow", title: p.title, models: [] }))];
  });
  const add = (row: Row, model?: string) => choose(row.key, props.spot, model ? { model } : {});
  const move = (to: number) => { if (to !== active()) { setActive(to); setPick(0); } };
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    const row = found()[active()];
    const n = found().length || 1;
    const step = (by: number) => { e.preventDefault(); move((active() + by + n) % n); };
    if (e.key === "Escape") setPalette(null);
    else if (e.key === "ArrowDown") step(row?.group === "agent" ? 2 : 1);
    else if (e.key === "ArrowUp") step(row?.group === "agent" ? -2 : -1);
    else if (e.key === "ArrowRight" && !query()) step(1);
    else if (e.key === "ArrowLeft" && !query()) step(-1);
    else if (e.key === "Tab" && row && row.models.length > 1) { e.preventDefault(); setPick((pick() + (e.shiftKey ? row.models.length - 1 : 1)) % row.models.length); }
    else if (e.key === "Enter") { e.preventDefault(); if (row) add(row, row.models[pick()]?.id); }
  };
  const left = Math.max(12, Math.min(props.spot.screen.x, window.innerWidth - 492));
  const top = Math.max(64, Math.min(props.spot.screen.y - 40, window.innerHeight - 560));
  const of = (group: Row["group"]) => found().filter((r) => r.group === group);
  const index = (row: Row) => found().findIndex((r) => r.key === row.key);
  const icon = (k: string) => { const p = presets().find((x) => x.key === k)!; return p.icon ?? KIND[p.kind].icon; };
  /** The agent whose models are shown: the one in view, or the first. */
  const shown = createMemo(() => { const row = found()[active()]; return row?.group === "agent" ? row : of("agent")[0]; });
  return (
    <div class="palette" role="dialog" aria-label={tr("add-a-step")} style={{ left: `${left}px`, top: `${top}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <Layer close={() => setPalette(null)} modal />
      <input class="palette__search" placeholder={tr("what-next")} ref={(el) => queueMicrotask(() => el.focus())} onInput={(e) => { setQuery(e.currentTarget.value); setActive(0); setPick(0); }} onKeyDown={key} />
      <Show when={of("agent").length > 0}>
        <p class="palette__group">{tr("who-does")}<small>{tr("drag-to-change")}</small></p>
        <div class="agents">
          <For each={of("agent")}>
            {(row) => {
              const p = providerOf(row.provider!);
              return (
                <button type="button" tabindex="-1" class="agentcard" data-provider={p.id} data-active={shown()?.key === row.key ? "" : undefined} style={{ "--mark": p.color }} onPointerMove={() => move(index(row))} onPointerDown={(e) => dragAgent(e, p.id)} onClick={() => add(row, row.models[0]?.id)}>
                  <Mark id={p.id} />
                  <span><b>{row.title}</b><small>{p.hint}</small><Show when={coaching() && here().includes(p.id)}><em data-here="">{tr("found-here")}</em></Show></span>
                  <Show when={!p.local && missingFor(p.id).length > 0}><em title={tr("missing-key")}>{tr("key-tag")}</em></Show>
                </button>
              );
            }}
          </For>
        </div>
        <Show when={shown()}>
          {(row) => (
            <div class="with" style={{ "--mark": providerOf(row().provider!).color }}>
              <For each={row().models}>{(m, i) => <button type="button" tabindex="-1" data-model={m.id} data-on={pick() === i() ? "" : undefined} onClick={() => add(row(), m.id)}><b>{m.level ? m.short : m.label}</b><small>{m.level ?? m.short}</small></button>}</For>
              <OtherModel provider={row().provider!} onPick={(model) => add(row(), model)} />
            </div>
          )}
        </Show>
      </Show>
      <For each={of("role")}>{(row) => <button type="button" tabindex="-1" class="role" data-active={active() === index(row) ? "" : undefined} onClick={() => add(row)}>{row.title}</button>}</For>
      <Show when={of("flow").length > 0}>
        <p class="palette__group">{tr("how-continues")}</p>
        <div class="steps">
          <For each={of("flow")}>{(row) => <button type="button" tabindex="-1" data-kind={presets().find((p) => p.key === row.key)!.kind} data-active={active() === index(row) ? "" : undefined} onPointerMove={() => move(index(row))} onClick={() => add(row)}><span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={icon(row.key)} /></svg></span>{row.title}</button>}</For>
        </div>
      </Show>
      <Show when={found().length === 0}><p class="palette__none">{tr("nothing-named")}</p></Show>
    </div>
  );
}
