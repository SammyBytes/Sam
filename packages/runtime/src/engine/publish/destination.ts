import type { AgentError } from "../../errors";
import type { Result } from "../../result";
import type { ForgeSessionInfo } from "../capabilities";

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
