// Whether the line between two agents carries no data.

import { type Datum, dataFor } from "./data";
import { memoryOf } from "./rules";
import { type Flow } from "./types";

/** What the written file hands a step: what its instructions name or, with none at all, the last data before it. */
function passed(flow: Flow, id: string): Datum[] {
  const { prompt } = flow.steps[id]!;
  const data = dataFor(flow, id);
  // the notes of a repetition become instructions, so nothing is passed for lack of them
  if (!prompt && !memoryOf(flow, id)) return data.slice(-1);
  return data.filter((d) => prompt.includes(`{${d.ref}}`));
}

export function silent(flow: Flow, from: string, to: string): boolean {
  if (flow.steps[from]?.kind !== "agent" || flow.steps[to]?.kind !== "agent") return false;
  return !passed(flow, to).some((d) => d.step.id === from);
}
