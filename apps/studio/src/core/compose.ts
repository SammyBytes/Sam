import { EXAMPLES } from "./api/examples";
import { migrate } from "./migrate";
import { dataFor } from "./data";
import { add } from "./edit";
import { makeRoom, placeAfter } from "./geometry";
import { freeName, patch } from "./graph";
import { KIND, emptyFlow, makeStep, presets, inputRef } from "./presets";
import { type ProviderId, isDefaultName } from "./providers";
import { prefill } from "./rules";
import { type Field, copyField } from "./schema";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

type From = { id: string; out: string };

const snap = (v: number) => Math.round(v / 8) * 8;

/** Adds a preset. The loops arrive with something inside, ready to be changed, instead of as an empty box. */
export function insert(flow: Flow, key: string, at: { x: number; y: number }, from?: From, extra: Partial<Step> = {}): { flow: Flow; id: string } {
  const preset = presets().find((p) => p.key === key)!;
  const step = { ...makeStep(flow, preset, snap(at.x), snap(at.y)), ...extra };
  let out = prefill(add(flow, step, from), step.id);
  const inside = (name: string, prompt: string, where: From, preset = "ai-claude", more: Partial<Step> = {}) => {
    const spot = placeAfter(out, where.id, where.out);
    const made = insert(out, preset, spot, where, { ...(preset === "ai-claude" ? { name: freeName(out, name), prompt } : {}), ...more });
    out = made.flow;
    return made.id;
  };
  if (step.kind === "each") inside(tr("role-doer"), tr("prompt-do", { ref: `${step.name}.${out.steps[step.id]!.item}` }), { id: step.id, out: "body" }, "ai-claude", { writes: "**" });
  if (step.kind === "repeat") {
    const source = from && flow.steps[from.id]!.kind === "agent" ? dataFor(out, step.id).find((d) => d.step.id === from.id && d.type !== "boolean")?.ref : undefined;
    const author = inside(tr("role-author"), tr("prompt-author", { ref: source ?? inputRef() }), { id: step.id, out: "body" }, "ai-claude", { writes: "**" });
    inside(tr("role-reviewer"), "", { id: author, out: "next" }, "review");
  }
  return { flow: makeRoom(out), id: step.id };
}

export const STARTERS: { key: string; title: string; hint: string; icon: string }[] = [
  { key: "fix", get title() { return tr("starter-fix"); }, get hint() { return tr("starter-fix-hint"); }, icon: KIND.if.icon },
  { key: "plan", get title() { return tr("starter-plan"); }, get hint() { return tr("starter-plan-hint"); }, icon: KIND.each.icon },
  { key: "loop", get title() { return tr("starter-loop"); }, get hint() { return tr("starter-loop-hint"); }, icon: KIND.repeat.icon },
];

export function starter(key: string): Flow {
  let flow = emptyFlow();
  const put = (preset: string, from: From, extra: Partial<Step> = {}) => {
    const made = insert(flow, preset, placeAfter(flow, from.id, from.out), from, extra);
    flow = made.flow;
    return made.id;
  };
  const start = { id: "start", out: "next" };
  // the next ones are only offered by "What's new", to try what a version brought: no welcome tour covers them
  if (key === "attach") {
    put("summary", start);
    return { ...flow, name: tr("starter-attach") };
  }
  if (key === "api") {
    const call = put("api", start, { api: EXAMPLES[0]!.api, fields: EXAMPLES[0]!.fields() });
    put("summary", { id: call, out: "next" }, { prompt: tr("prompt-summary", { ref: `${flow.steps[call]!.name}.full_name` }) });
    return { ...flow, name: tr("starter-api") };
  }
  if (key === "fix" || key === "keep") {
    const review = put("review", start);
    const decide = put("if", { id: review, out: "next" });
    put("end", { id: decide, out: "yes" }, { result: inputRef() });
    put("ai-claude", { id: decide, out: "no" }, { get name() { return tr("role-fixer"); }, writes: "**", prompt: tr("prompt-fix", { ref: `${tr("role-reviewer")}.${tr("field-problems")}` }) });
  } else if (key === "plan") {
    const plan = put("plan", start);
    const each = put("each", { id: plan, out: "next" });
    put("summary", { id: each, out: "next" }, { prompt: tr("prompt-digest", { ref: `${flow.steps[each]!.name}.${tr("field-results")}` }) });
  } else put("repeat", start);
  return { ...flow, name: STARTERS.find((s) => s.key === (key === "keep" ? "fix" : key))!.title };
}

/** A ready-made example, done by the agent this computer has. */
export function example(key: string, agent: string | null): Flow {
  const flow = starter(key);
  if (agent !== "antigravity" && agent !== "opencode" && agent !== "ollama") return flow;
  return migrate(flow, Object.values(flow.steps).filter((s) => s.kind === "agent").map((s) => s.id), agent);
}

/** A flow saved by an earlier version of Studio, brought up to date. */
export function upgrade(flow: Flow): Flow {
  const fix = (f: Omit<Field, "type"> & { type: string }): Field => ({ ...f, type: (f.type === "array" ? "string" : f.type) as Field["type"], list: f.list ?? f.type === "array", options: f.options ?? [], fields: (f.fields ?? []).map(fix) });
  const steps = Object.entries(flow.steps).map(([key, s]) => {
    const old = (s as Step & { runner?: string }).runner;
    const provider = s.provider ?? (old === "online" ? "openai" : ((old as ProviderId) ?? "claude"));
    return [key, { ...s, provider, fields: (s.fields as unknown as (Omit<Field, "type"> & { type: string })[]).map(fix) }];
  });
  return { ...flow, steps: Object.fromEntries(steps) };
}

/** Turns a new agent into one of the ready-made roles, keeping who does it. */
export function asRole(flow: Flow, id: string, key: string): Flow {
  const preset = presets().find((p) => p.key === key)!;
  const step = flow.steps[id]!;
  const name = isDefaultName(step.name) ? freeName(flow, preset.fill!.name!) : step.name;
  return prefill(patch(flow, id, { name, icon: preset.icon ?? "", prompt: preset.fill!.prompt!, fields: preset.fill!.fields!.map(copyField) }), id);
}
