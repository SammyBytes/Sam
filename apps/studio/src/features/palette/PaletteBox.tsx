import { For, Show, createMemo, createSignal, onCleanup } from "solid-js";
import { dragAgent } from "../../actions/pointer";
import { choose } from "../../actions/steps";
import { KIND, presets } from "../../core/presets";
import { type Model, PROVIDERS, type ProviderId, providerOf, oneEach } from "../../core/providers";
import { coaching, found as here } from "../guide/lessons";
import { OtherModel } from "../providers/Models";
import { missingFor } from "../../state/env";
import { type Palette, setModelsOf, setPalette } from "../../state/ui";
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
  /** The agent whose models are on show, in place of the list: nothing grows and nothing follows the pointer. */
  const [inside, setInside] = createSignal<string | null>(null);
  const [filter, setFilter] = createSignal("");
  let search: HTMLInputElement | undefined;
  const opened = () => found().find((r) => r.key === inside()) ?? null;
  const models = createMemo(() => {
    const words = filter().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (opened()?.models ?? []).filter((m) => words.every((w) => `${m.id} ${m.short} ${m.label}`.toLowerCase().includes(w)));
  });
  const enter = (row: Row | null) => {
    setInside(row?.key ?? null);
    setModelsOf(row?.title ?? null);
    setFilter("");
    setPick(0);
    if (search) { search.value = row ? "" : query(); search.focus(); }
  };
  // told after the list is gone: a signal cannot be written while the list is being taken down
  onCleanup(() => queueMicrotask(() => setModelsOf(null)));
  const choice = (row: Row) => (row.models.length > 1 ? enter(row) : add(row, row.models[0]?.id));
  const key = (e: KeyboardEvent) => {
    e.stopPropagation();
    const row = found()[active()];
    const n = found().length || 1;
    const step = (by: number) => { e.preventDefault(); move((active() + by + n) % n); };
    const view = opened();
    if (view) {
      const many = models().length || 1;
      if (e.key === "Escape" || (e.key === "Backspace" && !filter())) { e.preventDefault(); enter(null); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setPick((pick() + (e.key === "ArrowDown" ? 1 : many - 1)) % many); }
      else if (e.key === "Enter") { e.preventDefault(); const m = models()[pick()]; if (m) add(view, m.id); }
      return;
    }
    if (e.key === "Escape") setPalette(null);
    else if (e.key === "ArrowDown") step(row?.group === "agent" ? 2 : 1);
    else if (e.key === "ArrowUp") step(row?.group === "agent" ? -2 : -1);
    else if (e.key === "ArrowRight" && !query()) step(1);
    else if (e.key === "ArrowLeft" && !query()) step(-1);
    else if (e.key === "Tab" && row && row.models.length > 1) { e.preventDefault(); enter(row); }
    else if (e.key === "Enter") { e.preventDefault(); if (row) add(row, row.models[0]?.id); }
  };
  const left = Math.max(12, Math.min(props.spot.screen.x, window.innerWidth - 492));
  const top = Math.max(64, Math.min(props.spot.screen.y - 40, window.innerHeight - 560));
  const of = (group: Row["group"]) => found().filter((r) => r.group === group);
  const index = (row: Row) => found().findIndex((r) => r.key === row.key);
  const icon = (k: string) => { const p = presets().find((x) => x.key === k)!; return p.icon ?? KIND[p.kind].icon; };
  return (
    <div class="palette" role="dialog" aria-label={tr("add-a-step")} style={{ left: `${left}px`, top: `${top}px` }} onPointerDown={(e) => e.stopPropagation()}>
      <Layer close={() => setPalette(null)} modal />
      <input class="palette__search" placeholder={opened() ? tr("search-models") : tr("what-next")} ref={(el) => { search = el; queueMicrotask(() => el.focus()); }} onInput={(e) => { if (opened()) { setFilter(e.currentTarget.value); setPick(0); } else { setQuery(e.currentTarget.value); setActive(0); setPick(0); } }} onKeyDown={key} />
      <Show when={opened()}>
        {(row) => {
          const p = () => providerOf(row().provider!);
          return (
            <div class="pick" style={{ "--mark": p().color }}>
              <header>
                <button type="button" class="pick__back" onClick={() => enter(null)}>← {tr("back-to-agents")}</button>
                <Mark id={p().id} /><b>{row().title}</b>
              </header>
              <div class="pick__list" role="listbox" aria-label={tr("model")}>
                <For each={models()}>{(m, i) => <button type="button" tabindex="-1" role="option" aria-selected={pick() === i() ? "true" : "false"} data-model={m.id} data-on={pick() === i() ? "" : undefined} onPointerMove={() => setPick(i())} onClick={() => add(row(), m.id)}><b>{m.level ? m.short : m.label}</b><small>{m.level ?? m.short}</small></button>}</For>
                <Show when={models().length === 0}><p class="palette__none">{tr("nothing-named")}</p></Show>
              </div>
              <OtherModel provider={p().id} onPick={(model) => add(row(), model)} />
            </div>
          );
        }}
      </Show>
      <Show when={!opened()}>
      <Show when={of("agent").length > 0}>
        <p class="palette__group">{tr("who-does")}<small>{tr("drag-to-change")}</small></p>
        <div class="agents">
          <For each={of("agent")}>
            {(row) => {
              const p = providerOf(row.provider!);
              return (
                <button type="button" tabindex="-1" class="agentcard" data-provider={p.id} data-active={active() === index(row) ? "" : undefined} style={{ "--mark": p.color }} onPointerMove={() => move(index(row))} onPointerDown={(e) => dragAgent(e, p.id)} onClick={() => choice(row)}>
                  <Mark id={p.id} />
                  <span><b>{row.title}</b><small>{p.hint}</small><Show when={coaching() && here().includes(p.id)}><em data-here="">{tr("found-here")}</em></Show></span>
                  <Show when={!p.local && missingFor(p.id).length > 0}><em title={tr("missing-key")}>{tr("key-tag")}</em></Show>
                </button>
              );
            }}
          </For>
        </div>
        </Show>
      <For each={of("role")}>{(row) => <button type="button" tabindex="-1" class="role" data-active={active() === index(row) ? "" : undefined} onClick={() => add(row)}>{row.title}</button>}</For>
      <Show when={of("flow").length > 0}>
        <p class="palette__group">{tr("how-continues")}</p>
        <div class="steps">
          <For each={of("flow")}>{(row) => <button type="button" tabindex="-1" data-kind={presets().find((p) => p.key === row.key)!.kind} data-active={active() === index(row) ? "" : undefined} onPointerMove={() => move(index(row))} onClick={() => add(row)}><span class="card__icon"><svg class="icon" viewBox="0 0 24 24"><path d={icon(row.key)} /></svg></span>{row.title}</button>}</For>
        </div>
      </Show>
      <Show when={found().length === 0}><p class="palette__none">{tr("nothing-named")}</p></Show>
      </Show>
    </div>
  );
}
