// The lines `sam run --events-verbose` prints, as far as the editor needs them. Anything else is ignored.
import { bodyOf } from "./graph";
import { type Flow } from "./types";

export type RunEvent =
  | { type: "step:start"; name: string; prompt: string }
  | { type: "step:retry"; name: string; reason: string }
  | { type: "step:end"; name: string; ok: boolean; output: unknown; error: string; cost: number | null }
  | { type: "run:end"; ok: boolean; result: unknown; error: string; cost: number | null };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const why = (v: unknown): string => (isObj(v) ? str(v.message) || str(v.code) : "");
const costOf = (v: unknown): number | null => {
  const totals = isObj(v) && isObj(v.totals) ? v.totals : v;
  return isObj(totals) && typeof totals.costUsd === "number" ? totals.costUsd : null;
};

export function readEvent(line: string): RunEvent | null {
  let e: unknown;
  try {
    e = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObj(e)) return null;
  const name = str(e.name);
  if (e.type === "step:start" && name) return { type: e.type, name, prompt: str(e.prompt) };
  if (e.type === "step:retry" && name) return { type: e.type, name, reason: str(e.reason) };
  if (e.type === "step:end" && name) return { type: e.type, name, ok: e.ok === true, output: e.output, error: why(e.error), cost: costOf(e.usage) };
  if (e.type === "run:end") {
    return { type: e.type, ok: e.ok === true, result: e.result, error: why(e.error), cost: costOf(e.usage) };
  }
  return null;
}

/** The most Claude agents may spend, as written in the file. `open` when something repeats an unknown number of times. */
export function spendingCap(flow: Flow): { usd: number; open: boolean } {
  let usd = 0;
  let open = false;
  for (const s of Object.values(flow.steps)) {
    if (s.kind !== "agent" || s.provider !== "claude") continue;
    let times = 1;
    for (const loop of Object.values(flow.steps)) {
      if ((loop.kind !== "repeat" && loop.kind !== "each") || !bodyOf(flow, loop.id).includes(s.id)) continue;
      if (loop.kind === "repeat") times *= loop.rounds;
      else open = true;
    }
    usd += s.budget * times;
  }
  return { usd: Math.round(usd * 100) / 100, open };
}
