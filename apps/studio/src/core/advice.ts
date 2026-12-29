// Flows that run, and most likely do not do what was meant. Said before running, with a way to mend it.

import { bodyOf, connect, next, patch } from "./graph";
import { providerOf } from "./providers";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

export type Fix = { label: string; apply: (flow: Flow) => Flow };
export type Advice = { id: string; text: string; fixes: Fix[] };

const loopsAround = (flow: Flow, id: string) => Object.values(flow.steps).filter((s) => (s.kind === "each" || s.kind === "repeat") && bodyOf(flow, s.id).includes(id));
const itemOf = (loop: Step) => `${loop.name}.${loop.item}`;

/** Whether what a question shows is different on each pass. */
const changes = (flow: Flow, loop: Step, shown: string) =>
  (loop.kind === "each" && shown === itemOf(loop)) || bodyOf(flow, loop.id).some((id) => shown.startsWith(`${flow.steps[id]!.name}.`));

/** Only agents and checks make something a loop can give back. */
const makesNothing = (flow: Flow, loop: Step) => !bodyOf(flow, loop.id).some((id) => ["agent", "check"].includes(flow.steps[id]!.kind));

const reads = (flow: Flow, loop: Step) =>
  Object.values(flow.steps).some((s) => [s.result, s.list].some((ref) => ref.startsWith(`${loop.name}.`) && ref !== itemOf(loop)) || s.prompt.includes(`{${loop.name}.`) && !bodyOf(flow, loop.id).includes(s.id));

/** The question takes the place of the loop, and whoever read the loop reads what the question showed. */
export function askOnce(flow: Flow, loopId: string, cardId: string): Flow {
  const loop = flow.steps[loopId]!;
  const card = flow.steps[cardId]!;
  const after = next(flow, loopId, "next");
  const from = `${loop.name}.`;
  const shown = card.result === itemOf(loop) ? loop.list : card.result;
  const ref = (r: string) => (r.startsWith(from) ? shown : r);
  const steps = Object.fromEntries(Object.entries(flow.steps).filter(([key]) => key !== loopId).map(([key, s]) => [key, {
    ...s,
    result: key === cardId ? shown : ref(s.result),
    list: ref(s.list),
    prompt: s.prompt.replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => `{${ref(r)}}`),
  }]));
  let out: Flow = { ...flow, steps, links: flow.links.filter((l) => l.from !== loopId && l.to !== loopId) };
  for (const link of flow.links.filter((l) => l.to === loopId)) out = connect(out, link.from, link.out, cardId);
  if (after) out = connect(out, cardId, "next", after);
  return patch(out, cardId, { x: loop.x, y: loop.y });
}

function sameQuestion(flow: Flow, card: Step, loop: Step): Advice {
  const each = loop.kind === "each";
  const alone = each && bodyOf(flow, loop.id).length === 1;
  const text = each ? tr("advice-same-item", { item: loop.item }) : tr("advice-same-round");
  const fixes: Fix[] = [];
  if (alone) fixes.push({ label: tr("fix-ask-once"), apply: (f) => askOnce(f, loop.id, card.id) });
  if (each) fixes.push({ label: tr("fix-show-item", { item: loop.item }), apply: (f) => patch(f, card.id, { result: itemOf(loop) }) });
  return { id: card.id, text: alone && reads(flow, loop) ? `${text} ${tr("advice-unchanged", { name: loop.name })}` : text, fixes };
}

// an order to leave something in a file: "save it in informe.html", "create a file with…"
const ASKS_FILE = /(?<!\p{L})(guarda(lo|la|los|las|r|me)?|crea(r|me)?|genera(r|me)?|escribe|exporta(r)?|save|create|export|write)(?!\p{L})[^.\n]{0,60}?(\.(md|html?|txt|csv|json|pdf)(?![\p{L}\p{N}])|(?<!\p{L})(archivo|fichero|file)s?(?!\p{L}))/iu;

const writesFiles = (s: Step) => Boolean(s.writes) && providerOf(s.provider).canWrite === true;

/** An agent asked for a file it has no way to make: it will answer with a path that is not there. */
export const asksForFile = (s: Step): boolean => s.kind === "agent" && !writesFiles(s) && ASKS_FILE.test(s.prompt);

/** The same order given in the text of one run, when nobody in the flow can follow it. */
export const textAsksForFile = (flow: Flow, text: string): boolean =>
  ASKS_FILE.test(text) && !Object.values(flow.steps).some((s) => s.kind === "agent" && writesFiles(s));

export function advice(flow: Flow): Advice[] {
  const out: Advice[] = [];
  for (const s of Object.values(flow.steps)) {
    if (s.kind !== "approve") continue;
    const loop = loopsAround(flow, s.id).find((l) => !changes(flow, l, s.result));
    if (loop) out.push(sameQuestion(flow, s, loop));
  }
  for (const loop of Object.values(flow.steps)) {
    const told = out.some((a) => bodyOf(flow, loop.id).includes(a.id));
    if (loop.kind === "each" && !told && bodyOf(flow, loop.id).length && makesNothing(flow, loop) && reads(flow, loop)) out.push({ id: loop.id, text: tr("advice-unchanged", { name: loop.name }), fixes: [] });
  }
  for (const s of Object.values(flow.steps)) {
    if (!asksForFile(s)) continue;
    const fixes: Fix[] = providerOf(s.provider).canWrite ? [{ label: tr("fix-let-write"), apply: (f) => patch(f, s.id, { writes: "**" }) }] : [];
    out.push({ id: s.id, text: tr("advice-no-file", { name: s.name }), fixes });
  }
  return out;
}
