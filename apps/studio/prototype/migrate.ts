// Moving agents to another provider: what goes with them, what cannot, and what comes back on returning.

import { freeName, memoryOf, patch, rename, type Flow, type Step } from "./model";
import { isDefaultName, providerOf, type ProviderId } from "./providers";

/** Which model of the destination plays the same part: quick stays quick, the best stays the best. */
const LIKE: Record<string, string[]> = { "equilibrado": ["equilibrado", "el mejor"], "rápido": ["rápido", "ligero"], "ligero": ["ligero", "rápido"], "el mejor": ["el mejor"] };
export function modelFor(step: Step, to: ProviderId): string {
  if (step.was?.[to]) return step.was[to]!;
  const tier = providerOf(step.provider).models.find((m) => m.id === step.model)?.label ?? "";
  const models = providerOf(to).models;
  return ((LIKE[tier] ?? []).map((t) => models.find((m) => m.label === t)).find(Boolean) ?? models[0]!).id;
}
export const modelName = (provider: ProviderId, id: string): string => providerOf(provider).models.find((m) => m.id === id)?.short ?? id;

export type Loss = { what: string; why: string; who: string[] };
export function losses(flow: Flow, ids: string[], to: ProviderId): Loss[] {
  const found = new Map<string, Loss>();
  const add = (what: string, why: string, who: string) => { const l = found.get(what) ?? { what, why, who: [] }; l.who.push(who); found.set(what, l); };
  const title = providerOf(to).title;
  for (const id of ids) {
    const s = flow.steps[id];
    if (!s || s.provider === to) continue;
    const from = providerOf(s.provider);
    if (s.writes && to !== "claude") add("Cambiar archivos", `Con ${title} solo responde: propone, no toca tu proyecto.`, s.name);
    if (from.local && !providerOf(to).local) add("Leer tu proyecto", `${title} va por internet: solo verá el texto que le llegue.`, s.name);
    if (s.provider === "claude" && to !== "claude") add("Tope de gasto por llamada", "Solo Anthropic lo aplica. Aquí no habrá tope.", s.name);
    if (memoryOf(flow, id) && to !== "claude") add("Notas entre vueltas", "Se guardan en un archivo que este agente no podrá usar: cada vuelta empieza sin ellas.", s.name);
    if (!from.models.some((m) => m.id === s.model)) add(`Tu modelo «${s.model}»`, `Es de ${from.title}. Usará ${modelName(to, modelFor(s, to))}.`, s.name);
  }
  return [...found.values()];
}

/** The same flow with those agents on another provider. Instructions, answers and wires are not touched. */
export function migrate(flow: Flow, ids: string[], to: ProviderId): Flow {
  return ids.reduce((f, id) => {
    const s = f.steps[id];
    if (!s || s.kind !== "agent" || s.provider === to) return f;
    const writes = s.writes || s.parked || "";
    const name = isDefaultName(s.name) ? freeName(f, `Agente ${providerOf(to).title}`) : s.name;
    // what the destination cannot do is set aside, not thrown away
    return patch(rename(f, id, name), id, { provider: to, model: modelFor(s, to), was: { ...s.was, [s.provider]: s.model }, writes: to === "claude" ? writes : "", parked: to === "claude" ? "" : writes });
  }, flow);
}
