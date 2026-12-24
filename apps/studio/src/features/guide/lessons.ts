// The tutorial: the person builds a small flow and each step moves on once it is done.
// Nothing is covered, so everything stays usable; what to use next is marked through `body[data-coach]`.
import { createSignal } from "solid-js";
import { patch } from "../../core/graph";
import { run } from "../../state/rehearsal";
import { change, flow, list } from "../../state/store";
import { palette } from "../../state/ui";
import { tr } from "../../i18n";

export const agentStep = (): string | undefined => list().find((id) => flow().steps[id]?.kind === "agent");
const prompt = () => flow().steps[agentStep() ?? ""]?.prompt ?? "";

export const LESSONS = [
  { id: "add", text: () => (palette() ? "coach-pick" : "coach-add"), done: () => !!agentStep() },
  { id: "join", text: () => "coach-join", done: () => flow().links.some((l) => l.from === "start" && l.to === agentStep()) },
  { id: "prompt", text: () => "coach-prompt", done: () => prompt().trim().length >= 8 },
  { id: "data", text: () => "coach-data", done: () => /\{[^{}]+\.[^{}]+\}/.test(prompt()) },
  { id: "run", text: () => "coach-run", done: () => run().on },
  { id: "end", text: () => "coach-end", done: () => false },
] as const;

export const [lesson, setLesson] = createSignal<number | null>(null);
export const coaching = (): boolean => lesson() !== null;

export function startCoach(): void {
  setLesson(0);
}

export function stopCoach(): void {
  setLesson(null);
}

export function writeExample(): void {
  const id = agentStep();
  if (id) change((f) => patch(f, id, { prompt: tr("coach-example") }));
}
