// The text being written for the next run is kept: closing the sheet, or the app, must not lose it.
import { SAMPLE } from "../core/samples";
import { flowName } from "./disk";
import { run, setInput } from "./rehearsal";
import { project } from "./store";

const slot = () => `sam-studio:draft:${project ?? ""}:${flowName}`;

/** What the person last wrote, unless they already wrote something this time. */
export function draft(): string {
  const now = run().input;
  return now !== SAMPLE ? now : (localStorage.getItem(slot()) ?? now);
}

export function keepDraft(text: string): void {
  setInput(text);
  localStorage.setItem(slot(), text);
}
