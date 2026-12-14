import { runCheck } from "@sam-lang/runtime";
import type { DryRunCollector } from "./dryRun";
import {
  outcomeFor,
  type DryRunOutcomePolicy,
  type SyntheticOutcome,
} from "./dryRunPolicy";

const PASS = {
  default: "pass" as const,
  overrides: new Map<string, SyntheticOutcome>(),
};

/**
 * Replaces `check` execution with a recorded, non-executing result.
 *
 * @param collector - Sink for planned commands.
 * @param policy - Outcomes for each check; defaults to every check passing.
 * @returns A `runCheck`-compatible function that never spawns a process.
 */
export function createDryRunCheck(
  collector: DryRunCollector,
  policy?: DryRunOutcomePolicy,
): typeof runCheck {
  return async (spec, _options) => {
    const outcome = outcomeFor(policy?.checks ?? PASS, spec.name);
    collector.record({
      kind: "check",
      ...(spec.name === undefined ? {} : { name: spec.name }),
      command: spec.command,
      cwd: spec.cwd,
      timeoutMs: spec.timeoutMs,
      outcome,
    });

    if (outcome === "fail") {
      return {
        ok: false,
        exit_code: 1,
        output_tail: `dry-run: forced failure for check '${spec.name ?? spec.command}'.`,
      };
    }
    return { ok: true, exit_code: 0, output_tail: "" };
  };
}
