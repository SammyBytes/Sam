import { freeName, patch, rename } from "./graph";
import { type ProviderId, isDefaultName, providerOf } from "./providers";
import { memoryOf } from "./rules";
import { type Flow, type Step } from "./types";
import { tr } from "../i18n";

/** Which model of the destination plays the same part: quick stays quick, the best stays the best. */
const LIKE: Record<string, string[]> = { balanced: ["balanced", "best"], fast: ["fast", "light"], light: ["light", "fast"], best: ["best"] };

export function modelFor(step: Step, to: ProviderId): string {
  if (step.was?.[to]) return step.was[to]!;
  const tier = providerOf(step.provider).models.find((m) => m.id === step.model)?.label ?? "";
  const models = providerOf(to).models;
  return ((LIKE[tier] ?? []).map((t) => models.find((m) => m.tier === t)).find(Boolean) ?? models[0]!).id;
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
    if (s.writes && !providerOf(to).canWrite) add(tr("move-change-files"), tr("move-only-answers", { who: title }), s.name);
    if (from.local && !providerOf(to).local) add(tr("move-read-project"), tr("move-online", { who: title }), s.name);
    if (s.provider === "claude" && to !== "claude") add(tr("move-spend-cap"), tr("move-spend-cap-note"), s.name);
    if (memoryOf(flow, id) && !providerOf(to).canWrite) add(tr("move-notes"), tr("move-notes-note"), s.name);
    if (!from.models.some((m) => m.id === s.model)) add(tr("move-model", { model: s.model }), tr("move-model-why", { from: from.title, to: modelName(to, modelFor(s, to)) }), s.name);
  }
  return [...found.values()];
}

/** The same flow with those agents on another provider. Instructions, answers and wires are not touched.
 *  With no agents named, the flow comes back as it is. */
export function migrate(flow: Flow, ids: string[] = [], to: ProviderId = "claude"): Flow {
  return ids.reduce((f, id) => {
    const s = f.steps[id];
    if (!s || s.kind !== "agent" || s.provider === to) return f;
    const writes = s.writes || s.parked || "";
    const name = isDefaultName(s.name) ? freeName(f, tr("agent-named", { who: providerOf(to).title })) : s.name;
    // what the destination cannot do is set aside, not thrown away
    return patch(rename(f, id, name), id, { provider: to, model: modelFor(s, to), was: { ...s.was, [s.provider]: s.model }, writes: providerOf(to).canWrite ? writes : "", parked: providerOf(to).canWrite ? "" : writes });
  }, flow);
}
