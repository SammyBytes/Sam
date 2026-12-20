import { createSignal } from "solid-js";
import type { SamHost } from "../host";

export type SamStatus = { status: "idle" | "ok" | "error"; text: string };

/** Whether the bundled `sam` answers, and which version it is. */
export function createSamStatus(host: SamHost) {
  const [status, setStatus] = createSignal<SamStatus>({ status: "idle", text: "sam" });
  host.samVersion().then(
    (version) => setStatus({ status: "ok", text: `sam ${version}` }),
    () => setStatus({ status: "error", text: "sam unavailable" }),
  );
  return status;
}
