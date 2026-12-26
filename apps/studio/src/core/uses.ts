// Who reads each part of a step's answer, so the person sees what a field is for.
import { type Flow, type Step } from "./types";

const reads = (s: Step, ref: string): boolean => s.prompt.includes(`{${ref}}`) || s.list === ref || s.result === ref || s.cond.ref === ref;

export const uses = (flow: Flow, id: string): { field: string; by: string[] }[] => {
  const step = flow.steps[id]!;
  return step.fields.map((f) => ({ field: f.name, by: Object.values(flow.steps).filter((s) => s.id !== id && reads(s, `${step.name}.${f.name}`)).map((s) => s.name) }));
};
