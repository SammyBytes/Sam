// The panel of a step of a hand-written `.sb`: the project editor's own inspector, in a page of its own so its styles
// and state stay apart from the drawing. The window around it says what to show and keeps the changes.

import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./tokens/tokens.css";
import "./styles/theme.css";
import "./styles/base.css";
import "./styles/canvas.css";
import "./styles/inspector.css";
import "./styles/schema.css";
import "./styles/providers.css";
import "./styles/sbpanel.css";
import { render } from "@solidjs/web";
import { For, Show, createEffect, createSignal, untrack } from "solid-js";
import { emptyFlow } from "./core/presets";
import { PROVIDERS, providerOf, useInstalled, type ProviderId } from "./core/providers";
import { field } from "./core/schema";
import type { Name } from "./core/sbview/edit";
import { granted } from "./core/sbview/rights";
import { connect, wanted } from "./state/connect";
import { said as shaped } from "./core/sbview/shape";
import type { Panel, Ran, Sheet } from "./core/sbview/sheet";
import type { Flow, Step } from "./core/types";
import { MessageSection } from "./features/inspector/agent/MessageSection";
import { Inspector } from "./features/inspector/Inspector";
import { tr } from "./i18n";
import { loadEnv } from "./state/env";
import { runner } from "./state/runner";
import { flow, lend } from "./state/store";

declare global {
  interface Window { sbPanel?: Panel }
}

type Change = (name: Name, value: string | number | null) => void;
const message = (sheet: Sheet, change: Change) => sheet.message && <MessageSection message={sheet.message} change={(blocks) => change("input", JSON.stringify(blocks))} />;
type Given = { id: string; sheet: Sheet; change: Change; close: () => void };

const [given, setGiven] = createSignal<Given | null>(null);
const [ran, setRan] = createSignal<Ran | null>(null);

let shows = 0;
let lent: Flow = { ...emptyFlow(), name: "sb", links: [], edition: "2027" };

const KINDS: Record<string, Step["kind"]> = { agent: "agent", check: "check", approve: "approve", api: "api", start: "start" };
/** An agent names a `runner:` or a `provider` block. */
const known = (runner?: string, http?: boolean): ProviderId => PROVIDERS.find((p) => p.id === runner || (p.block && p.block === runner))?.id ?? (http ? "custom" : "claude");

/** The step as the editor keeps one, with what the file says of it. */
function step(id: string, sheet: Sheet): Step {
  const v = sheet.values;
  return {
    id, kind: KINDS[sheet.kind] ?? "end", name: sheet.name, x: 0, y: 0,
    prompt: v.prompt ?? "", provider: known(sheet.runner, Boolean(sheet.connect?.current)), model: v.model ?? "", budget: v.budget ?? 0, tokenLimit: v.tokenLimit ?? undefined,
    command: v.command ?? "", writes: v.writes, commands: v.commands, web: v.web,
    fields: sheet.shape?.fields ?? sheet.answers.map((a) => field(a.name, a.type, { list: a.list, options: a.options, private: a.private })),
    icon: "", memory: false, cond: { ref: "", op: "==", value: "" }, list: "", item: "", rounds: 1, result: "",
    ...(sheet.kind === "api" ? { api: { method: "GET", url: "" } } : {}),
  };
}

/** What the person changes in the panel, said to the window as the file names it. */
function watch(id: string, sheet: Sheet, change: Change): void {
  const http = (s: Step) => { const to = sheet.connect && wanted(s.provider, s.model); return to ? JSON.stringify(to) : null; };
  const first = step(id, sheet);
  const now = (s: Step): [Name, string | number | null][] => [
    ["connection", http(s)],
    [sheet.kind === "approve" ? "message" : "system_prompt", s.prompt || (sheet.values.prompt === null ? null : "")],
    ["model", sheet.connect && http(s) ? first.model || null : s.model || null],
    ["max_budget_usd", s.budget || null],
    ["token_limit", s.tokenLimit ?? null],
    ["run", s.command || null],
    ["answers", sheet.shape ? shaped(s.fields) : null],
    ["rights", sheet.can.includes("rights") ? granted({ writes: s.writes, commands: Boolean(s.commands), web: Boolean(s.web) }) : null],
  ];
  const said = new Map(untrack(() => now(first)));
  // an HTTP agent starts as its file has it, so only what is then chosen counts as a change
  if (sheet.connect?.current) said.set("connection", JSON.stringify(sheet.connect.current));
  createEffect(() => { const s = flow().steps[id]; return s ? now(s) : []; }, (values) => {
    for (const [name, value] of values) {
      if (said.get(name) === value) continue;
      said.set(name, value);
      change(name, value);
    }
  });
}

/** A number the editor has no control for: turns and time. */
function Extra(props: { name: Name; value: number | null; change: Change }) {
  return (
    <label>{tr(props.name === "max_turns" ? "sbp-turns" : "sbp-seconds")}
      <input type="number" min="1" value={untrack(() => props.value) ?? ""} onInput={(e) => props.change(props.name, Number(e.currentTarget.value) > 0 ? Number(e.currentTarget.value) : null)} />
    </label>
  );
}

function Said(props: { rows: { label: string; value: string }[] }) {
  return <dl class="sbp__rest"><For each={props.rows}>{(d) => <div><dt>{d.label}</dt><dd>{d.value}</dd></div>}</For></dl>;
}

function Run() {
  return (
    <Show when={ran()}>
      <section class="sbp__run" data-run={ran()!.state}>
        <h3>{ran()!.title}</h3>
        <p>{ran()!.line}</p>
        <Show when={ran()!.error}><p class="help help--warn">{ran()!.error}</p></Show>
        <Show when={ran()!.output}><pre>{ran()!.output}</pre></Show>
      </section>
    </Show>
  );
}

/** One step on the inspector. Made again for each one, so nothing of the one before stays. */
function One(props: { now: Given }) {
  const { id, sheet, change, close } = untrack(() => props.now);
  watch(id, sheet, change);
  const turns = sheet.numbers.filter((n) => n.name === "max_turns" || (sheet.kind === "agent" && n.name === "timeout"));
  const time = sheet.numbers.filter((n) => sheet.kind === "check" && n.name === "timeout");
  const plain = !["agent", "check", "approve"].includes(sheet.kind);
  const notes = () => sheet.notes.filter((n) => n !== sheet.modelNote || providerOf(flow().steps[id]?.provider ?? "claude").local);
  const also = () => <Show when={sheet.details.length}><Said rows={sheet.details} /></Show>;
  return (
    <Inspector id={id} can={new Set(sheet.can)} plain={plain} onClose={close} onRemove={close} message={message(sheet, change)} shape={sheet.shape ?? undefined} locks={sheet.locks}
      top={<><Run /><Show when={notes().length}><div class="sbp__notes"><For each={notes()}>{(n) => <p class="help">{n}</p>}</For></div></Show></>}
      limits={<><For each={turns}>{(n) => <Extra name={n.name} value={n.value} change={change} />}</For>{also()}</>}
      below={<Show when={sheet.kind !== "agent" && (time.length || sheet.details.length)}><section><For each={time}>{(n) => <Extra name={n.name} value={n.value} change={change} />}</For>{also()}</section></Show>} />
  );
}

// the models really there, before anything offers one
void runner()?.models().then(useInstalled);
void loadEnv();
render(() => <Show when={given()} keyed>{(now) => <One now={now} />}</Show>, document.getElementById("root")!);
window.sbPanel = {
  show: (sheet, change, close) => {
    connect(sheet.connect && { ...sheet.connect, folder: sheet.folder ?? "", agent: sheet.name });
    const id = `sb${++shows}`;
    lent = { ...lent, steps: { ...lent.steps, [id]: step(id, sheet) } };
    lend(lent);
    setGiven({ id, sheet, change, close });
  },
  ran: (said) => setRan(said),
};
