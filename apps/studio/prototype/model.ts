// The flow of the prototype: cards with a place, and lines from one output of a card to another card.

export type Kind = "start" | "agent" | "check" | "if" | "each" | "repeat" | "end";
export type FieldType = "string" | "number" | "boolean" | "array";
export type Field = { id: string; name: string; type: FieldType };
export type Condition = { ref: string; op: "true" | "false" | "==" | "!=" | ">" | "<"; value: string };
export type Step = {
  id: string; kind: Kind; name: string; x: number; y: number;
  prompt: string; runner: "claude" | "opencode" | "online"; model: string; budget: number;
  fields: Field[]; command: string; cond: Condition; list: string; item: string; rounds: number; result: string;
};
export type Link = { from: string; out: string; to: string };
export type Flow = { name: string; steps: Record<string, Step>; links: Link[] };

export const W = 248;
export const H = 116;
export const GAP_X = 96;

let serial = 0;
export const uid = () => `n${Date.now().toString(36)}${(serial++).toString(36)}`;

export const field = (name: string, type: FieldType): Field => ({ id: uid(), name, type });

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
  kind === "if" ? [{ id: "yes", label: "Si es sí" }, { id: "no", label: "Si es no" }]
  : kind === "each" ? [{ id: "body", label: "Dentro" }, { id: "next", label: "Después" }]
  : kind === "repeat" ? [{ id: "body", label: "Dentro" }, { id: "next", label: "Después" }]
  : kind === "end" ? [] : [{ id: "next", label: "" }];

export const outY = (kind: Kind, out: string): number => {
  const all = outputs(kind);
  return all.length < 2 ? H / 2 : out === all[0]!.id ? H * 0.3 : H * 0.72;
};

export type Preset = { key: string; kind: Kind; title: string; hint: string; icon?: string; fill?: Partial<Step> };
export const presets = (): Preset[] => [
  { key: "review", kind: "agent", title: "Revisor", hint: "Aprueba o señala problemas", icon: "M11 4a7 7 0 105 12l4 4M8 11l2.2 2.2L14.5 9", fill: { name: "Revisor", prompt: "Di si esto está listo: {Entrada.texto}", fields: [field("aprobado", "boolean"), field("problemas", "array")] } },
  { key: "summary", kind: "agent", title: "Resumidor", hint: "Resume en pocas líneas", icon: "M4 7h16M4 12h11M4 17h7", fill: { name: "Resumidor", prompt: "Resume en tres líneas: {Entrada.texto}", fields: [field("resumen", "string")] } },
  { key: "plan", kind: "agent", title: "Planificador", hint: "Parte una tarea en una lista", icon: "M10 6h10M10 12h10M10 18h10M4 5l1.5 1.5L8 4M4 11l1.5 1.5L8 10M4 17l1.5 1.5L8 16", fill: { name: "Planificador", prompt: "Divide en pasos pequeños esta tarea: {Entrada.texto}", fields: [field("tareas", "array")] } },
  { key: "agent", kind: "agent", title: "Otro agente", hint: "Tú le dices qué hacer" },
  ...(["if", "each", "repeat", "end", "check"] as const).map((kind) => ({ key: kind, kind, title: KIND[kind].label, hint: KIND[kind].hint })),
];

export function freeName(flow: Flow, base: string): string {
  const taken = new Set(Object.values(flow.steps).map((s) => s.name));
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base} ${n}`;
  return name;
}

export function makeStep(flow: Flow, preset: Preset, x: number, y: number): Step {
  const base = preset.fill?.name ?? (preset.kind === "agent" ? "Agente" : KIND[preset.kind].label);
  const name = freeName(flow, base);
  return {
    id: uid(), kind: preset.kind, x, y, prompt: "", runner: "claude", model: "sonnet", budget: 0.25, fields: [],
    command: preset.kind === "check" ? "bun test" : "", cond: { ref: "", op: "true", value: "" }, list: "", item: "elemento", rounds: 3, result: "",
    ...preset.fill,
    ...(preset.fill?.fields ? { fields: preset.fill.fields.map((f) => field(f.name, f.type)) } : {}),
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
  const first = outputs(step.kind)[step.kind === "each" || step.kind === "repeat" ? 1 : 0];
  if (old && first) {
    out = connect(out, step.id, first.id, old);
    const push = step.x + W + GAP_X - out.steps[old]!.x;
    if (push > 0) for (const id of [old, ...after(out, old)]) out = patch(out, id, { x: out.steps[id]!.x + push });
  }
  return out;
}

/** Takes a card out; when it had one way in and one way on, they are joined. */
export function remove(flow: Flow, id: string): Flow {
  if (id === "start") return flow;
  const into = flow.links.filter((l) => l.to === id);
  const on = flow.links.filter((l) => l.from === id);
  const { [id]: _gone, ...steps } = flow.steps;
  let out: Flow = { ...flow, steps, links: flow.links.filter((l) => l.from !== id && l.to !== id) };
  if (on.length === 1) for (const l of into) out = connect(out, l.from, l.out, on[0]!.to);
  return out;
}

/** The place for a card added from an output: to the right, below any card already there. */
export function placeAfter(flow: Flow, id: string, out: string): { x: number; y: number } {
  const host = flow.steps[id]!;
  if ((host.kind === "each" || host.kind === "repeat") && !next(flow, id, out)) {
    const inside = bodyOf(flow, id).map((other) => flow.steps[other]!);
    if (out === "body") return { x: host.x + W + GAP_X, y: host.y };
    if (inside.length) return { x: Math.max(...inside.map((s) => s.x)) + W + GAP_X + 84, y: host.y };
    return { x: host.x + W + GAP_X, y: host.y + H + 72 };
  }
  const from = flow.steps[id]!;
  const x = from.x + W + GAP_X;
  const two = outputs(from.kind).length > 1;
  let y = from.y + (two ? (out === outputs(from.kind)[0]!.id ? -80 : 80) : 0);
  if (next(flow, id, out)) return { x, y };
  const busy = (at: number) => Object.values(flow.steps).some((s) => Math.abs(s.x - x) < W && Math.abs(s.y - at) < H + 24);
  while (busy(y)) y += H + 40;
  return { x, y };
}

/** Columns by how far a card is from the start; used by "Ordenar". */
export function tidy(flow: Flow): Flow {
  const depth = new Map<string, number>();
  const walk = (id: string, d: number) => {
    if ((depth.get(id) ?? -1) >= d) return;
    depth.set(id, d);
    for (const o of outputs(flow.steps[id]!.kind)) { const to = next(flow, id, o.id); if (to) walk(to, d + 1); }
  };
  walk("start", 0);
  const rows = new Map<number, number>();
  let out = flow;
  for (const [id, d] of depth) {
    const row = rows.get(d) ?? 0;
    rows.set(d, row + 1);
    out = patch(out, id, { x: d * (W + GAP_X), y: row * (H + 48) });
  }
  return out;
}

/** The cards whose answers a card can read: everything that leads to it. */
export const sources = (flow: Flow, id: string): Step[] => Object.values(flow.steps).filter((s) => s.id !== id && s.kind !== "end" && after(flow, s.id).has(id));

export type Datum = { ref: string; step: Step; field: string; type: FieldType };
export function dataFor(flow: Flow, id: string): Datum[] {
  return sources(flow, id).flatMap((step) => {
    const own: { name: string; type: FieldType }[] =
      step.kind === "check" ? [{ name: "ok", type: "boolean" }]
      : step.kind === "each" ? [bodyOf(flow, step.id).includes(id) ? { name: step.item, type: "string" } : { name: "resultados", type: "array" }]
      : step.kind === "repeat" ? (bodyOf(flow, step.id).includes(id) ? [] : [{ name: "resultado", type: "string" }])
      : step.kind === "agent" && step.fields.length === 0 ? [{ name: "respuesta", type: "string" }]
      : step.fields;
    return own.map((f) => ({ ref: `${step.name}.${f.name}`, step, field: f.name, type: f.type }));
  });
}

/** `Revisor.aprobado` as the person reads it. */
export const pretty = (ref: string): string => {
  const [step = "", field = ""] = ref.split(".");
  return /^Para cada/.test(step) && field !== "resultados" ? field : `${step} › ${field}`;
};
export function conditionText(s: Step): string {
  if (!s.cond.ref) return "¿Qué dato miramos?";
  const op = { true: "es sí", false: "es no", "==": "es", "!=": "no es", ">": "es mayor que", "<": "es menor que" }[s.cond.op];
  return `Si ${pretty(s.cond.ref)} ${op}${["true", "false"].includes(s.cond.op) ? "" : ` ${s.cond.value || "…"}`}`;
}

/** Points a new step at the data it most likely wants, taking the nearest step that has one of the right type. */
export function prefill(flow: Flow, id: string): Flow {
  const step = flow.steps[id]!;
  const near = dataFor(flow, id).sort((a, b) => after(flow, a.step.id).size - after(flow, b.step.id).size);
  if (step.kind === "if" && !step.cond.ref) {
    const best = near.find((d) => d.type === "boolean") ?? near[0];
    return best ? patch(flow, id, { cond: { ref: best.ref, op: best.type === "boolean" ? "true" : "==", value: "" } }) : flow;
  }
  // a ready agent added after another one works on what that one answered, not on the flow's input
  const before = flow.links.find((l) => l.to === id && l.out !== "body")?.from;
  if (step.kind === "agent" && step.prompt.includes("{Entrada.texto}") && before && flow.steps[before]!.kind === "agent") {
    const answer = near.find((d) => d.step.id === before && d.type !== "boolean");
    if (answer) return prefill(patch(flow, id, { prompt: step.prompt.replace("{Entrada.texto}", `{${answer.ref}}`) }), id);
  }
  if (step.kind === "each" && !step.list) { const best = near.find((d) => d.type === "array"); return best ? patch(flow, id, { list: best.ref }) : flow; }
  // a new step inside a "repeat" with a yes/no answer is what usually says when to stop
  for (const loop of Object.values(flow.steps)) {
    if (loop.kind !== "repeat" || loop.cond.ref || !bodyOf(flow, loop.id).includes(id)) continue;
    const answer = step.kind === "check" ? "ok" : step.fields.find((f) => f.type === "boolean")?.name;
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
  s.kind === "check" ? [{ ref: `${s.name}.ok` }] : s.kind === "agent" ? s.fields.filter((f) => f.type === "boolean").map((f) => ({ ref: `${s.name}.${f.name}` })) : [];

/** A step that answers yes or no judges the work; it is not the work. */
export const isJudge = (s: Step): boolean => s.fields.some((f) => f.type === "boolean");
