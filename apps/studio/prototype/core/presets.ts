import { freeName, uid } from "./graph";
import { PROVIDERS } from "./providers";
import { copyField, field } from "./schema";
import { type Flow, type Kind, type Step } from "./types";

export const KIND: Record<Kind, { label: string; hint: string; icon: string }> = {
  start: { label: "Entrada", hint: "Lo que recibe el flujo", icon: "M8 5.5v13l10.5-6.5z" },
  agent: { label: "Agente", hint: "Una IA que hace una tarea", icon: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" },
  check: { label: "Comprobar", hint: "Que algo funcione antes de seguir", icon: "M5 12.5l4.5 4.5L19 7.5" },
  if: { label: "Decidir", hint: "Un camino si sí, otro si no", icon: "M6 3v12M18 3a3 3 0 100 6 3 3 0 000-6zM6 15a3 3 0 100 6 3 3 0 000-6zM18 9a9 9 0 01-9 9" },
  each: { label: "Para cada", hint: "Lo mismo para cada elemento de una lista", icon: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" },
  repeat: { label: "Repetir", hint: "Hasta que salga bien, con un máximo", icon: "M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 01-4 4H3" },
  end: { label: "Resultado", hint: "Lo que entrega el flujo", icon: "M6 3v18M6 4h11l-2 4 2 4H6" },
};

export type Preset = { key: string; kind: Kind; title: string; hint: string; icon?: string; fill?: Partial<Step> };

export const presets = (): Preset[] => [
  { key: "review", kind: "agent", title: "Revisor", hint: "Aprueba o señala problemas", icon: "M11 4a7 7 0 105 12l4 4M8 11l2.2 2.2L14.5 9", fill: { name: "Revisor", prompt: "Di si esto está listo: {Entrada.texto}", fields: [field("aprobado", "boolean"), field("problemas", "string", { list: true })] } },
  { key: "summary", kind: "agent", title: "Resumidor", hint: "Resume en pocas líneas", icon: "M4 7h16M4 12h11M4 17h7", fill: { name: "Resumidor", prompt: "Resume en tres líneas: {Entrada.texto}", fields: [field("resumen", "string")] } },
  { key: "plan", kind: "agent", title: "Planificador", hint: "Parte una tarea en una lista", icon: "M10 6h10M10 12h10M10 18h10M4 5l1.5 1.5L8 4M4 11l1.5 1.5L8 10M4 17l1.5 1.5L8 16", fill: { name: "Planificador", prompt: "Divide en pasos pequeños esta tarea: {Entrada.texto}", fields: [field("tareas", "string", { list: true })] } },
  ...PROVIDERS.map((p): Preset => ({ key: `ai-${p.id}`, kind: "agent", title: `Agente ${p.title}`, hint: p.hint, fill: { name: `Agente ${p.title}`, provider: p.id, model: p.models[0]!.id } })),
  ...(["if", "each", "repeat", "end", "check"] as const).map((kind) => ({ key: kind, kind, title: KIND[kind].label, hint: KIND[kind].hint })),
];

export function makeStep(flow: Flow, preset: Preset, x: number, y: number): Step {
  const base = preset.fill?.name ?? KIND[preset.kind].label;
  const name = freeName(flow, base);
  return {
    id: uid(), kind: preset.kind, x, y, prompt: "", provider: "claude", model: "sonnet", budget: 0.25, fields: [],
    command: preset.kind === "check" ? "bun test" : "", icon: preset.icon ?? "", writes: "", memory: preset.kind === "repeat", cond: { ref: "", op: "true", value: "" }, list: "", item: "elemento", rounds: 3, result: "",
    ...preset.fill,
    ...(preset.fill?.fields ? { fields: preset.fill.fields.map(copyField) } : {}),
    name,
  };
}

export const emptyFlow = (): Flow => ({
  name: "mi flujo",
  links: [],
  steps: { start: { ...makeStep({ name: "", steps: {}, links: [] }, { key: "start", kind: "start", title: "", hint: "" }, 0, 0), id: "start", name: "Entrada", fields: [field("texto", "string")] } },
});
