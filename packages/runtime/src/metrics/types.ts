import type { RunnerUsage } from "../usage/usage";

export interface StepMetrics {
  kind: "agent" | "check";
  name: string;
  runner?: string;
  model?: string;
  ok: boolean;
  duration_ms: number;
  /** Every retry, `verify_retries` among them. */
  retries: number;
  verify_retries: number;
  error?: string;
  /** `null` when the runner reported nothing. */
  usage: RunnerUsage | null;
}

export interface RunMetrics {
  v: 1;
  time: string;
  run: string;
  sam: string;
  flow: string;
  file: string;
  /** Short hash of the source, so a change of prompt or flow shows. */
  source: string;
  ok: boolean;
  error?: string;
  duration_ms: number;
  steps: StepMetrics[];
}
