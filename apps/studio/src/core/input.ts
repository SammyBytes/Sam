// Whether the text written at run time reaches any agent: typing it for nobody is wasted.
import { everyAgent } from "./limits";
import { dataFor } from "./data";
import type { Flow } from "./types";

export function inputReaches(flow: Flow): boolean {
  const start = flow.steps.start!;
  const mention = `{${start.name}.`;
  const named = Object.values(flow.steps).some((s) => s.prompt?.includes(mention) || s.api?.url.includes(mention) || (s.api?.body && "ref" in s.api.body && s.api.body.ref.startsWith(`${start.name}.`)));
  // an agent with no instructions is handed the latest data there is, which may be the text itself
  return named || everyAgent(flow).some((a) => !a.prompt && (dataFor(flow, a.id).at(-1)?.step.id ?? "start") === "start");
}

/** The first agent of the flow gets the text at the end of its instructions. */
export function giveInput(flow: Flow): Flow {
  const start = flow.steps.start!;
  const agent = Object.values(flow.steps).find((s) => s.kind === "agent");
  if (!agent) return flow;
  const ref = `{${start.name}.${start.fields[0]!.name}}`;
  return { ...flow, steps: { ...flow.steps, [agent.id]: { ...agent, prompt: `${agent.prompt}\n\n${ref}` } } };
}
