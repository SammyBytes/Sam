// Where the person is in the course: which lesson, which step, and what comes next.
import { createSignal } from "solid-js";
import { emptyFlow } from "../../core/presets";
import { setInput, setStandIn, stopRun } from "../../state/rehearsal";
import { change, setOpen, setSelected } from "../../state/store";
import { fit } from "../../state/camera";
import { COURSE, type CourseStep, practise } from "./course";

/** A step of a lesson, or its closing note (`at` one past the last). */
export type Beat = { lesson: number; at: number };

export const [beat, setBeat] = createSignal<Beat | null>(null);
export const coaching = (): boolean => beat() !== null;
export const LAST = COURSE.length;

export const stepOf = (at: Beat | null): CourseStep | undefined => (at ? COURSE[at.lesson - 1]?.steps[at.at] : undefined);
export const stepsIn = (lesson: number): number => COURSE[lesson - 1]!.steps.length;

/** Whether a step's panel may open now: only when the lesson is about it. */
export const mayOpen = (): boolean => { const step = stepOf(beat()); return !step || !!step.panel; };

/** The agents the menu found on this computer. */
export const found = (): string[] => new URLSearchParams(location.search).get("found")?.split(",").filter(Boolean) ?? [];
/** The one the lessons build with. */
export const helper = (): string => found()[0] ?? "claude";

const DONE = "sam-course";
/** The lessons finished at least once. */
export const finished = (): number[] => { try { return JSON.parse(localStorage.getItem(DONE) ?? "[]") as number[]; } catch { return []; } };

// the whole flow back in view once the panel is gone
const settle = () => setTimeout(fit, 420);

export function startCoach(lesson = 1): void {
  const at = { lesson: lesson >= 1 && lesson <= LAST ? lesson : 1, at: 0 };
  practise(at.lesson, helper());
  setBeat(at);
  stepOf(at)?.enter?.();
  settle();
}

export function stopCoach(): void {
  setStandIn();
  setBeat(null);
}

export function advance(): void {
  const at = beat();
  const current = stepOf(at);
  if (!at || !current) return;
  const next = { lesson: at.lesson, at: at.at + 1 };
  const coming = stepOf(next);
  if (current.try || current.real) stopRun();
  if (!coming?.keep) { setOpen(false); setSelected(null); settle(); }
  if (!coming) localStorage.setItem(DONE, JSON.stringify([...new Set([...finished(), at.lesson])]));
  coming?.enter?.();
  setBeat(next);
}

/** Leaves the last lesson for an empty board of one's own. */
export function buildOwn(): void {
  stopCoach();
  stopRun();
  setOpen(false);
  setSelected(null);
  setInput("");
  change(() => emptyFlow());
  settle();
}

const TUTORIAL_FOLDER = "sam-tutorial-folder";
/** Work done outside a lesson makes the tutorial's folder the person's own: the next lesson gets another. */
export function keepOwnWork(folder: string): void {
  if (localStorage.getItem(TUTORIAL_FOLDER) === folder) localStorage.removeItem(TUTORIAL_FOLDER);
}
