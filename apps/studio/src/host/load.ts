import { parseDiagnostics } from "../domain/diagnostics";
import { flowsFromAmbiguity, parsePlan } from "../domain/plan";
import type { LoadResult, PlanOutcome, RawLoad } from "./types";

function outcomeOf(raw: RawLoad): PlanOutcome {
  if (raw.plan === null) {
    const message = raw.planError ?? "sam did not produce a plan";
    return { ok: false, message, flows: flowsFromAmbiguity(message) };
  }
  try {
    return { ok: true, plan: parsePlan(JSON.parse(raw.plan)) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error), flows: [] };
  }
}

/** Turns sam's raw output into typed data. Shared by every host that shells out to `sam`. */
export function toLoadResult(path: string, raw: RawLoad): LoadResult {
  return {
    path,
    diagnostics: raw.check === null ? [] : parseDiagnostics(JSON.parse(raw.check)),
    outcome: outcomeOf(raw),
  };
}
