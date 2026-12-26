import type { AgentError } from "../../errors";
import { err, type Result } from "../../result";
import type { ForgeSessionInfo } from "../capabilities";

/** Asks a person, showing exactly what would be published. */
export type Confirm = (question: string, data: unknown, signal?: AbortSignal) => Promise<boolean>;

export interface PublishText {
  title: string;
  body: string;
}

/**
 * What every destination gives back: where the result can be found, whether
 * that is a pull request, a branch or a file.
 */
export interface Published {
  location: string;
}

export type PublishOutcome = Result<Published & { forge?: ForgeSessionInfo }, AgentError>;

/** Nothing was published because nobody said yes. */
export function denied(destination: string): PublishOutcome {
  return err({ code: "APPROVAL_DENIED", agentName: `publish ${destination}`, message: `'publish ${destination}' was not approved; nothing was published.` });
}
