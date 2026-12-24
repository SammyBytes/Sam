// The tutorial: the person builds "shorten a long text" and then a flow of their own. Their actions move it on;
// there is no Next button. The script came out of ci/sam/onboarding-council.sb.
import { createSignal } from "solid-js";
import { select } from "../../actions/navigate";
import { centre } from "../../actions/pointer";
import { choose } from "../../actions/steps";
import { world } from "../../actions/navigate";
import { connect, patch } from "../../core/graph";
import { emptyFlow } from "../../core/presets";
import { dataFor } from "../../core/data";
import { askRun, run, setInput, setStandIn, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, list, now, setOpen, setSelected } from "../../state/store";
import { setPalette } from "../../state/ui";
import { fit } from "../../state/camera";
import { tr } from "../../i18n";
import { SHAPE_BEATS, type ShapeBeat, practice, shapeDone, shapeForMe } from "./shape";

export const BEATS = ["add", "join", "job", "data", "rehearse", "real", "free"] as const;
export type Beat = (typeof BEATS)[number] | ShapeBeat | "end" | "s-end";

/** The beats of the lesson a beat belongs to. */
export const lessonOf = (at: Beat): readonly Beat[] => (at.startsWith("s-") ? SHAPE_BEATS : BEATS);

export const [beat, setBeat] = createSignal<Beat | null>(null);
export const coaching = (): boolean => beat() !== null;

/** Whether a step's panel may open now: not before the lesson that is about it. */
export const mayOpen = (): boolean => !["add", "join", "rehearse", "real", "s-try"].includes(beat() ?? "");

/** The agents the menu found on this computer. */
export const found = (): string[] => new URLSearchParams(location.search).get("found")?.split(",").filter(Boolean) ?? [];
/** The one "do it for me" uses. */
export const helper = (): string => found()[0] ?? "claude";

export const agentStep = (): string | undefined => list().find((id) => flow().steps[id]?.kind === "agent");
export const otherStep = (): string | undefined => list().find((id) => !["agent", "start"].includes(flow().steps[id]!.kind));
export const prompt = (): string => flow().steps[agentStep() ?? ""]?.prompt ?? "";
export const joined = (): boolean => flow().links.some((l) => l.from === "start" && l.to === agentStep());
export const handed = (): boolean => /\{[^{}]+\.[^{}]+\}/.test(prompt());
const rehearsed = (): boolean => run().on && run().done && !run().real;

/** What is missing for the flow to shorten (or answer) the person's text, in the order it is built. */
export const missing = (): "add" | "join" | "job" | "data" | "rehearse" | null =>
  !agentStep() ? "add" : !joined() ? "join" : prompt().trim().length < 8 ? "job" : !handed() ? "data" : !rehearsed() ? "rehearse" : null;

export function done(at: Beat, cleared: boolean): boolean {
  if (at.startsWith("s-")) return at !== "s-end" && shapeDone(at as ShapeBeat);
  if (at === "add") return !!agentStep();
  if (at === "join") return joined();
  if (at === "job") return prompt().replace(/\{[^{}]*\}/g, "").trim().length >= 8;
  if (at === "data") return handed();
  if (at === "rehearse") return rehearsed();
  if (at === "real") return !!run().real && run().done && !run().error;
  if (at === "free") return cleared && missing() === null;
  return false;
}

export function startCoach(chapter = 1): void {
  if (chapter === 2) {
    practice(helper());
    setTimeout(fit, 420);
    return void setBeat("s-fields");
  }
  // the example on the Input card is the one this lesson is about
  setInput(tr("coach-sample"));
  setStandIn(tr("coach-answer"));
  setBeat("add");
}

export function stopCoach(): void {
  setStandIn();
  setBeat(null);
}

export function advance(): void {
  const at = beat();
  if (!at || at === "end" || at === "s-end") return;
  const beats = lessonOf(at);
  const next: Beat = beats[beats.indexOf(at) + 1] ?? (beats === BEATS ? "end" : "s-end");
  // what comes after a run starts on the board again
  if (at === "rehearse" || at === "real") stopRun();
  if (next === "join" || next === "rehearse" || next.startsWith("s-")) { setOpen(false); setSelected(null); }
  setBeat(next);
  // lesson 2 grows to the right: the whole flow back in view, once the panel is gone
  if (next.startsWith("s-")) setTimeout(fit, 420);
}

/** Where a new card goes when the tutorial puts it: a little to the right of the middle. */
export function addStep(screen: { x: number; y: number }): void {
  setPalette({ at: centre(world(screen.x, screen.y)), screen });
}

export function doItForMe(at: Beat, spot: { x: number; y: number }, sample: string): void {
  if (at.startsWith("s-")) return shapeForMe(at as ShapeBeat, spot, helper());
  const agent = agentStep();
  if (at === "add") {
    choose(`ai-${helper()}`, { at: centre(world(spot.x, spot.y)), screen: spot });
    setOpen(false);
  } else if (at === "join" && agent) change((f) => connect(f, "start", "next", agent));
  else if (at === "job" && agent) {
    select(agent, true);
    change((f) => patch(f, agent, { prompt: tr("coach-example") }));
  } else if (at === "data" && agent) {
    const own = dataFor(now(), agent).find((d) => d.step.id === "start");
    if (own) change((f) => patch(f, agent, { prompt: `${f.steps[agent]!.prompt.trim()} {${own.ref}}` }));
  } else if (at === "rehearse") {
    setOpen(false);
    void startRun(now(), sample.trim() || tr("coach-sample"), {});
  }
}

export function clearBoard(): void {
  stopRun();
  setOpen(false);
  setSelected(null);
  change(() => emptyFlow());
  setInput(tr("coach-note"));
  setStandIn(tr("coach-reply"));
}

export { askRun };
