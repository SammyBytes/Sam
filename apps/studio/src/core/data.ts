import { after, bodyOf, scopes } from "./graph";
import { type DataType, dataType, isYesNo } from "./schema";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

/** The cards whose answers a card can read: everything that leads to it. */
export const sources = (flow: Flow, id: string): Step[] => {
  // a card not joined to the flow yet is offered whatever leads to it
  const sure = scopes(flow).get(id);
  return Object.values(flow.steps).filter((s) => s.id !== id && s.kind !== "end" && (sure ? sure.has(s.id) : after(flow, s.id).has(id)));
};

export type Datum = { ref: string; step: Step; field: string; type: DataType; options: string[] };

export function dataFor(flow: Flow, id: string): Datum[] {
  return sources(flow, id).flatMap((step) => {
    const own: { name: string; type: DataType; options?: string[] }[] =
      step.kind === "check" ? [{ name: "ok", type: "boolean" }]
      : step.kind === "each" ? [bodyOf(flow, step.id).includes(id) ? { name: step.item, type: "string" } : { name: tr("field-results"), type: "array" }]
      : step.kind === "repeat" ? (bodyOf(flow, step.id).includes(id) ? [] : [{ name: "resultado", type: "string" }])
      : step.kind === "agent" && step.fields.length === 0 ? [{ name: "respuesta", type: "string" }]
      : step.fields.map((f) => ({ name: f.name, type: dataType(f), options: f.options }));
    return own.map((f) => ({ ref: `${step.name}.${f.name}`, step, field: f.name, type: f.type, options: f.options ?? [] }));
  });
}

/** The same data, the nearest step's first. */
export const nearestData = (flow: Flow, id: string): Datum[] =>
  dataFor(flow, id).sort((a, b) => after(flow, a.step.id).size - after(flow, b.step.id).size);

/** `Revisor.aprobado` as the person reads it. */
export const pretty = (ref: string): string => {
  const [step = "", field = ""] = ref.split(".");
  if (step === tr("kind-start") && field === tr("field-text")) return tr("lo-arriving");
  if (step.startsWith(tr("kind-each"))) return field === tr("field-results") ? tr("lo-done-each") : field;
  if (step.startsWith(tr("kind-repeat")) && field === tr("field-result")) return tr("lo-last-work");
  if (field === tr("field-answer")) return tr("did-what", { step });
  return tr("field-of", { field, step });
};

/** A yes/no answer said as what somebody does: "Revisor aprueba". */
export const says = (ref: string, yes = true): string => {
  const [step = "", field = ""] = ref.split(".");
  if (field === tr("field-approved")) return tr(yes ? "approves" : "disapproves", { step });
  if (field === "ok") return tr(yes ? "passes" : "fails", { step });
  return tr("says-to", { step, answer: tr(yes ? "yes" : "no"), field });
};

export function conditionText(s: Step): string {
  if (!s.cond.ref) return tr("which-data");
  if (s.cond.op === "true" || s.cond.op === "false") return tr("if-says", { what: says(s.cond.ref, s.cond.op === "true") });
  const op = { "==": tr("is"), "!=": tr("op-not"), ">": tr("is-greater"), "<": tr("is-less") }[s.cond.op];
  return tr("if-compare", { ref: pretty(s.cond.ref), op, value: s.cond.value || "…" });
}

/** The yes/no answers a step gives, which can end a repetition. */
export const answersOf = (s: Step): { ref: string }[] =>
  s.kind === "check" ? [{ ref: `${s.name}.ok` }] : s.kind === "agent" || s.kind === "api" ? s.fields.filter(isYesNo).map((f) => ({ ref: `${s.name}.${f.name}` })) : [];

/** A step that answers yes or no judges the work; it is not the work. */
export const isJudge = (s: Step): boolean => s.fields.some(isYesNo);
