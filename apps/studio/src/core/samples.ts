import { next } from "./graph";
import { type Field, field } from "./schema";
import { type Flow } from "./types";
import { tr } from "../i18n";

export const SAMPLE = tr("ex-ask");

const PROBLEMS = [tr("ex-no-data"), tr("ex-file-name")];

const STEPS = [tr("ex-task-button"), tr("ex-task-file"), tr("ex-task-download")];

/** A made-up answer that reads like the job the step was given. */
/** Made-up text that looks like what such a field would hold. */
const believable = (name: string): string =>
  /t[ií]tulo/i.test(name) ? tr("ex-empty-case")
  : /lugar|archivo|ruta/i.test(name) ? "informes/exportar.ts"
  : /motivo|raz[oó]n|por ?que|detalle|descrip/i.test(name) ? tr("ex-empty-download")
  : /nombre/i.test(name) ? tr("ex-report")
  : /fecha/i.test(name) ? tr("ex-date")
  : `algo sobre ${name}`;

export function sample(f: Field, yes: boolean, context: { input: string; read: string; round: number; loop: boolean; writes: boolean; changes: boolean }): unknown {
  const name = f.name.toLowerCase();
  if (f.list) {
    if (f.type === "string") return /problem|error|fallo/.test(f.name.toLowerCase()) ? (yes ? [] : PROBLEMS) : STEPS;
    return [sample({ ...f, list: false }, yes, context)];
  }
  if (f.type === "boolean") return yes;
  if (f.type === "choice") return f.options[0] ?? tr("ex-option");
  if (f.type === "object") return Object.fromEntries(f.fields.map((x) => [x.name, x.type === "string" && !x.list ? believable(x.name) : sample(x, yes, context)]));
  if (f.type === "number") return /l[ií]nea|line/i.test(f.name) ? 42 : /hora|d[ií]a/i.test(f.name) ? 3 : 8;
  const ask = context.input.split(/(?<=[.!?])\s/)[0]!.replace(/[.!?]$/, "");
  if (/corrig|arregl|fix/i.test(context.read)) return context.changes ? tr("ex-fixed") : tr("ex-proposed");
  if (/resum|summar/i.test(name) || /resum|summar/i.test(context.read)) return tr("ex-all-done");
  const item = /(?:haz esto|do this):\s*(.+)/i.exec(context.read)?.[1];
  if (context.loop && !item) {
    // only an agent told to read what was left in the project can claim it fixed it
    if (context.round === 0) return tr("ex-first-version", { ask });
    return context.writes ? tr("ex-version-fixed", { n: context.round + 1 }) : tr("ex-version-blind", { n: context.round + 1, ask });
  }
  if (item) return context.changes ? tr("ex-ready", { item: item.toLowerCase() }) : tr("ex-proposes-how", { item: item.toLowerCase() });
  return context.changes ? tr("ex-first-change", { ask }) : tr("ex-sample-answer", { ask });
}

/** Unless told otherwise, a yes/no answers whatever leads to a branch with something in it. */
export function defaultFor(flow: Flow, ref: string): boolean {
  const decision = Object.values(flow.steps).find((s) => s.kind === "if" && s.cond.ref === ref);
  return !decision || Boolean(next(flow, decision.id, "yes")) || !next(flow, decision.id, "no");
}

const flat = (v: unknown): string => (v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k}: ${show(x)}`).join(", ") : String(v));

export const show = (v: unknown): string => (Array.isArray(v) ? (v.length ? v.map((x) => `• ${flat(x)}`).join("\n") : tr("show-none")) : typeof v === "boolean" ? (v ? tr("yes") : tr("no")) : flat(v));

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
      if (f.type === "object") return [{ label: f.name, depth, value: f.list ? tr("ex-first") : "" }, ...rows(f.fields, depth + 1)];
      const made = depth > 0 && f.type === "string" && !f.list ? believable(f.name) : sample(f, false, context);
      return [{ label: f.name, depth, value: show(made).replaceAll("\n", " "), options: f.type === "choice" && !f.list ? f.options : undefined }];
    });
  return rows(fields, 0);
}
