// How much the agent may spend, and what happens when it is used up. Always the person's choice, and said in full.

import { For, Show } from "solid-js";
import { standInOf, standInsFor } from "../../../core/limits";
import { providerOf } from "../../../core/providers";
import { shortTokens } from "../../../core/events";
import { tr } from "../../../i18n";
import { Mark } from "../../../ui/Mark";
import { Models } from "../../providers/Models";
import { useStep, type Can } from "../shared";
import type { JSX } from "@solidjs/web";

const thousands = (value: string): number | undefined => (Number(value) > 0 ? Math.round(Number(value) * 1000) : undefined);
const shown = (tokens?: number): string => (tokens ? String(tokens / 1000) : "");

export function LimitSection(props: { id: string; can?: Can; more?: JSX.Element }) {
  const { step, set } = useStep(() => props.id);
  const next = () => step().standIn;
  const mode = () => (next() ? "handover" : step().atLimit === "warn" ? "warn" : "stop");
  const change = (fields: Partial<NonNullable<ReturnType<typeof next>>>) => set({ standIn: { ...next()!, ...fields } }, "stand-in");
  const handOver = () => {
    const to = standInsFor(step()).find((p) => p !== step().provider) ?? step().provider;
    set({ atLimit: undefined, standIn: { provider: to, model: providerOf(to).models[0]!.id, limit: step().tokenLimit! } });
  };
  return (
    <section class="limit">
      <h3>{tr("limit-title")}</h3>
      <label>{tr("limit-label")}<input type="number" min="1" step="10" disabled={Boolean(props.can && !props.can.has("limit"))} placeholder={tr("token-limit-none")} value={shown(step().tokenLimit)} onChange={(e) => { const tokenLimit = thousands(e.currentTarget.value); set(tokenLimit ? { tokenLimit } : { tokenLimit: undefined, atLimit: undefined, standIn: undefined }, "limit"); }} /></label>
      <Show when={step().tokenLimit && !props.can}>
        <div class="seg" role="group" aria-label={tr("at-limit")}>
          <button type="button" aria-pressed={mode() === "stop" ? "true" : "false"} onClick={() => set({ atLimit: undefined, standIn: undefined })}>{tr("at-stop")}</button>
          <button type="button" aria-pressed={mode() === "warn" ? "true" : "false"} onClick={() => set({ atLimit: "warn", standIn: undefined })}>{tr("at-warn")}</button>
          <button type="button" aria-pressed={mode() === "handover" ? "true" : "false"} onClick={handOver}>{tr("at-handover")}</button>
        </div>
        <Show when={mode() !== "handover"}><p class="help">{tr(mode() === "warn" ? "at-warn-note" : "at-stop-note", { n: shortTokens(step().tokenLimit!) })}</p></Show>
        <Show when={next()}>
          <div class="limit__next">
            <div class="limit__who" role="radiogroup" aria-label={tr("at-handover")}>
              <For each={standInsFor(step())}>{(p) => <button type="button" role="radio" title={providerOf(p).title} aria-label={providerOf(p).title} aria-checked={next()!.provider === p ? "true" : "false"} onClick={() => change({ provider: p, model: providerOf(p).models[0]!.id })}><Mark id={p} /></button>}</For>
            </div>
            <Show when={standInOf(step())} fallback={<p class="help">{tr("pick-stand-in")}</p>}>
              <Models provider={next()!.provider} model={next()!.model} onPick={(model) => change({ model })} />
              <label>{tr("stand-in-limit")}<input type="number" min="1" step="10" value={shown(next()!.limit)} onChange={(e) => change({ limit: thousands(e.currentTarget.value) ?? next()!.limit })} /></label>
              <div class="seg" role="group" aria-label={tr("stand-in-end")}>
                <button type="button" aria-pressed={next()!.atLimit === "warn" ? "false" : "true"} onClick={() => change({ atLimit: undefined })}>{tr("at-stop")}</button>
                <button type="button" aria-pressed={next()!.atLimit === "warn" ? "true" : "false"} onClick={() => change({ atLimit: "warn" })}>{tr("at-warn")}</button>
              </div>
              <p class="help">{tr(next()!.atLimit === "warn" ? "handover-warn-note" : "handover-stop-note", { who: providerOf(next()!.provider).title, n: shortTokens(step().tokenLimit!), m: shortTokens(next()!.limit) })}</p>
            </Show>
          </div>
        </Show>
      </Show>
      {props.more}
    </section>
  );
}
