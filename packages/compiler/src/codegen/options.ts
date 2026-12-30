import type { McpLockFile } from "./mcpLock";

export interface CodegenOptions {
  zodImportPath?: string;
  runtimeImportPath?: string;
  useGlobalRuntime?: boolean;
  /**
   * Absolute directory of the `.sb` source file. Required when an agent uses
   * `system_prompt_file` so the path can be resolved safely relative to it.
   */
  sourceDir?: string;
  /**
   * Tag every agent call, check and control-flow node with its stable id and
   * emit `sam.mark` markers, for `sam run --events`. Off by default so normal
   * output and compiled binaries stay unchanged.
   */
  instrument?: boolean;
  /**
   * Project policy written into the program, so compiled output keeps it
   * without reading `sam.toml`.
   */
  apiAllowedHosts?: readonly string[];
  requireApproval?: boolean;
  mcpAllowedHosts?: readonly string[];
  /** `[store]` of `sam.toml`. */
  storePolicy?: { encrypt?: "sensitive" | "all"; keyEnv?: string; directory?: string; allowGrants?: boolean };
  /** The reviewed types of the tools a flow calls (`sam mcp sync`). */
  mcpLock?: McpLockFile;
}
