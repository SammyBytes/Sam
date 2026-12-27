import { freeName, uid } from "./graph";
import { PROVIDERS } from "./providers";
import { copyField, field } from "./schema";
import { type Flow, type Kind, type Step } from "./types";
import { tr } from "../i18n";

export const KIND: Record<Kind, { label: string; hint: string; icon: string }> = {
  start: { get label() { return tr("kind-start"); }, get hint() { return tr("kind-start-hint"); }, icon: "M8 5.5v13l10.5-6.5z" },
  agent: { get label() { return tr("kind-agent"); }, get hint() { return tr("kind-agent-hint"); }, icon: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" },
  check: { get label() { return tr("kind-check"); }, get hint() { return tr("kind-check-hint"); }, icon: "M5 12.5l4.5 4.5L19 7.5" },
  if: { get label() { return tr("kind-if"); }, get hint() { return tr("kind-if-hint"); }, icon: "M6 3v12M18 3a3 3 0 100 6 3 3 0 000-6zM6 15a3 3 0 100 6 3 3 0 000-6zM18 9a9 9 0 01-9 9" },
  each: { get label() { return tr("kind-each"); }, get hint() { return tr("kind-each-hint"); }, icon: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" },
  repeat: { get label() { return tr("kind-repeat"); }, get hint() { return tr("kind-repeat-hint"); }, icon: "M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 01-4 4H3" },
  approve: { get label() { return tr("kind-approve"); }, get hint() { return tr("kind-approve-hint"); }, icon: "M12 3l8 3v6c0 5-3.500 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.500L15.500 10" },
  api: { get label() { return tr("kind-api"); }, get hint() { return tr("kind-api-hint"); }, icon: "M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" },
  end: { get label() { return tr("kind-end"); }, get hint() { return tr("kind-end-hint"); }, icon: "M6 3v18M6 4h11l-2 4 2 4H6" },
};

/** The reference to what comes into a new flow, as its step and field are called in this language. */
export const inputRef = (): string => `${tr("kind-start")}.${tr("field-text")}`;
/** Stands for the input in a preset's prompt, until the flow it goes into is known. */
export const INPUT = "Entrada.texto";

export type Preset = { key: string; kind: Kind; title: string; hint: string; icon?: string; fill?: Partial<Step> };

export const presets = (): Preset[] => [
  { key: "review", kind: "agent", get title() { return tr("role-reviewer"); }, get hint() { return tr("role-reviewer-hint"); }, icon: "M11 4a7 7 0 105 12l4 4M8 11l2.2 2.2L14.5 9", fill: { get name() { return tr("role-reviewer"); }, prompt: tr("prompt-review", { ref: INPUT }), fields: [field(tr("field-approved"), "boolean", { about: tr("about-approved") }), field(tr("field-problems"), "string", { list: true, about: tr("about-problems") })] } },
  { key: "summary", kind: "agent", get title() { return tr("role-summary"); }, get hint() { return tr("role-summary-hint"); }, icon: "M4 7h16M4 12h11M4 17h7", fill: { get name() { return tr("role-summary"); }, prompt: tr("prompt-summary", { ref: INPUT }), fields: [field(tr("field-summary"), "string")] } },
  { key: "plan", kind: "agent", get title() { return tr("role-planner"); }, get hint() { return tr("role-planner-hint"); }, icon: "M10 6h10M10 12h10M10 18h10M4 5l1.5 1.5L8 4M4 11l1.5 1.5L8 10M4 17l1.5 1.5L8 16", fill: { get name() { return tr("role-planner"); }, prompt: tr("prompt-plan", { ref: INPUT }), fields: [field(tr("field-tasks"), "string", { list: true })] } },
  ...PROVIDERS.map((p): Preset => ({ key: `ai-${p.id}`, kind: "agent", title: tr("agent-named", { who: p.title }), hint: p.hint, fill: { name: tr("agent-named", { who: p.title }), provider: p.id, model: p.models[0]!.id } })),
  ...(["if", "each", "repeat", "end", "check", "approve"] as const).map((kind) => ({ key: kind, kind, title: KIND[kind].label, hint: KIND[kind].hint })),
  { key: "api", kind: "api", title: KIND.api.label, hint: KIND.api.hint, fill: { api: { method: "GET", url: "" } } },
];

export function makeStep(flow: Flow, preset: Preset, x: number, y: number): Step {
  const base = preset.fill?.name ?? KIND[preset.kind].label;
  const name = freeName(flow, base);
  const start = flow.steps.start;
  const input = start ? `${start.name}.${start.fields[0]?.name ?? tr("field-text")}` : inputRef();
  return {
    id: uid(), kind: preset.kind, x, y, prompt: "", provider: "claude", model: "sonnet", budget: 0.25, fields: [],
    command: preset.kind === "check" ? "bun test" : "", icon: preset.icon ?? "", writes: "", memory: preset.kind === "repeat", cond: { ref: "", op: "true", value: "" }, list: "", item: tr("item"), rounds: 3, result: "",
    ...preset.fill,
    ...(preset.fill?.prompt ? { prompt: preset.fill.prompt.replace(INPUT, input) } : {}),
    ...(preset.fill?.fields ? { fields: preset.fill.fields.map(copyField) } : {}),
    name,
  };
}

export const emptyFlow = (): Flow => ({
  get name() { return tr("my-flow"); },
  links: [],
  edition: "2027",
  steps: { start: { ...makeStep({ name: "", steps: {}, links: [] }, { key: "start", kind: "start", title: "", hint: "" }, 0, 0), id: "start", get name() { return tr("kind-start"); }, fields: [field(tr("field-text"), "string")] } },
});
