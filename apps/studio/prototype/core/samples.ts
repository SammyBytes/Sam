import { next } from "./graph";
import { type Field, field } from "./schema";
import { type Flow } from "./types";

export const SAMPLE = "Añadir un botón «Exportar» a la página de informes. Debe descargar un CSV con las columnas visibles.";

const PROBLEMS = ["No dice qué pasa si no hay datos", "Falta el nombre del archivo"];

const STEPS = ["Crear el botón", "Generar el archivo", "Probar la descarga"];

/** A made-up answer that reads like the job the step was given. */
/** Made-up text that looks like what such a field would hold. */
const believable = (name: string): string =>
  /t[ií]tulo/i.test(name) ? "Falta el caso sin datos"
  : /lugar|archivo|ruta/i.test(name) ? "informes/exportar.ts"
  : /motivo|raz[oó]n|por ?que|detalle|descrip/i.test(name) ? "Sin datos, la descarga sale vacía"
  : /nombre/i.test(name) ? "Informe de ventas"
  : /fecha/i.test(name) ? "15 de enero"
  : `algo sobre ${name}`;

export function sample(f: Field, yes: boolean, context: { input: string; read: string; round: number; loop: boolean; writes: boolean; changes: boolean }): unknown {
  const name = f.name.toLowerCase();
  if (f.list) {
    if (f.type === "string") return /problem|error|fallo/.test(f.name.toLowerCase()) ? (yes ? [] : PROBLEMS) : STEPS;
    return [sample({ ...f, list: false }, yes, context)];
  }
  if (f.type === "boolean") return yes;
  if (f.type === "choice") return f.options[0] ?? "una opción";
  if (f.type === "object") return Object.fromEntries(f.fields.map((x) => [x.name, x.type === "string" && !x.list ? believable(x.name) : sample(x, yes, context)]));
  if (f.type === "number") return /l[ií]nea|line/i.test(f.name) ? 42 : /hora|d[ií]a/i.test(f.name) ? 3 : 8;
  const ask = context.input.split(/(?<=[.!?])\s/)[0]!.replace(/[.!?]$/, "");
  if (/corrig|arregl/i.test(context.read)) return context.changes ? "Corregido: ahora avisa cuando no hay datos y el archivo lleva la fecha en el nombre." : "Propone avisar cuando no hay datos y poner la fecha en el nombre del archivo. No cambió ningún archivo.";
  if (/resum/i.test(name) || /resum/i.test(context.read)) return "Se hicieron las tres tareas: el botón, el archivo y la prueba de descarga.";
  const item = /haz esto:\s*(.+)/i.exec(context.read)?.[1];
  if (context.loop && !item) {
    // only an agent told to read what was left in the project can claim it fixed it
    if (context.round === 0) return `Primera versión de: ${ask}.`;
    return context.writes ? `Versión ${context.round + 1}: corrigió lo que apuntó el revisor.` : `Versión ${context.round + 1} de: ${ask}. No vio lo que dijo el revisor.`;
  }
  if (item) return context.changes ? `Listo: ${item.toLowerCase()}.` : `Propone cómo ${item.toLowerCase()}. No cambió ningún archivo.`;
  return context.changes ? `He preparado un primer cambio para: ${ask}.` : `Respuesta de ejemplo sobre: ${ask}.`;
}

/** Unless told otherwise, a yes/no answers whatever leads to a branch with something in it. */
export function defaultFor(flow: Flow, ref: string): boolean {
  const decision = Object.values(flow.steps).find((s) => s.kind === "if" && s.cond.ref === ref);
  return !decision || Boolean(next(flow, decision.id, "yes")) || !next(flow, decision.id, "no");
}

const flat = (v: unknown): string => (v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(", ") : String(v));

export const show = (v: unknown): string => (Array.isArray(v) ? (v.length ? v.map((x) => `• ${flat(x)}`).join("\n") : "ninguno") : typeof v === "boolean" ? (v ? "sí" : "no") : flat(v));

/** What a step would answer in a rehearsal, shown while it is being written. */
export type Row = { label: string; depth: number; value: string; options?: string[] };

/** An example answer, one row for each line of the shape and indented like it. */
export function preview(flow: Flow, id: string, input: string): Row[] {
  const step = flow.steps[id];
  if (!step || step.kind !== "agent" || !step.prompt.trim()) return [];
  const fields = step.fields.length > 0 ? step.fields : [field("respuesta", "string")];
  const context = { input, read: step.prompt.replace(/\{[^{}]+\}/g, ""), round: 0, loop: false, writes: false, changes: step.writes !== "" };
  const rows = (list: Field[], depth: number): Row[] =>
    list.flatMap((f): Row[] => {
      if (f.type === "object") return [{ label: f.name, depth, value: f.list ? "el primero de la lista:" : "" }, ...rows(f.fields, depth + 1)];
      const made = depth > 0 && f.type === "string" && !f.list ? believable(f.name) : sample(f, false, context);
      return [{ label: f.name, depth, value: show(made).replaceAll("\n", " "), options: f.type === "choice" && !f.list ? f.options : undefined }];
    });
  return rows(fields, 0);
}
