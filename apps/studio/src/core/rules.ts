import { apiProblem } from "./api/problems";
import { standInOf } from "./limits";
import { grantProblem, serverProblem } from "./mcp/problems";
import { answersOf, dataFor, isJudge, nearestData, pretty } from "./data";
import { after, bodyOf, patch, renameItem, scopes } from "./graph";
import { type ProviderId, providerOf } from "./providers";
import { isYesNo } from "./schema";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

/** Points a new step at the data it most likely wants, taking the nearest step that has one of the right type. */
export function prefill(flow: Flow, id: string): Flow {
  const step = flow.steps[id]!;
  const near = nearestData(flow, id);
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
  // inside a "for each", the person is asked about each thing
  if (step.kind === "approve" && !step.result) {
    const item = near.find((d) => d.step.kind === "each" && d.field === d.step.item);
    if (item) return patch(flow, id, { result: item.ref });
  }
  if ((step.kind === "end" || step.kind === "approve") && !step.result) return near[0] ? patch(flow, id, { result: near[0].ref }) : flow;
  return flow;
}

/** What is still needed before the flow can run, one line per thing. */
export function problems(flow: Flow): { id: string; text: string; short: string }[] {
  const out: { id: string; text: string; short: string }[] = [];
  const reached = after(flow, "start");
  for (const s of Object.values(flow.steps)) {
    const need = (short: string) => out.push({ id: s.id, short, text: `${s.name}: ${short.toLowerCase()}` });
    const known = new Set(dataFor(flow, s.id).map((d) => d.ref));
    // the agent or its permissions changed since the stand-in was picked
    if (s.kind === "agent" && s.standIn && !standInOf(s)) need(tr("pick-stand-in"));
    const used = [...(s.kind === "agent" ? [...s.prompt.matchAll(/\{([^{}]+\.[^{}]+)\}/g)].map((m) => m[1]!) : []), ...(s.kind === "if" && s.cond.ref ? [s.cond.ref] : []), ...(s.kind === "each" && s.list ? [s.list] : []), ...((s.kind === "end" || s.kind === "approve") && s.result ? [s.result] : [])];
    // a repetition is stopped by what its last turn certainly made, or by what was there before it
    const atEnd = s.kind === "repeat" ? scopes(flow).get(`${s.id}:until`) : undefined;
    const inside = new Set([...(atEnd ?? [])].flatMap((other) => answersOf(flow.steps[other]!).map((a) => a.ref)));
    if (s.kind === "repeat" && s.cond.ref) used.push(s.cond.ref);
    const lost = used.find((ref) => !known.has(ref) && !inside.has(ref));
    if (s.id !== "start" && !reached.has(s.id)) need(tr("rule-unconnected"));
    else if (lost) need(tr("rule-uses", { what: pretty(lost) }));
    else if (s.kind === "agent" && !s.prompt.trim()) need(tr("rule-say-what"));
    else if (s.kind === "agent" && s.fields.some((f) => f.type === "object" && !f.fields.length)) need(tr("rule-inside-field", { name: s.fields.find((f) => f.type === "object" && !f.fields.length)!.name }));
    else if (s.kind === "agent" && grantProblem(flow, s)) need(grantProblem(flow, s)!);
    else if (s.kind === "api" && apiProblem(flow, s)) need(apiProblem(flow, s)!);
    else if (s.kind === "check" && !s.command.trim()) need(tr("rule-command"));
    else if (s.kind === "approve" && !s.prompt.trim()) need(tr("rule-question"));
    else if (s.kind === "if" && !s.cond.ref) need(tr("rule-data"));
    else if (s.kind === "if" && !["true", "false"].includes(s.cond.op) && !s.cond.value.trim()) need(tr("rule-value"));
    else if (s.kind === "each" && !s.list) need(tr("rule-list"));
    else if ((s.kind === "each" || s.kind === "repeat") && !bodyOf(flow, s.id).length) need(tr("rule-inside"));
    else if (s.kind === "repeat" && !s.cond.ref) need(tr("rule-stop"));
  }
  // a server belongs to no card: it is reported on the start of the flow
  for (const server of flow.servers ?? []) {
    const short = serverProblem(flow, server);
    if (short) out.push({ id: "start", short, text: `${server.name}: ${short}` });
  }
  return out;
}

/** The file a repetition leaves its pending points in, when it is asked to remember them. */
export const NOTES = "PENDIENTE.md";

/** What the memory of a repetition adds to a step inside it: the reviewer writes the notes, the others read them. */
export function memoryOf(flow: Flow, id: string): "writes" | "reads" | null {
  const loop = Object.values(flow.steps).find((s) => s.kind === "repeat" && s.memory && bodyOf(flow, s.id).includes(id));
  const step = flow.steps[id]!;
  if (!loop || step.kind !== "agent") return null;
  // the notes are a file: only an agent that may change files can write it, and only an agent on this computer can read it
  const written = bodyOf(flow, loop.id).some((other) => flow.steps[other]!.kind === "agent" && isJudge(flow.steps[other]!) && providerOf(flow.steps[other]!.provider).canWrite);
  if (isJudge(step)) return providerOf(step.provider).canWrite ? "writes" : null;
  return written && providerOf(step.provider).local ? "reads" : null;
}

/** An instruction that asks for changes, given to someone who may not make them. */
export const wantsToChange = (s: Step): boolean => s.kind === "agent" && !s.writes && !isJudge(s) && /\b(corrige|corregir|arregla\w*|implementa\w*|modifica\w*|refactoriza\w*)\b/i.test(s.prompt);

/** A name for a plain agent, from the first thing it is asked to do. */
const ROLES: Record<string, string> = { corrige: tr("role-fixer"), arregla: tr("role-fixer"), resume: tr("role-summary"), revisa: tr("role-reviewer"), escribe: "Redactor", traduce: "Traductor", investiga: "Investigador", busca: "Investigador", implementa: "Programador", programa: "Programador", prueba: "Probador", explica: "Explicador" };

export const roleFor = (prompt: string): string | undefined => ROLES[prompt.trim().split(/[^\p{L}]+/u)[0]!.toLowerCase()];

/** The providers the flow needs, in order of first use. */
export const usedProviders = (flow: Flow): ProviderId[] => [...new Set(Object.values(flow.steps).filter((s) => s.kind === "agent").map((s) => providerOf(s.provider).id))];
