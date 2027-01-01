// What the menu needs from the computer. In the app it is the native commands; in a browser, a made-up disk for trying it out.
import { getVersion } from "@tauri-apps/api/app";
import { Channel, invoke } from "@tauri-apps/api/core";
import { SAMPLE, freeName } from "./projects";

/** An agent that may be installed on this computer. */
export type Agent = { id: "claude" | "antigravity" | "opencode" | "ollama"; installed: boolean; version: string | null; running: boolean | null; models?: string[] };

export type Running = { done: Promise<void>; stop: () => void; answer: (id: number, approved: boolean) => void };

/** An agent's copy of the project: its branch and what it has done. */
export type Change = { path: string; branch: string; base: string; commits: string[]; files: { path: string; status: string; added: number; removed: number }[];
  /** On the run's shared copy: who committed which files, in order, and what is not committed yet. */
  steps: { agent: string; files: string[] }[]; pending: string[] };

export type Backend = {
  hasHistory: (folder: string) => Promise<boolean>;
  changes: (folder: string) => Promise<Change[]>;
  diff: (folder: string, copy: string, file: string) => Promise<string>;
  apply: (folder: string, copy: string) => Promise<void>;
  discard: (folder: string, copy: string) => Promise<void>;
  /** Saves the flow and runs it for real; `wanted` names the saved key that fills each variable. */
  runProject: (folder: string, run: { name: string; flow: string; sb: string; work?: string; input: string; wanted: Record<string, string>; tokenLimit?: number; onTokenLimit?: "warn" }, onLine: (line: string) => void) => Running;
  /** Runs a `.sb` where it is, or rehearses it (`dry`: no agent or command runs). The file is not written. */
  runSb: (run: { path: string; flow: string; args: string[]; dry: boolean; wanted: Record<string, string> }, onLine: (line: string) => void) => Running;
  detectAgents: () => Promise<Agent[]>;
  quota: () => Promise<string>;
  antigravityModels: () => Promise<string[]>;
  saveKey: (name: string, value: string) => Promise<void>;
  removeKey: (name: string) => Promise<void>;
  /** Which of these are in the keychain. Values are never given back. */
  savedKeys: (names: string[]) => Promise<string[]>;
  /** The models a service lists. The address and key are named, never given. */
  listModels: (url: string | null, urlFrom: string | null, key: string | null) => Promise<string[]>;
  /** The newer version there is to install, if any. */
  checkUpdate: () => Promise<string | null>;
  /** Downloads it and checks its signature. */
  downloadUpdate: () => Promise<void>;
  /** Installs what was downloaded and opens the app again. */
  installUpdate: () => Promise<void>;
  demo: boolean;
  /** The app's own version; unknown in a browser unless the address says one. */
  version: () => Promise<string | null>;
  home: () => Promise<string>;
  defaultFolder: () => Promise<string>;
  pickFolder: () => Promise<string | null>;
  folderNames: (parent: string) => Promise<string[]>;
  pickFiles: (folder: string) => Promise<string[]>;
  folderInfo: (folder: string) => Promise<{ files: number; unsaved: number }>;
  saveAs: (name: string, content: string) => Promise<{ path: string; folder: string } | null>;
  attach: (folder: string, paths: string[]) => Promise<{ folder: string | null; files: string[]; copied: string[] }>;
  /** Returns the path of the new project's folder, which may carry a number if the name was taken. */
  createProject: (parent: string, name: string) => Promise<string>;
  exist: (paths: string[]) => Promise<boolean[]>;
  show: (path: string) => Promise<void>;
  /** A `.sb` to look at; `null` if the person closed the dialog. */
  pickSb: () => Promise<string | null>;
  readSb: (path: string) => Promise<string>;
  /** Its structure, as `sam ast` prints it. Nothing in the file is run. */
  parseSb: (path: string) => Promise<string>;
  /** Writes `after` over the file, only if it still says `before` and `sam check` accepts it. */
  saveSb: (path: string, before: string, after: string) => Promise<void>;
  /** `name` is the flow's file name; empty for the project's first one. */
  readFlow: (folder: string, name: string) => Promise<string | null>;
  /** Returns the names of the copies it had to make before writing. */
  saveFlow: (folder: string, name: string, flow: string, sb: string | null, keepOld: boolean) => Promise<string[]>;
  listFlows: (folder: string) => Promise<{ name: string; flow: string }[]>;
  removeFlow: (folder: string, name: string) => Promise<void>;
  saveRun: (folder: string, name: string, at: number, record: string) => Promise<void>;
  /** The past runs of a flow, newest first. */
  runs: (folder: string, name: string) => Promise<string[]>;
};

const native: Backend = {
  demo: false,
  version: getVersion,
  checkUpdate: () => invoke<string | null>("check_update"),
  downloadUpdate: () => invoke<void>("download_update"),
  installUpdate: () => invoke<void>("install_update"),
  hasHistory: (folder) => invoke<boolean>("project_has_history", { folder }),
  // git's copies and the folder ones `sam` keeps
  changes: async (folder) => [...(await invoke<Change[]>("agent_changes", { folder })), ...(JSON.parse(await invoke<string>("folder_changes", { folder })) as Change[])],
  diff: (folder, copy, file) => invoke<string>("change_diff", { folder, copy, file }),
  apply: (folder, copy) => invoke<void>("apply_changes", { folder, copy }),
  discard: (folder, copy) => invoke<void>("discard_changes", { folder, copy }),
  runProject: (folder, run, onLine) => {
    const channel = new Channel<string>();
    channel.onmessage = onLine;
    const runId = crypto.randomUUID();
    return {
      done: invoke<void>("run_project", { runId, folder, ...run, onLine: channel }),
      stop: () => void invoke("cancel_run", { runId }),
      answer: (id, approved) => void invoke("answer_run", { runId, id, approved }),
    };
  },
  runSb: (run, onLine) => {
    const channel = new Channel<string>();
    channel.onmessage = onLine;
    const runId = crypto.randomUUID();
    return {
      done: invoke<void>("run_sb", { runId, ...run, onLine: channel }),
      stop: () => void invoke("cancel_run", { runId }),
      answer: (id, approved) => void invoke("answer_run", { runId, id, approved }),
    };
  },
  saveKey: (name, value) => invoke<void>("save_key", { name, value }),
  removeKey: (name) => invoke<void>("remove_key", { name }),
  savedKeys: (names) => invoke<string[]>("saved_keys", { names }),
  listModels: (url, urlFrom, key) => invoke<string[]>("list_models", { url, urlFrom, key }),
  detectAgents: () => invoke<Agent[]>("detect_agents"),
  quota: () => invoke<string>("agy_quota"),
  antigravityModels: () => invoke<string[]>("agy_models"),
  home: () => invoke<string>("home_folder"),
  defaultFolder: () => invoke<string>("default_project_folder"),
  pickFolder: () => invoke<string | null>("pick_folder"),
  folderNames: (parent) => invoke<string[]>("folder_names", { parent }),
  pickFiles: (folder) => invoke<string[]>("pick_files", { folder }),
  saveAs: (name, content) => invoke<{ path: string; folder: string } | null>("save_text", { name, content }),
  folderInfo: (folder) => invoke<{ files: number; unsaved: number }>("folder_info", { folder }),
  attach: (folder, paths) => invoke<{ folder: string | null; files: string[]; copied: string[] }>("attach", { folder, paths }),
  createProject: (parent, name) => invoke<string>("new_project", { parent, name }),
  pickSb: () => invoke<string | null>("pick_sb"),
  readSb: (path) => invoke<string>("read_sb", { path }),
  parseSb: (path) => invoke<string>("parse_sb", { path }),
  saveSb: (path, before, after) => invoke<void>("save_sb", { path, before, after }),
  exist: (paths) => invoke<boolean[]>("folders_exist", { paths }),
  show: (path) => invoke<void>("show_folder", { path }),
  readFlow: (folder, name) => invoke<string | null>("read_project_flow", { folder, name }),
  saveFlow: (folder, name, flow, sb, keepFlow) => invoke<string[]>("save_project_flow", { folder, name, flow, sb, keepFlow }),
  listFlows: (folder) => invoke<{ name: string; flow: string }[]>("list_flows", { folder }),
  removeFlow: (folder, name) => invoke<void>("remove_flow", { folder, name }),
  saveRun: (folder, name, at, record) => invoke<void>("save_run", { folder, name, at, record }),
  runs: (folder, name) => invoke<string[]>("list_runs", { folder, name }),
};

const use = (name: string, to: string) => ({ type: "LetStatement", name: to, value: { type: "UseExpression", agentName: name, inputPrompt: { type: "Identifier", name: "text" } } });
const DEMO_TREE = { type: "Program", edition: "2027", body: [
  { type: "AgentDeclaration", name: "Writer", properties: [{ name: "runner", value: { type: "Identifier", value: "claude" } }] },
  { type: "FlowDeclaration", name: "main", params: [{ name: "text" }], body: [use("Writer", "draft"), use("Reviewer", "review"), { type: "ReturnStatement", value: { type: "Identifier", name: "review" } }] },
] };

export function demoBackend(): Backend {
  const disk = new Set(SAMPLE.map((p) => p.id));
  const namesIn = (parent: string) => [...disk].filter((path) => path.startsWith(`${parent}/`)).map((path) => path.slice(parent.length + 1));
  const keychain = new Set(["OPENAI_API_KEY", "OPENAI_API_KEY_WORK", "GROQ_API_KEY"]);
  const past = new Map<string, string[]>();
  // a made-up branch, so the drawing of it can be tried in a browser
  let pending: Change[] = [];
  const made: Change[] = [{ path: "/tmp/sam-worktree-demo", branch: `sam/run-${Date.now() + 3_600_000}-demo`, base: "a1b2c3d", commits: ["sam: Corrector"], steps: [{ agent: "Corrector", files: ["src/reports/export.ts", "src/reports/page.tsx"] }], pending: [], files: [{ path: "src/reports/export.ts", status: "A", added: 42, removed: 0 }, { path: "src/reports/page.tsx", status: "M", added: 6, removed: 2 }] }];
  return {
    demo: true,
    version: async () => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get("version")),
    // `?update=1.2.3` shows the notice in a browser
    checkUpdate: async () => (typeof location === "undefined" ? null : new URLSearchParams(location.search).get("update")),
    downloadUpdate: async () => {},
    installUpdate: async () => {
      throw new Error("A browser has nothing to update.");
    },
    hasHistory: async () => false,
    changes: async () => pending,
    diff: async () => "@@ -1,2 +1,3 @@\n import { rows } from \"./data\";\n-export const page = () => table(rows);\n+import { toCsv } from \"./export\";\n+export const page = () => [table(rows), button(\"Exportar\", () => toCsv(rows))];",
    apply: async () => void (pending = []),
    discard: async () => void (pending = []),
    // a browser has no agents: it plays each one in the file answering with made-up text
    runProject: (_folder, run, onLine) => {
      let stopped = false;
      let answered: (approved: boolean) => void = () => {};
      // as if the writer had just left these on its branch
      if (run.sb.includes("vcs Worktree")) pending = made;
      const say = (event: object) => !stopped && onLine(JSON.stringify(event));
      const play = async () => {
        for (const [, name] of run.sb.matchAll(/^agent (\w+) \{/gm)) {
          say({ type: "step:start", name, prompt: "(demostración)" });
          await new Promise((r) => setTimeout(r, 600));
          say({ type: "step:end", name, ok: true, output: "Respuesta de demostración: el navegador no llama a ningún agente.", usage: { inputTokens: 12000, outputTokens: 350 } });
        }
        const asked = /approve "([^"]*)"/.exec(run.sb)?.[1];
        if (asked !== undefined && !stopped) {
          const reply = new Promise<boolean>((resolve) => (answered = resolve));
          say({ type: "approval:request", id: 1, message: asked, data: run.input });
          if (!(await reply)) return void say({ type: "run:end", ok: false, error: { message: "No aprobado" } });
        }
        say({ type: "run:end", ok: true, result: "Fin de la demostración." });
      };
      return { done: play(), stop: () => { stopped = true; answered(false); }, answer: (_id: number, approved: boolean) => answered(approved) };
    },
    // a browser has no `sam`: the steps of the file "answer" one after another
    runSb: (run, onLine) => {
      let stopped = false;
      let answered: (approved: boolean) => void = () => {};
      const say = (event: object) => !stopped && onLine(JSON.stringify(event));
      const play = async () => {
        const tree = await backend.parseSb(run.path);
        for (const [, agent, check, approve] of tree.matchAll(/"agentName":"(\w+)"|"checkName":"(\w+)"|"type":"ApproveExpression","message":"([^"]*)"/g)) {
          if (stopped) return;
          if (approve !== undefined) {
            const reply = new Promise<boolean>((resolve) => (answered = resolve));
            say({ type: "approval:request", id: 1, message: approve, data: run.args.join(", ") });
            if (!(await reply)) return void say({ type: "run:end", ok: false, error: { message: "not approved" } });
            continue;
          }
          say({ type: "step:start", name: agent ?? check });
          await new Promise((r) => setTimeout(r, 400));
          say({ type: "step:end", name: agent ?? check, ok: true, duration_ms: 400, output: "demo", usage: run.dry ? undefined : { costUsd: 0.01, inputTokens: 900 } });
        }
        say({ type: "run:end", ok: true, result: "demo" });
      };
      return { done: play(), stop: () => { stopped = true; answered(false); }, answer: (_id: number, approved: boolean) => answered(approved) };
    },
    saveKey: async (name) => void keychain.add(name),
    removeKey: async (name) => void keychain.delete(name),
    savedKeys: async (names) => names.filter((name) => keychain.has(name)),
    listModels: async () => ["anthropic/claude-sonnet-5-5", "meta-llama/llama-4", "mistralai/mistral-large", "openai/gpt-5", "openai/gpt-5-mini", "qwen/qwen3-coder"],
    quota: async () => "Gemini Models\tWeekly Limit Remaining\t84%\t2026-12-30T18:42:10Z",
    antigravityModels: async () => ["helium", "4-hydrogen"].flatMap((name) => ["high", "xhigh", "medium", "low"].map((level) => `gemini-${name}-${level}`)),
    detectAgents: async () => [
      { id: "claude", installed: true, version: "2.1.4", running: null },
      { id: "antigravity", installed: true, version: "1.6.3", running: null },
      { id: "opencode", installed: true, version: "2.4.5", running: null, models: ["ollama/llama3.2:1b", "opencode-go/glm-5.3", "opencode-go/kimi-k3", "opencode-go/minimax-m3", "opencode-go/hy4"] },
      { id: "ollama", installed: true, version: "0.5.7", running: false, models: ["llama3.2:1b", "qwen3:latest"] },
    ],
    home: async () => "/home/demo",
    defaultFolder: async () => "/home/demo/Projects",
    pickFolder: async () => "/home/demo/Documents/imported-flow",
    // a browser has no `sam`: a made-up file, or the one put in storage to try a real tree
    pickSb: async () => "/home/demo/Documents/review.sb",
    readSb: async () => localStorage.getItem("sam-demo-sb") ?? "demo",
    parseSb: async () => localStorage.getItem("sam-demo-sb-ast") ?? JSON.stringify(DEMO_TREE),
    saveSb: async () => { throw new Error("The browser demo does not write files."); },
    saveAs: async (name) => ({ path: `/home/demo/Documents/${name}`, folder: "/home/demo/Documents" }),
    folderNames: async (parent) => namesIn(parent),
    // a browser reads no folder: made up, with an empty one for a project of its own
    pickFiles: async (folder) => [`${folder}/src/reports/page.tsx`],
    // no real paths in a browser: each one is taken as a file brought from elsewhere
    attach: async (_folder, paths) => {
      const files = paths.map((path) => `adjuntos/${path.split("/").at(-1)}`);
      return { folder: null, files, copied: files };
    },
    folderInfo: async (folder) => (folder.endsWith("imported-flow") ? { files: 42, unsaved: 2 } : { files: 0, unsaved: 0 }),
    createProject: async (parent, name) => {
      const path = `${parent}/${freeName(name, namesIn(parent))}`;
      disk.add(path);
      return path;
    },
    exist: async (paths) => paths.map(() => true),
    show: async (path) => {
      throw new Error(`A browser cannot open ${path}.`);
    },
    readFlow: async (folder, name) => localStorage.getItem(`sam-demo-disk:${folder}:${name}`),
    saveFlow: async (folder, name, flow) => {
      localStorage.setItem(`sam-demo-disk:${folder}:${name}`, flow);
      return [];
    },
    listFlows: async (folder) => {
      const prefix = `sam-demo-disk:${folder}:`;
      return Object.keys(localStorage).filter((k) => k.startsWith(prefix) && k.length > prefix.length).sort().map((k) => ({ name: k.slice(prefix.length), flow: localStorage.getItem(k)! }));
    },
    removeFlow: async (folder, name) => localStorage.removeItem(`sam-demo-disk:${folder}:${name}`),
    saveRun: async (folder, name, _at, record) => void past.set(`${folder}:${name}`, [record, ...(past.get(`${folder}:${name}`) ?? [])]),
    runs: async (folder, name) => past.get(`${folder}:${name}`) ?? [],
  };
}

export const backend: Backend = "__TAURI_INTERNALS__" in globalThis ? native : demoBackend();
