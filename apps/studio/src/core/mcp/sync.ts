import { invoke } from "@tauri-apps/api/core";
import { tr } from "../../i18n";
import { disk } from "../../state/disk";
import { problems } from "../rules";
import { toSb } from "../sb";
import { type Flow } from "../types";
import { tokenKey, validServers } from "./problems";

/**
 * Saves the flow and writes the lock file of its servers. Only the names of the keys cross to the native side.
 * `keepOld` is the same as in any save: the drawing that is there could not be read.
 */
export async function syncMcp(folder: string, name: string, flow: Flow, git: boolean, keepOld = false): Promise<string> {
  // a flow with problems would leave cards or servers out of the last working `.sb`
  if (problems(flow).length) throw new Error(tr("mcp-sync-incomplete"));
  const keys = validServers(flow).filter((s) => s.token).map((s) => tokenKey(s.name));
  const args = { folder, name, flow: JSON.stringify(flow, null, 2), sb: toSb(flow, { git }), keys };
  const sync = () => invoke<string>("sync_mcp", args);
  const project = disk();
  if (!project) return sync();
  // the usual save tells the person about the copies it makes; the sync waits its turn behind it
  project.save(folder, name, args.flow, args.sb, keepOld);
  return project.after(folder, sync);
}
