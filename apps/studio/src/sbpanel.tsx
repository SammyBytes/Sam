// The panel that edits a step of a hand-written `.sb`: the project editor's own controls, in a page of their own so
// their styles and state stay apart from the drawing. The window around it says what to show and keeps the changes.

import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./tokens/tokens.css";
import "./styles/theme.css";
import "./styles/base.css";
import "./styles/canvas.css";
import "./styles/inspector.css";
import "./styles/providers.css";
import "./styles/sbpanel.css";
import { render } from "@solidjs/web";
import { For, Show, createSignal, untrack } from "solid-js";
import { PROVIDERS, providerOf, useInstalled, type ProviderId } from "./core/providers";
import type { Field, Name } from "./core/sbview/edit";
import { Editor } from "./features/editor/PromptEditor";
import { CommandSection, QuestionSection } from "./features/inspector/fields";
import { Models } from "./features/providers/Models";
import { tr } from "./i18n";
import { runner } from "./state/runner";
import { Mark } from "./ui/Mark";

export type Shown = {
  title: string;
  kind: "agent" | "check" | "approve";
  runner?: string;
  fields: Field[];
  /** How many steps of the flow use the same declaration. */
  uses: number;
  /** What the file says that this panel does not change. */
  rest: { label: string; value: string }[];
};
export type Panel = { show: (shown: Shown, change: (name: Name, value: string | number | null) => void, close: () => void) => void };

declare global {
  interface Window { sbPanel?: Panel }
}

const NUMBERS: Record<string, string> = { max_turns: "sbp-turns", timeout: "sbp-seconds", token_limit: "sbp-tokens", max_budget_usd: "budget-label" };

const [shown, setShown] = createSignal<{ step: Shown; change: (name: Name, value: string | number | null) => void; close: () => void } | null>(null);

/** One field with the control the project editor uses for it; a locked one only says why. */
function Control(props: { field: Field; runner?: string; change: (name: Name, value: string | number | null) => void }) {
  const field = untrack(() => props.field);
  const [value, setValue] = createSignal(field.value);
  const set = (next: string | number | null) => { setValue(() => next); props.change(field.name, next); };
  const known = () => PROVIDERS.some((p) => p.id === props.runner);
  if (field.locked) return <section><h3>{field.name}</h3><p class="help">{tr("sbp-locked", { how: field.locked })}</p></section>;
  if (field.name === "system_prompt") return <section class="does"><h3>{tr("prompt-label")}</h3><Editor value={String(value() ?? "")} data={[]} onChange={set} /></section>;
  if (field.name === "run") return <CommandSection value={String(value() ?? "")} onInput={set} />;
  if (field.name === "message") return <QuestionSection value={String(value() ?? "")} onInput={set} />;
  if (field.name === "model") {
    return (
      <section class="who" style={{ "--mark": providerOf(props.runner as ProviderId).color }}>
        <h3>{tr("model")}</h3>
        <Show when={known()} fallback={<input class="mono" aria-label={tr("model")} value={String(value() ?? "")} onInput={(e) => set(e.currentTarget.value || null)} />}>
          <Models provider={props.runner as ProviderId} model={String(value() ?? "")} onPick={set} />
        </Show>
      </section>
    );
  }
  return (
    <section class="limit">
      <label>{tr(NUMBERS[field.name]!)}<input type="number" min="0" step={field.name === "max_budget_usd" ? "0.05" : "1"} value={value() ?? ""} onInput={(e) => set(Number(e.currentTarget.value) > 0 ? Number(e.currentTarget.value) : null)} /></label>
    </section>
  );
}

function App() {
  return (
    <Show when={shown()} keyed>
      {(now) => (
        <aside class="bench bench--side" aria-label={now.step.title} data-kind={now.step.kind}>
          <header class="bench__head">
            <Show when={now.step.kind === "agent" && PROVIDERS.some((p) => p.id === now.step.runner)}><Mark id={now.step.runner as ProviderId} /></Show>
            <b class="sbp__name">{now.step.title}</b>
            <span class="bench__space" />
            <button type="button" class="bench__close" onClick={now.close}>{tr("done")}</button>
          </header>
          <div class="bench__body">
            <Show when={now.step.uses > 1}><p class="help sbp__note">{tr("sbp-shared", { count: now.step.uses })}</p></Show>
            {/* who does it and what it does first, then what bounds it */}
            <For each={now.step.fields}>{(field) => <Control field={field} runner={now.step.runner} change={now.change} />}</For>
            <Show when={now.step.rest.length}>
              <section><h3>{tr("sbp-rest")}</h3><dl class="sbp__rest"><For each={now.step.rest}>{(d) => <div><dt>{d.label}</dt><dd>{d.value}</dd></div>}</For></dl></section>
            </Show>
          </div>
        </aside>
      )}
    </Show>
  );
}

// the models really there, before anything offers one
void runner()?.models().then(useInstalled);
render(() => <App />, document.getElementById("root")!);
window.sbPanel = { show: (step, change, close) => setShown({ step, change, close }) };
window.dispatchEvent(new Event("sbpanel-ready"));
