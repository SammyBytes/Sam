import { Channel, invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { toLoadResult } from "./load";
import type { RawLoad, SamHost } from "./types";

/** Talks to the bundled `sam` through the Rust commands in `src-tauri`. */
export const tauriHost: SamHost = {
  samVersion: () => invoke<string>("sam_version"),
  openFlow: () => invoke<string | null>("open_flow"),
  async loadFlow(path, flow) {
    return toLoadResult(path, await invoke<RawLoad>("load_flow", { path, flow: flow ?? null }));
  },
  async inspectText(path, text, flow) {
    const raw = await invoke<RawLoad>("inspect_text", { path, text, flow: flow ?? null });
    return { ...toLoadResult(path, raw), ast: raw.ast ? (JSON.parse(raw.ast) as unknown) : null };
  },
  writeFlow: (path, text) => invoke<void>("write_flow", { path, text }),
  createProject: (name) => invoke<string | null>("create_project", { name }),
  listExamples: () => invoke<string[]>("list_examples"),
  readLayout: (path) => invoke<string | null>("read_layout", { path }),
  writeLayout: (path, text) => invoke<void>("write_layout", { path, text }),
  readFlow: (path) => invoke<string>("read_flow", { path }),
  unsetEnv: (names) => invoke<string[]>("unset_env", { names }),
  onFileDrag(handler) {
    // `over` only moves the pointer; the app needs enter, leave and drop.
    const stop = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "over") return;
      handler({ type: payload.type, paths: payload.type === "leave" ? [] : payload.paths });
    });
    return () => void stop.then((unlisten) => unlisten());
  },
  runFlow({ path, flow, args, dryRun }, onLine) {
    const onLineChannel = new Channel<string>();
    onLineChannel.onmessage = onLine;
    // Each run has its own id, so several can be in progress and each one cancelled on its own.
    const runId = crypto.randomUUID();
    const finished = invoke<void>("run_flow", { runId, path, flow: flow ?? null, args, dryRun, onLine: onLineChannel });
    return { finished, cancel: () => invoke<void>("cancel_run", { runId }) };
  },
};
