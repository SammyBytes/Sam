// The values a card's summary names but has no room to show.

import { pretty, says } from "./data";
import { type Flow } from "./types";
import { tr } from "../i18n";

export const TOKEN = /(\{[^{}]+\.[^{}]+\})/;

export const refsIn = (text: string): string[] =>
  text.split(TOKEN).filter((part) => TOKEN.test(part)).map((part) => part.slice(1, -1));

/** `middles` is where each value sits from the top of the summary; null when the summary is not shown at all. */
export function cutOff(refs: string[], middles: number[] | null, height: number): string[] {
  return [...new Set(refs.filter((_, i) => middles === null || middles[i]! >= height))];
}

const nameOf = (flow: Flow, ref: string): string => {
  const check = Object.values(flow.steps).some((s) => s.kind === "check" && ref === `${s.name}.ok`);
  return check ? says(ref) : pretty(ref);
};

export function cutMarker(flow: Flow, refs: string[]): { mark: string; title: string } | undefined {
  if (!refs.length) return undefined;
  const names = refs.map((ref) => nameOf(flow, ref)).join(", ");
  return { mark: tr("cut-mark", { n: refs.length }), title: tr("cut-title", { names }) };
}
