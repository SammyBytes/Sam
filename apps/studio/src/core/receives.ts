// What a step receives: the data of earlier steps, and which of it its instructions name.

import { type Datum, dataFor, nearestData, pretty, says } from "./data";
import { defaultFor, SAMPLE, sample, show } from "./samples";
import { type Field, field } from "./schema";
import { type Flow } from "./types";
import { tr } from "../i18n";

export type Received = { ref: string; label: string; chosen: boolean; example: string };
export type Group = { name: string; items: Received[] };

const token = (ref: string) => `{${ref}}`;

const has = (prompt: string, ref: string) => prompt.includes(token(ref));

export const choose = (prompt: string, ref: string): string =>
  has(prompt, ref) ? prompt : prompt ? `${prompt}\n${token(ref)}` : token(ref);

/** Takes the reference out of a line, with the space it would leave doubled or dangling. */
function cut(line: string, ref: string): string {
  for (let at = line.indexOf(token(ref)); at >= 0; at = line.indexOf(token(ref))) {
    let before = line.slice(0, at);
    let rest = line.slice(at + token(ref).length);
    if (rest.startsWith(" ") && (!before || before.endsWith(" "))) rest = rest.slice(1);
    else if (!rest && before.endsWith(" ")) before = before.slice(0, -1);
    line = before + rest;
  }
  return line;
}

export const unchoose = (prompt: string, ref: string): string =>
  prompt
    .split("\n")
    .flatMap((line) => {
      if (!has(line, ref)) return [line];
      const left = cut(line, ref);
      return left.trim() ? [left] : [];
    })
    .join("\n");

export const toggle = (prompt: string, ref: string): string => (has(prompt, ref) ? unchoose(prompt, ref) : choose(prompt, ref));

export const toggleAll = (prompt: string, refs: string[]): string =>
  refs.reduce(refs.every((ref) => has(prompt, ref)) ? unchoose : choose, prompt);

/** A made-up value of one piece of data, as the run would hand it over. */
function valueOf(flow: Flow, datum: Datum): unknown {
  const { step } = datum;
  if (step.kind === "start") return SAMPLE;
  if (step.kind === "check") return defaultFor(flow, datum.ref);
  if (step.kind === "each" && datum.field === step.item) return itemOf(flow, datum);
  const own = step.kind === "agent" ? step.fields.find((f) => f.name === datum.field) : undefined;
  return madeUp(flow, datum, own ?? field(datum.field, "string", { list: datum.type === "array" }));
}

/** The first thing of the list a "for each" goes through. */
function itemOf(flow: Flow, datum: Datum): unknown {
  const list = dataFor(flow, datum.step.id).find((d) => d.ref === datum.step.list);
  const value = list ? valueOf(flow, list) : undefined;
  return (Array.isArray(value) ? value[0] : undefined) ?? madeUp(flow, datum, field(datum.field, "string"));
}

function madeUp(flow: Flow, datum: Datum, shape: Field): unknown {
  const read = datum.step.prompt.replace(/\{[^{}]+\}/g, "");
  const context = { input: SAMPLE, read, round: 0, loop: false, writes: false, changes: datum.step.writes !== "" };
  const yes = shape.type === "boolean" && !shape.list && defaultFor(flow, datum.ref);
  return sample(shape, yes, context);
}

const exampleOf = (flow: Flow, datum: Datum): string => show(valueOf(flow, datum)) || tr("show-none");

const labelOf = (datum: Datum): string => (datum.step.kind === "check" ? says(datum.ref) : pretty(datum.ref));

export function receives(flow: Flow, id: string) {
  const prompt = flow.steps[id]!.prompt;
  const groups = new Map<string, Group>();
  for (const datum of dataFor(flow, id)) {
    const group = groups.get(datum.step.id) ?? { name: datum.step.name, items: [] };
    group.items.push({ ref: datum.ref, label: labelOf(datum), chosen: has(prompt, datum.ref), example: exampleOf(flow, datum) });
    groups.set(datum.step.id, group);
  }
  const list = [...groups.values()];
  const unused = list.length > 0 && !list.some((g) => g.items.some((i) => i.chosen));
  return { groups: list, unused, first: nearestData(flow, id)[0] };
}
