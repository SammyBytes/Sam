// What a card is really allowed beyond files, shared by the `.sb`, the inspector and the closed card.

import { providerOf } from "./providers";
import { type Flow, type Step } from "./types";

export type Grants = { commands: boolean; web: boolean };

/** A command can write, so it needs a card that may change files. */
export const mayRunCommands = (step: Step): boolean => Boolean(providerOf(step.provider).canWrite) && step.writes !== "";

/** Flows without an edition keep the language's old behaviour, where nothing is granted card by card. */
export function grantsOf(flow: Flow, step: Step): Grants {
  if (!flow.edition || !providerOf(step.provider).local) return { commands: false, web: false };
  return { commands: Boolean(step.commands) && mayRunCommands(step), web: Boolean(step.web) };
}
