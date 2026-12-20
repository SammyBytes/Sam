import { invoke } from "@tauri-apps/api/core";
import { toLoadResult } from "./load";
import type { RawLoad, SamHost } from "./types";

/** Talks to the bundled `sam` through the Rust commands in `src-tauri`. */
export const tauriHost: SamHost = {
  samVersion: () => invoke<string>("sam_version"),
  openFlow: () => invoke<string | null>("open_flow"),
  async loadFlow(path, flow) {
    return toLoadResult(path, await invoke<RawLoad>("load_flow", { path, flow: flow ?? null }));
  },
};
