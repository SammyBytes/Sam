import { Channel, invoke } from "@tauri-apps/api/core";
import { toLoadResult } from "./load";
import type { RawLoad, SamHost } from "./types";

/** Talks to the bundled `sam` through the Rust commands in `src-tauri`. */
export const tauriHost: SamHost = {
  samVersion: () => invoke<string>("sam_version"),
  openFlow: () => invoke<string | null>("open_flow"),
  async loadFlow(path, flow) {
    return toLoadResult(path, await invoke<RawLoad>("load_flow", { path, flow: flow ?? null }));
  },
  runFlow({ path, flow, args, dryRun }, onLine) {
    const onLineChannel = new Channel<string>();
    onLineChannel.onmessage = onLine;
    const finished = invoke<void>("run_flow", { path, flow: flow ?? null, args, dryRun, onLine: onLineChannel });
    return { finished, cancel: () => invoke<void>("cancel_run") };
  },
};
