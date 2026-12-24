// Lesson 2: the shape of an answer. A message comes in; the agent fills named boxes, and the flow decides and
// replies with them. The script came out of ci/sam/onboarding-council.sb.
import { select, world } from "../../actions/navigate";
import { centre } from "../../actions/pointer";
import { choose } from "../../actions/steps";
import { insert } from "../../core/compose";
import { patch } from "../../core/graph";
import { emptyFlow, presets } from "../../core/presets";
import { dataFor } from "../../core/data";
import { field } from "../../core/schema";
import type { Flow, Step } from "../../core/types";
import { run, setInput, setStandIn, startRun, stopRun } from "../../state/rehearsal";
import { change, flow, now, setOpen, setSelected } from "../../state/store";
import { tr } from "../../i18n";

export const SHAPE_BEATS = ["s-fields", "s-decide", "s-detail", "s-use", "s-try"] as const;
export type ShapeBeat = (typeof SHAPE_BEATS)[number];

const after = (f: Flow, id: string | undefined, out: string): Step | undefined => f.steps[f.links.find((l) => l.from === id && l.out === out)?.to ?? ""];
/** The agent that reads the message: the one right after the input. */
export const reader = (): Step | undefined => after(flow(), "start", "next");
export const question = () => reader()?.fields.find((f) => f.type === "boolean");
export const detail = () => reader()?.fields.find((f) => f.type === "string");
export const fork = (): Step | undefined => { const s = after(flow(), reader()?.id, "next"); return s?.kind === "if" ? s : undefined; };
export const replier = (): Step | undefined => { const s = after(flow(), fork()?.id, "yes"); return s?.kind === "agent" ? s : undefined; };
/** How a later step names a box of the reader's answer. */
const ref = (name: string | undefined): string => `${reader()?.name}.${name}`;

export function shapeDone(at: ShapeBeat): boolean {
  if (at === "s-fields") return !!question();
  if (at === "s-decide") return !!question() && fork()?.cond.ref === ref(question()!.name);
  if (at === "s-detail") return !!detail();
  if (at === "s-use") {
    // what to write, and the detail to write it about
    const said = replier()?.prompt ?? "";
    return !!detail() && said.includes(`{${ref(detail()!.name)}}`) && said.replace(/\{[^{}]*\}/g, "").trim().length >= 8;
  }
  return run().on && run().done && !run().real;
}

/** A practice flow that only reads the message: what the lesson builds on. Undo brings back what was there. */
export function practice(agent: string): void {
  stopRun();
  setOpen(false);
  setSelected(null);
  const made = insert(emptyFlow(), `ai-${agent}`, { x: 420, y: 0 }, { id: "start", out: "next" }, { name: tr("s-reader") });
  const input = dataFor(made.flow, made.id).find((d) => d.step.id === "start")!.ref;
  change(() => patch(made.flow, made.id, { prompt: `${tr("s-reader-job")} {${input}}` }));
  setInput(tr("s-message"));
  // the detail and the reply that uses it are told apart, so the rehearsal shows the detail arriving
  setStandIn((step, f) => (f.type === "string" && !f.list ? tr(step === reader()?.id ? "s-stand-detail" : "s-stand-reply") : undefined));
}

/** Runs the practice flow with the answer to the question set, to see that way light up. */
export function tryWay(yes: boolean): void {
  setOpen(false);
  setSelected(null);
  void startRun(now(), tr("s-message"), { [ref(question()!.name)]: yes });
}

export function shapeForMe(at: ShapeBeat, spot: { x: number; y: number }, agent: string): void {
  const read = reader();
  const where = { at: centre(world(spot.x, spot.y)), screen: spot };
  const add = (type: "boolean" | "string", name: string) => {
    if (!read) return;
    change((f) => patch(f, read.id, { fields: [...f.steps[read.id]!.fields, field(name, type)] }));
    select(read.id, true);
  };
  if (at === "s-fields") add("boolean", tr("s-question"));
  else if (at === "s-detail") add("string", tr("s-detail-name"));
  else if (at === "s-decide" && read) choose(presets().find((p) => p.kind === "if")!.key, { ...where, from: { id: read.id, out: "next" } });
  else if (at === "s-use") {
    const split = fork();
    if (split && !replier()) choose(`ai-${agent}`, { ...where, from: { id: split.id, out: "yes" } });
    const next = replier();
    if (next && detail()) change((f) => patch(f, next.id, { prompt: `${tr("s-reply-job")} {${ref(detail()!.name)}}` }));
  } else if (at === "s-try") tryWay(true);
}
