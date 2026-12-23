// What the menu needs from the computer. In the app it is the native commands; in a browser, a made-up disk for trying it out.
import { invoke } from "@tauri-apps/api/core";
import { SAMPLE, freeName } from "./projects";

/** An agent that may be installed on this computer. */
export type Agent = { id: "claude" | "opencode" | "ollama"; installed: boolean; version: string | null; running: boolean | null };

export type Backend = {
  detectAgents: () => Promise<Agent[]>;
  saveKey: (name: string, value: string) => Promise<void>;
  removeKey: (name: string) => Promise<void>;
  /** Which of these are in the keychain. Values are never given back. */
  savedKeys: (names: string[]) => Promise<string[]>;
  demo: boolean;
  home: () => Promise<string>;
  defaultFolder: () => Promise<string>;
  pickFolder: () => Promise<string | null>;
  folderNames: (parent: string) => Promise<string[]>;
  /** Returns the path of the new project's folder, which may carry a number if the name was taken. */
  createProject: (parent: string, name: string) => Promise<string>;
  exist: (paths: string[]) => Promise<boolean[]>;
  show: (path: string) => Promise<void>;
  readFlow: (folder: string) => Promise<string | null>;
  /** Returns the names of the copies it had to make before writing. */
  saveFlow: (folder: string, flow: string, sb: string | null, keepOld: boolean) => Promise<string[]>;
};

const native: Backend = {
  demo: false,
  saveKey: (name, value) => invoke<void>("save_key", { name, value }),
  removeKey: (name) => invoke<void>("remove_key", { name }),
  savedKeys: (names) => invoke<string[]>("saved_keys", { names }),
  detectAgents: () => invoke<Agent[]>("detect_agents"),
  home: () => invoke<string>("home_folder"),
  defaultFolder: () => invoke<string>("default_project_folder"),
  pickFolder: () => invoke<string | null>("pick_folder"),
  folderNames: (parent) => invoke<string[]>("folder_names", { parent }),
  createProject: (parent, name) => invoke<string>("new_project", { parent, name }),
  exist: (paths) => invoke<boolean[]>("folders_exist", { paths }),
  show: (path) => invoke<void>("show_folder", { path }),
  readFlow: (folder) => invoke<string | null>("read_project_flow", { folder }),
  saveFlow: (folder, flow, sb, keepFlow) => invoke<string[]>("save_project_flow", { folder, flow, sb, keepFlow }),
};

export function demoBackend(): Backend {
  const disk = new Set(SAMPLE.map((p) => p.id));
  const namesIn = (parent: string) => [...disk].filter((path) => path.startsWith(`${parent}/`)).map((path) => path.slice(parent.length + 1));
  const keychain = new Set(["OPENAI_API_KEY", "OPENAI_API_KEY_WORK", "GROQ_API_KEY"]);
  return {
    demo: true,
    saveKey: async (name) => void keychain.add(name),
    removeKey: async (name) => void keychain.delete(name),
    savedKeys: async (names) => names.filter((name) => keychain.has(name)),
    detectAgents: async () => [
      { id: "claude", installed: true, version: "2.1.4", running: null },
      { id: "opencode", installed: false, version: null, running: null },
      { id: "ollama", installed: true, version: "0.5.7", running: false },
    ],
    home: async () => "/home/demo",
    defaultFolder: async () => "/home/demo/Projects",
    pickFolder: async () => "/home/demo/Documents/imported-flow",
    folderNames: async (parent) => namesIn(parent),
    createProject: async (parent, name) => {
      const path = `${parent}/${freeName(name, namesIn(parent))}`;
      disk.add(path);
      return path;
    },
    exist: async (paths) => paths.map(() => true),
    show: async (path) => {
      throw new Error(`A browser cannot open ${path}.`);
    },
    readFlow: async (folder) => localStorage.getItem(`sam-demo-disk:${folder}`),
    saveFlow: async (folder, flow) => {
      localStorage.setItem(`sam-demo-disk:${folder}`, flow);
      return [];
    },
  };
}

export const backend: Backend = "__TAURI_INTERNALS__" in globalThis ? native : demoBackend();
