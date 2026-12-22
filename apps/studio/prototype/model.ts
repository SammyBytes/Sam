// The flow of the prototype: cards with a place, and lines from one output of a card to another card.

import { copyField, dataType, field, isYesNo, type DataType, type Field } from "./schema";
import { isDefaultName, PROVIDERS, providerOf, type ProviderId } from "./providers";
export { field, type Field };
export type Kind = "start" | "agent" | "check" | "if" | "each" | "repeat" | "end";
export type Condition = { ref: string; op: "true" | "false" | "==" | "!=" | ">" | "<"; value: string };
export type Step = {
  id: string; kind: Kind; name: string; x: number; y: number;
  prompt: string; provider: ProviderId; model: string; budget: number;
  fields: Field[]; command: string; icon: string; writes: string; memory: boolean; cond: Condition; list: string; item: string; rounds: number; result: string;
  /** Set aside while the provider cannot do it, and the model used with each provider before. */
  parked?: string; was?: Partial<Record<ProviderId, string>>;
};
export type Link = { from: string; out: string; to: string };
export type Flow = { name: string; steps: Record<string, Step>; links: Link[] };

export const W = 232;
export const H = 112;
export const GAP_X = 72;
/** A loop is a box around what it repeats: its title above, a margin left and room on the right for the inner "+". */
export const LOOP = { head: 80, pad: 24, tail: 128 };
/** The slot on the right where the step editor and the rehearsal live. */
export const SIDE = 408;
export type Rect = { x: number; y: number; w: number; h: number };
export const isLoop = (kind: Kind): boolean => kind === "each" || kind === "repeat";

/** The space a step takes. `at` says where each card is (where it is drawn, or where it belongs). */
export function rect(flow: Flow, id: string, at: (id: string) => { x: number; y: number } = (i) => flow.steps[i]!): Rect {
  const s = flow.steps[id]!;
  const p = at(id);
  if (!isLoop(s.kind)) return { x: p.x, y: p.y, w: W, h: H };
  let left = p.x, top = p.y - LOOP.head, right = p.x + W + LOOP.pad * 2, bottom = p.y + H + LOOP.pad + 26;
  for (const other of bodyOf(flow, id)) {
    const r = rect(flow, other, at);
    left = Math.min(left, r.x - LOOP.pad);
    top = Math.min(top, r.y - LOOP.head);
    right = Math.max(right, r.x + r.w + LOOP.tail);
    bottom = Math.max(bottom, r.y + r.h + LOOP.pad + 26);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** After a loop grows, what comes after it moves along so the box never covers it. */
export function makeRoom(flow: Flow): Flow {
  let out = flow;
  const loops = Object.values(flow.steps).filter((s) => isLoop(s.kind)).sort((a, b) => bodyOf(flow, a.id).length - bodyOf(flow, b.id).length);
  for (const loop of loops) {
    const then = next(out, loop.id, "next");
    if (!then) continue;
    const r = rect(out, loop.id);
    const push = r.x + r.w + GAP_X - out.steps[then]!.x;
    if (push > 0) for (const id of [then, ...after(out, then)]) out = patch(out, id, { x: out.steps[id]!.x + push });
  }
  return out;
}

let serial = 0;
export const uid = () => `n${Date.now().toString(36)}${(serial++).toString(36)}`;

export const KIND: Record<Kind, { label: string; hint: string; icon: string }> = {
  start: { label: "Entrada", hint: "Lo que recibe el flujo", icon: "M8 5.5v13l10.5-6.5z" },
  agent: { label: "Agente", hint: "Una IA que hace una tarea", icon: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" },
  check: { label: "Comprobar", hint: "Que algo funcione antes de seguir", icon: "M5 12.5l4.5 4.5L19 7.5" },
  if: { label: "Decidir", hint: "Un camino si sí, otro si no", icon: "M6 3v12M18 3a3 3 0 100 6 3 3 0 000-6zM6 15a3 3 0 100 6 3 3 0 000-6zM18 9a9 9 0 01-9 9" },
  each: { label: "Para cada", hint: "Lo mismo para cada elemento de una lista", icon: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" },
  repeat: { label: "Repetir", hint: "Hasta que salga bien, con un máximo", icon: "M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 01-4 4H3" },
  end: { label: "Resultado", hint: "Lo que entrega el flujo", icon: "M6 3v18M6 4h11l-2 4 2 4H6" },
};

/** The outputs a card has, top to bottom. */
export const outputs = (kind: Kind): { id: string; label: string }[] =>
  kind === "if" ? [{ id: "yes", label: "Sí" }, { id: "no", label: "No" }]
  : kind === "each" ? [{ id: "body", label: "Dentro" }, { id: "next", label: "Después" }]
  : kind === "repeat" ? [{ id: "body", label: "Dentro" }, { id: "next", label: "Después" }]
  : kind === "end" ? [] : [{ id: "next", label: "" }];

export const outY = (kind: Kind, out: string): number => {
  const all = outputs(kind);
  return all.length < 2 ? H / 2 : out === all[0]!.id ? H * 0.3 : H * 0.72;
};

export type Preset = { key: string; kind: Kind; title: string; hint: string; icon?: string; fill?: Partial<Step> };
export const presets = (): Preset[] => [
  { key: "review", kind: "agent", title: "Revisor", hint: "Aprueba o señala problemas", icon: "M11 4a7 7 0 105 12l4 4M8 11l2.2 2.2L14.5 9", fill: { name: "Revisor", prompt: "Di si esto está listo: {Entrada.texto}", fields: [field("aprobado", "boolean"), field("problemas", "string", { list: true })] } },
  { key: "summary", kind: "agent", title: "Resumidor", hint: "Resume en pocas líneas", icon: "M4 7h16M4 12h11M4 17h7", fill: { name: "Resumidor", prompt: "Resume en tres líneas: {Entrada.texto}", fields: [field("resumen", "string")] } },
  { key: "plan", kind: "agent", title: "Planificador", hint: "Parte una tarea en una lista", icon: "M10 6h10M10 12h10M10 18h10M4 5l1.5 1.5L8 4M4 11l1.5 1.5L8 10M4 17l1.5 1.5L8 16", fill: { name: "Planificador", prompt: "Divide en pasos pequeños esta tarea: {Entrada.texto}", fields: [field("tareas", "string", { list: true })] } },
  ...PROVIDERS.map((p): Preset => ({ key: `ai-${p.id}`, kind: "agent", title: `Agente ${p.title}`, hint: p.hint, fill: { name: `Agente ${p.title}`, provider: p.id, model: p.models[0]!.id } })),
  ...(["if", "each", "repeat", "end", "check"] as const).map((kind) => ({ key: kind, kind, title: KIND[kind].label, hint: KIND[kind].hint })),
];

export function freeName(flow: Flow, base: string): string {
  const taken = new Set(Object.values(flow.steps).map((s) => s.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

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

export const next = (flow: Flow, from: string, out: string): string | undefined => flow.links.find((l) => l.from === from && l.out === out)?.to;

/** Every card that can be reached from `id` (not counting itself). */
export function after(flow: Flow, id: string, seen = new Set<string>()): Set<string> {
  for (const link of flow.links) if (link.from === id && !seen.has(link.to)) { seen.add(link.to); after(flow, link.to, seen); }
  return seen;
}

/** A line is allowed when it does not make a circle: going round is what "Repetir" is for, and it has a maximum. */
export const canConnect = (flow: Flow, from: string, to: string): boolean => from !== to && to !== "start" && !after(flow, to).has(from);

export function connect(flow: Flow, from: string, out: string, to: string): Flow {
  return { ...flow, links: [...flow.links.filter((l) => !(l.from === from && l.out === out)), { from, out, to }] };
}

export const patch = (flow: Flow, id: string, change: Partial<Step>): Flow => ({ ...flow, steps: { ...flow.steps, [id]: { ...flow.steps[id]!, ...change } } });

/** Adds a card; after `from` it is connected, and whatever followed there follows the new card, moved along to make room. */
export function add(flow: Flow, step: Step, from?: { id: string; out: string }): Flow {
  let out: Flow = { ...flow, steps: { ...flow.steps, [step.id]: step } };
  if (!from) return out;
  const old = next(flow, from.id, from.out);
  out = connect(out, from.id, from.out, step.id);
  const first = outputs(step.kind)[isLoop(step.kind) ? 1 : 0];
  if (old && first) {
    out = connect(out, step.id, first.id, old);
    const push = step.x + W + GAP_X - out.steps[old]!.x;
    if (push > 0) for (const id of [old, ...after(out, old)]) out = patch(out, id, { x: out.steps[id]!.x + push });
  }
  return makeRoom(out);
}

/**
 * Takes a step out. A loop goes with what it repeats and what was after it is joined to what was before. For a
 * decision, `keep` says which side stays; the cards only reachable through the other one go too.
 */
export function remove(flow: Flow, id: string, keep?: "yes" | "no" | "none"): Flow {
  if (id === "start") return flow;
  const kind = flow.steps[id]!.kind;
  const gone = new Set([id]);
  let onward: string | undefined;
  if (isLoop(kind)) {
    for (const other of bodyOf(flow, id)) gone.add(other);
    onward = next(flow, id, "next");
  } else if (kind === "if" && keep) {
    onward = keep === "none" ? undefined : next(flow, id, keep);
    const stays = onward ? new Set([onward, ...after(flow, onward)]) : new Set<string>();
    for (const other of after(flow, id)) if (!stays.has(other)) gone.add(other);
  } else {
    const on = flow.links.filter((l) => l.from === id);
    onward = on.length === 1 ? on[0]!.to : undefined;
  }
  const into = flow.links.filter((l) => l.to === id);
  const steps = Object.fromEntries(Object.entries(flow.steps).filter(([key]) => !gone.has(key)));
  let out: Flow = { ...flow, steps, links: flow.links.filter((l) => !gone.has(l.from) && !gone.has(l.to)) };
  if (onward && !gone.has(onward)) for (const l of into) out = connect(out, l.from, l.out, onward);
  return out;
}

/** The place for a card added from an output: to the right, below any card already there. */
export function placeAfter(flow: Flow, id: string, out: string): { x: number; y: number } {
  const from = flow.steps[id]!;
  if (isLoop(from.kind) && out === "body") return { x: from.x + LOOP.pad, y: from.y };
  const box = rect(flow, id);
  const x = box.x + box.w + GAP_X;
  let y = from.y + (from.kind === "if" ? (out === "yes" ? -76 : 76) : 0);
  if (next(flow, id, out)) return { x, y };
  const busy = (at: number) => Object.values(flow.steps).some((s) => Math.abs(s.x - x) < W && Math.abs(s.y - at) < H + 24);
  while (busy(y)) y += H + 40;
  return { x, y };
}

/** Lays the flow out from left to right; used by "Ordenar". */
export function tidy(flow: Flow): Flow {
  let out = flow;
  const seen = new Set<string>();
  const lay = (id: string | undefined, x: number, y: number) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out = patch(out, id, { x, y });
    const s = out.steps[id]!;
    if (isLoop(s.kind)) {
      lay(next(out, id, "body"), x + LOOP.pad, y);
      const r = rect(out, id);
      lay(next(out, id, "next"), r.x + r.w + GAP_X, y);
    } else if (s.kind === "if") {
      lay(next(out, id, "yes"), x + W + GAP_X, y - 76);
      lay(next(out, id, "no"), x + W + GAP_X, y + 76);
    } else lay(next(out, id, "next"), x + W + GAP_X, y);
  };
  lay("start", 0, 0);
  return out;
}

/** The cards whose answers a card can read: everything that leads to it. */
export const sources = (flow: Flow, id: string): Step[] => Object.values(flow.steps).filter((s) => s.id !== id && s.kind !== "end" && after(flow, s.id).has(id));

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

/** Points a new step at the data it most likely wants, taking the nearest step that has one of the right type. */
export function prefill(flow: Flow, id: string): Flow {
  const step = flow.steps[id]!;
  const near = dataFor(flow, id).sort((a, b) => after(flow, a.step.id).size - after(flow, b.step.id).size);
  if (step.kind === "if" && !step.cond.ref) {
    const best = near.find((d) => d.type === "boolean") ?? near[0];
    return best ? patch(flow, id, { cond: { ref: best.ref, op: best.type === "boolean" ? "true" : "==", value: best.options[0] ?? "" } }) : flow;
  }
  // a ready agent added after another one works on what that one answered, not on the flow's input
  const before = flow.links.find((l) => l.to === id && l.out !== "body")?.from;
  if (step.kind === "agent" && step.prompt.includes("{Entrada.texto}") && before && flow.steps[before]!.kind === "agent") {
    const answer = near.find((d) => d.step.id === before && d.type !== "boolean");
    if (answer) return prefill(patch(flow, id, { prompt: step.prompt.replace("{Entrada.texto}", `{${answer.ref}}`) }), id);
  }
  if (step.kind === "each" && !step.list) {
    const best = near.find((d) => d.type === "array");
    if (!best) return flow;
    const item = best.field.length > 3 && best.field.endsWith("s") ? best.field.slice(0, -1) : "elemento";
    return renameItem(patch(flow, id, { list: best.ref }), id, item);
  }
  // a new step inside a "repeat" with a yes/no answer is what usually says when to stop
  for (const loop of Object.values(flow.steps)) {
    if (loop.kind !== "repeat" || loop.cond.ref || !bodyOf(flow, loop.id).includes(id)) continue;
    const answer = step.kind === "check" ? "ok" : step.fields.find(isYesNo)?.name;
    if (answer) return patch(flow, loop.id, { cond: { ref: `${step.name}.${answer}`, op: "true", value: "" } });
  }
  if (step.kind === "end" && !step.result) return near[0] ? patch(flow, id, { result: near[0].ref }) : flow;
  return flow;
}

/** What is still needed before the flow can run, one line per thing. */
export function problems(flow: Flow): { id: string; text: string; short: string }[] {
  const out: { id: string; text: string; short: string }[] = [];
  const reached = after(flow, "start");
  for (const s of Object.values(flow.steps)) {
    const need = (short: string) => out.push({ id: s.id, short, text: `${s.name}: ${short.toLowerCase()}` });
    const known = new Set(dataFor(flow, s.id).map((d) => d.ref));
    const used = [...(s.kind === "agent" ? [...s.prompt.matchAll(/\{([^{}]+\.[^{}]+)\}/g)].map((m) => m[1]!) : []), ...(s.kind === "if" && s.cond.ref ? [s.cond.ref] : []), ...(s.kind === "each" && s.list ? [s.list] : []), ...(s.kind === "end" && s.result ? [s.result] : [])];
    const inside = new Set(s.kind === "repeat" ? bodyOf(flow, s.id).flatMap((other) => answersOf(flow.steps[other]!).map((a) => a.ref)) : []);
    if (s.kind === "repeat" && s.cond.ref) used.push(s.cond.ref);
    const lost = used.find((ref) => !known.has(ref) && !inside.has(ref));
    if (s.id !== "start" && !reached.has(s.id)) need("No está conectado");
    else if (lost) need(`Usa ${pretty(lost)}, que ya no está`);
    else if (s.kind === "agent" && !s.prompt.trim()) need("Di qué tiene que hacer");
    else if (s.kind === "agent" && s.fields.some((f) => f.type === "object" && !f.fields.length)) need(`Di qué lleva ${s.fields.find((f) => f.type === "object" && !f.fields.length)!.name}`);
    else if (s.kind === "check" && !s.command.trim()) need("Falta el comando");
    else if (s.kind === "if" && !s.cond.ref) need("Elige el dato a mirar");
    else if (s.kind === "if" && !["true", "false"].includes(s.cond.op) && !s.cond.value.trim()) need("Falta el valor");
    else if (s.kind === "each" && !s.list) need("Elige la lista");
    else if ((s.kind === "each" || s.kind === "repeat") && !bodyOf(flow, s.id).length) need("Pon qué se repite dentro");
    else if (s.kind === "repeat" && !s.cond.ref) need("Di cuándo parar");
  }
  return out;
}

/** The steps a loop runs on every turn: what hangs from its body and is not what comes after it. */
export function bodyOf(flow: Flow, id: string): string[] {
  const first = next(flow, id, "body");
  if (!first) return [];
  const later = next(flow, id, "next");
  const rest = later ? new Set([later, ...after(flow, later)]) : new Set<string>();
  return [first, ...after(flow, first)].filter((step) => !rest.has(step) && step !== id);
}


/** The yes/no answers a step gives, which can end a repetition. */
export const answersOf = (s: Step): { ref: string }[] =>
  s.kind === "check" ? [{ ref: `${s.name}.ok` }] : s.kind === "agent" ? s.fields.filter(isYesNo).map((f) => ({ ref: `${s.name}.${f.name}` })) : [];

/** A step that answers yes or no judges the work; it is not the work. */
export const isJudge = (s: Step): boolean => s.fields.some(isYesNo);

export function renameItem(flow: Flow, id: string, item: string): Flow {
  const loop = flow.steps[id]!;
  const from = `{${loop.name}.${loop.item}}`, to = `{${loop.name}.${item}}`;
  return { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([key, s]) => [key, { ...s, item: key === id ? item : s.item, prompt: s.prompt.replaceAll(from, to) }])) };
}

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
  if (step.kind === "each") inside("Ejecutor", `Haz esto: {${step.name}.${out.steps[step.id]!.item}}`, { id: step.id, out: "body" }, "ai-claude", { writes: "**" });
  if (step.kind === "repeat") {
    const source = from && flow.steps[from.id]!.kind === "agent" ? dataFor(out, step.id).find((d) => d.step.id === from.id && d.type !== "boolean")?.ref : undefined;
    const author = inside("Autor", `Haz lo que se pide: {${source ?? "Entrada.texto"}}`, { id: step.id, out: "body" }, "ai-claude", { writes: "**" });
    inside("Revisor", "", { id: author, out: "next" }, "review");
  }
  return { flow: makeRoom(out), id: step.id };
}

export const STARTERS: { key: string; title: string; hint: string; icon: string }[] = [
  { key: "fix", title: "Revisar y corregir", hint: "Si no está bien, otro agente lo arregla", icon: KIND.if.icon },
  { key: "plan", title: "Planificar y hacer", hint: "Parte la tarea y hace cada paso", icon: KIND.each.icon },
  { key: "loop", title: "Repetir hasta aprobar", hint: "Hace, revisa y vuelve, con un máximo", icon: KIND.repeat.icon },
];

export function starter(key: string): Flow {
  let flow = emptyFlow();
  const put = (preset: string, from: From, extra: Partial<Step> = {}) => {
    const made = insert(flow, preset, placeAfter(flow, from.id, from.out), from, extra);
    flow = made.flow;
    return made.id;
  };
  const start = { id: "start", out: "next" };
  if (key === "fix") {
    const review = put("review", start);
    const decide = put("if", { id: review, out: "next" });
    put("end", { id: decide, out: "yes" }, { result: "Entrada.texto" });
    put("ai-claude", { id: decide, out: "no" }, { name: "Corrector", writes: "**", prompt: "Corrige estos problemas: {Revisor.problemas}" });
  } else if (key === "plan") {
    const plan = put("plan", start);
    const each = put("each", { id: plan, out: "next" });
    put("summary", { id: each, out: "next" }, { prompt: `Resume lo que se hizo: {${flow.steps[each]!.name}.resultados}` });
  } else put("repeat", start);
  return { ...flow, name: STARTERS.find((s) => s.key === key)!.title };
}

/** The file a repetition leaves its pending points in, when it is asked to remember them. */
export const NOTES = "PENDIENTE.md";
/** What the memory of a repetition adds to a step inside it: the reviewer writes the notes, the others read them. */
export function memoryOf(flow: Flow, id: string): "writes" | "reads" | null {
  const loop = Object.values(flow.steps).find((s) => s.kind === "repeat" && s.memory && bodyOf(flow, s.id).includes(id));
  const step = flow.steps[id]!;
  if (!loop || step.kind !== "agent") return null;
  // the notes are a file: only Anthropic can write it, and only an agent on this computer can read it
  const written = bodyOf(flow, loop.id).some((other) => flow.steps[other]!.kind === "agent" && isJudge(flow.steps[other]!) && flow.steps[other]!.provider === "claude");
  if (isJudge(step)) return step.provider === "claude" ? "writes" : null;
  return written && providerOf(step.provider).local ? "reads" : null;
}

/** An instruction that asks for changes, given to someone who may not make them. */
export const wantsToChange = (s: Step): boolean => s.kind === "agent" && !s.writes && !isJudge(s) && /\b(corrige|corregir|arregla\w*|implementa\w*|modifica\w*|refactoriza\w*)\b/i.test(s.prompt);

/** A name for a plain agent, from the first thing it is asked to do. */
const ROLES: Record<string, string> = { corrige: "Corrector", arregla: "Corrector", resume: "Resumidor", revisa: "Revisor", escribe: "Redactor", traduce: "Traductor", investiga: "Investigador", busca: "Investigador", implementa: "Programador", programa: "Programador", prueba: "Probador", explica: "Explicador" };
export const roleFor = (prompt: string): string | undefined => ROLES[prompt.trim().split(/[^\p{L}]+/u)[0]!.toLowerCase()];

/** A flow saved by an earlier version of the prototype, brought up to date. */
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

/** The providers the flow needs, in order of first use. */
export const usedProviders = (flow: Flow): ProviderId[] => [...new Set(Object.values(flow.steps).filter((s) => s.kind === "agent").map((s) => providerOf(s.provider).id))];

/** Renaming a step keeps everything that reads it pointing at it. */
export function rename(flow: Flow, id: string, name: string): Flow {
  const old = flow.steps[id]!.name;
  if (old === name) return flow;
  const move = (text: string) => text.replaceAll(`{${old}.`, `{${name}.`);
  const ref = (r: string) => (r.startsWith(`${old}.`) ? `${name}.${r.slice(old.length + 1)}` : r);
  return { ...flow, steps: Object.fromEntries(Object.entries(flow.steps).map(([key, s]) => [key, { ...s, name: key === id ? name : s.name, prompt: move(s.prompt), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) };
}
