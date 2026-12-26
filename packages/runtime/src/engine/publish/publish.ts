import { err } from "../../result";
import type { PublishOutcome, PublishText } from "./destination";
import { publishCopy, type PublishHost } from "./publishCopy";
import { publishDocument } from "./publishDocument";

/**
 * `publish Name(title, body)`: hands the text to whatever `Name` declares. A new
 * kind of destination is a new case here; the language does not change.
 */
export async function publish(host: PublishHost, name: string, text: PublishText, signal?: AbortSignal): Promise<PublishOutcome> {
  const capability = host.capabilities.get(name);
  if (capability?.kind === "document") return publishDocument(host, capability, text, signal);
  if (capability?.kind === "vcs") return publishCopy(host, capability, text, signal);
  return err({ code: "CAPABILITY_ERROR", agentName: `publish ${name}`, capability: name, message: `'${name}' is not something a flow can publish.` });
}
