import { after, bodyOf, scopes } from "./graph";
import { type DataType, dataType, isYesNo } from "./schema";
import { type Flow, type Step } from "./types";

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
      : step.kind === "each" ? [bodyOf(flow, step.id).includes(id) ? { name: step.item, type: "string" } : { name: "resultados", type: "array" }]
      : step.kind === "repeat" ? (bodyOf(flow, step.id).includes(id) ? [] : [{ name: "resultado", type: "string" }])
      : step.kind === "agent" && step.fields.length === 0 ? [{ name: "respuesta", type: "string" }]
      : step.fields.map((f) => ({ name: f.name, type: dataType(f), options: f.options }));
    return own.map((f) => ({ ref: `${step.name}.${f.name}`, step, field: f.name, type: f.type, options: f.options ?? [] }));
  });
}

/** `Revisor.aprobado` as the person reads it. */
export const pretty = (ref: string): string => {
  const [step = "", field = ""] = ref.split(".");
  if (step === "Entrada" && field === "texto") return "lo que llega";
  if (/^Para cada/.test(step)) return field === "resultados" ? "lo hecho en cada uno" : field;
  if (/^Repetir/.test(step) && field === "resultado") return "el último trabajo";
  if (field === "respuesta") return `lo que hizo ${step}`;
  return `${field} de ${step}`;
};

/** A yes/no answer said as what somebody does: "Revisor aprueba". */
export const says = (ref: string, yes = true): string => {
  const [step = "", field = ""] = ref.split(".");
  if (field === "aprobado") return `${step} ${yes ? "aprueba" : "no aprueba"}`;
  if (field === "ok") return `${step} ${yes ? "pasa" : "falla"}`;
  return `${step} dice ${yes ? "sí" : "no"} a «${field}»`;
};

export function conditionText(s: Step): string {
  if (!s.cond.ref) return "¿Qué dato miramos?";
  if (s.cond.op === "true" || s.cond.op === "false") return `Si ${says(s.cond.ref, s.cond.op === "true")}`;
  const op = { "==": "es", "!=": "no es", ">": "es mayor que", "<": "es menor que" }[s.cond.op];
  return `Si ${pretty(s.cond.ref)} ${op} ${s.cond.value || "…"}`;
}

/** The yes/no answers a step gives, which can end a repetition. */
export const answersOf = (s: Step): { ref: string }[] =>
  s.kind === "check" ? [{ ref: `${s.name}.ok` }] : s.kind === "agent" ? s.fields.filter(isYesNo).map((f) => ({ ref: `${s.name}.${f.name}` })) : [];

/** A step that answers yes or no judges the work; it is not the work. */
export const isJudge = (s: Step): boolean => s.fields.some(isYesNo);
