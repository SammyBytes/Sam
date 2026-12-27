import { invoke } from "@tauri-apps/api/core";
import { toSb } from "../sb";
import { type Flow } from "../types";
import { tokenKey, validServers } from "./problems";

/** Saves the flow and writes the lock file of its servers. Only the names of the keys cross to the native side. */
export function syncMcp(folder: string, name: string, flow: Flow, git: boolean): Promise<string> {
  const keys = validServers(flow).filter((s) => s.token).map((s) => tokenKey(s.name));
  return invoke<string>("sync_mcp", { folder, name, flow: JSON.stringify(flow, null, 2), sb: toSb(flow, { git }), keys });
}
