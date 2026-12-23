import { PROVIDERS, type ProviderId, providerOf } from "./providers";
import { type Flow, type Step } from "./types";

/** Who may take over from an agent without getting more freedom than it has; `sam` refuses the rest. */
export function standInsFor(step: Step): ProviderId[] {
  const own = providerOf(step.provider);
  return PROVIDERS.map((p) => providerOf(p.id)).filter((p) => {
    if (!own.local) return !p.local;
    // Sam cannot hold OpenCode to any permission, and an agent that changes files needs one that can
    if (p.id === "opencode") return own.id === "opencode";
    return !step.writes || !own.canWrite || Boolean(p.canWrite);
  }).map((p) => p.id);
}

/** The agent that takes over, as a step of its own: same job and permissions, its own model and limit. */
export function standInOf(step: Step): Step | undefined {
  const next = step.standIn;
  if (step.kind !== "agent" || !step.tokenLimit || !next || !standInsFor(step).includes(next.provider)) return undefined;
  return { ...step, id: `${step.id}~in`, provider: next.provider, model: next.model, tokenLimit: next.limit, atLimit: next.atLimit, standIn: undefined, profile: undefined };
}

/** Every agent a run may call: the steps and whoever stands in for them. */
export const everyAgent = (flow: Flow): Step[] =>
  Object.values(flow.steps).filter((s) => s.kind === "agent").flatMap((s) => [s, ...(standInOf(s) ? [standInOf(s)!] : [])]);
