// One step, as a person reads it: what it is, when it runs, what it is told and what it may do.
import { For, Show } from "solid-js";
import { type StepRun } from "../../core/sbview/live";
import { type Step } from "../../core/sbview/translate";
import { t } from "../i18n";
import { Mark, named } from "./marks";
import { lasted, money } from "./RunBar";

/** Settings with words of their own; the rest are shown as the file writes them. */
const LIMITS = ["model", "max_turns", "max_budget_usd", "timeout", "max_calls", "retries"];
const TOOLS = ["allowed_tools", "disallowed_tools"];
const TOLD = ["system_prompt", "system_prompt_file"];

const value = (step: Step, label: string) => step.details.find((d) => d.label === label)?.value;

const limit = (label: string, v: string) => {
  if (label === "max_budget_usd") return `$${v}`;
  if (label !== "timeout") return v;
  const seconds = Number(v.replace(/s$/, ""));
  return !Number.isFinite(seconds) ? v : seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`;
};

const list = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);

export function StepPanel(props: { step: Step; /** A run is on the drawing, and what it says of this step. */ run?: { said: StepRun | undefined; going: boolean }; before: Step[]; after: Step[]; pick: (step: Step) => void; close: () => void }) {
  const limits = () => props.step.details.filter((d) => LIMITS.includes(d.label));
  const tools = () => props.step.details.filter((d) => TOOLS.includes(d.label));
  const told = () => props.step.details.find((d) => TOLD.includes(d.label));
  const rest = () => props.step.details.filter((d) => ![...LIMITS, ...TOOLS, ...TOLD, "input", "answers", "on error", "runner", "provider"].includes(d.label));
  const kind = () => [t(`sb-kind-${props.step.kind}`), props.step.by].filter(Boolean).join(" · ");
  const neighbours = (title: string, steps: Step[]) => (
    <Show when={steps.length}>
      <section>
        <h3>{t(title)}</h3>
        <For each={steps.filter((s) => s.name)}>{(s) => <button type="button" class="sb-row" onClick={() => props.pick(s)}><span class="sb-row__mark"><Mark step={s} /></span><span><b>{named(s)}</b><small>{t(`sb-kind-${s.kind}`)}</small></span></button>}</For>
      </section>
    </Show>
  );
  return (
    <aside class="sb-panel" aria-label={named(props.step)}>
      <header>
        <span class="sb-panel__mark" data-kind={props.step.kind}><Mark step={props.step} /></span>
        <span class="sb-panel__name"><h2>{named(props.step)}</h2><small>{kind()}</small></span>
        <button type="button" class="sb-icon" aria-label={t("sb-close")} title={t("sb-close")} onClick={props.close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
      </header>
      <div class="sb-panel__body">
        <Show when={props.run}>
          <section class="sb-said" data-run={props.run!.said?.state}>
            <h3>{t("sb-this-run")}</h3>
            <Show when={props.run!.said} fallback={<p>{t(!["agent", "check", "approve"].includes(props.step.kind) ? "sb-run-silent" : props.run!.going ? "sb-state-waiting" : "sb-run-not-reached")}</p>}>
              <p><b>{t(`sb-state-${props.run!.said!.state}`)}</b>{[props.run!.said!.times > 1 ? t("sb-times", { count: props.run!.said!.times }) : "", props.run!.said!.ms ? lasted(props.run!.said!.ms) : "", props.run!.said!.cost ? money(props.run!.said!.cost) : ""].filter(Boolean).map((x) => ` · ${x}`).join("")}</p>
              <Show when={props.run!.said!.error}><p class="sb-bar__error">{props.run!.said!.error}</p></Show>
              <Show when={props.run!.said!.output !== undefined}><pre>{typeof props.run!.said!.output === "string" ? props.run!.said!.output as string : JSON.stringify(props.run!.said!.output, null, 2)}</pre></Show>
            </Show>
          </section>
        </Show>
        <Show when={props.step.when || value(props.step, "on error")}>
          <div class="sb-chips">
            <Show when={props.step.when}><span class="sb-chip sb-chip--when">{t("sb-only-if", { when: props.step.when! })}</span></Show>
            <Show when={value(props.step, "on error")}><span class="sb-chip">{t("sb-stops-if-fails")}</span></Show>
          </div>
        </Show>
        <Show when={value(props.step, "input")}><section><h3>{t("sb-d-input")}</h3><pre>{value(props.step, "input")}</pre></section></Show>
        <Show when={value(props.step, "answers")}><section><h3>{t("sb-d-answers")}</h3><div class="sb-chips"><For each={list(value(props.step, "answers")!)}>{(x) => <span class="sb-chip">{x}</span>}</For></div></section></Show>
        <Show when={told()} keyed>{(d) => <section><h3>{t(d.label === "system_prompt_file" ? "sb-instructions-file" : "sb-instructions")}</h3><pre class="sb-told">{d.value}</pre></section>}</Show>
        <Show when={limits().length}>
          <section><h3>{t("sb-limits")}</h3><dl class="sb-grid"><For each={limits()}>{(d) => <div><dt>{t(`sb-limit-${d.label}`)}</dt><dd>{limit(d.label, d.value)}</dd></div>}</For></dl></section>
        </Show>
        <For each={tools()}>{(d) => <section><h3>{t(d.label === "allowed_tools" ? "sb-may" : "sb-may-not")}</h3><div class="sb-chips" data-no={d.label === "disallowed_tools" ? "" : undefined}><For each={list(d.value)}>{(x) => <span class="sb-chip">{x}</span>}</For></div></section>}</For>
        <Show when={rest().length}>
          <details><summary>{t("sb-more")}</summary><dl class="sb-list"><For each={rest()}>{(d) => <div><dt>{d.label === "arguments" || d.label === "value" || d.label === "parameters" ? t(`sb-d-${d.label}`) : d.label}</dt><dd>{d.value}</dd></div>}</For></dl></details>
        </Show>
        {neighbours("sb-comes-from", props.before)}
        {neighbours("sb-goes-to", props.after)}
      </div>
    </aside>
  );
}
