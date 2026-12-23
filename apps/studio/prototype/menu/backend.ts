// What the menu needs from the computer. In the app it is the native commands; in a browser, a made-up disk for trying it out.
import { invoke } from "@tauri-apps/api/core";
import { SAMPLE, freeName } from "./projects";

export type Backend = {
  demo: boolean;
  home: () => Promise<string>;
  defaultFolder: () => Promise<string>;
  pickFolder: () => Promise<string | null>;
  folderNames: (parent: string) => Promise<string[]>;
  /** Returns the path of the new project's folder, which may carry a number if the name was taken. */
  createProject: (parent: string, name: string) => Promise<string>;
  exist: (paths: string[]) => Promise<boolean[]>;
  show: (path: string) => Promise<void>;
};

const native: Backend = {
  demo: false,
  home: () => invoke<string>("home_folder"),
  defaultFolder: () => invoke<string>("default_project_folder"),
  pickFolder: () => invoke<string | null>("pick_folder"),
  folderNames: (parent) => invoke<string[]>("folder_names", { parent }),
  createProject: (parent, name) => invoke<string>("new_project", { parent, name }),
  exist: (paths) => invoke<boolean[]>("folders_exist", { paths }),
  show: (path) => invoke<void>("show_folder", { path }),
};

export function demoBackend(): Backend {
  const disk = new Set(SAMPLE.map((p) => p.id));
  const namesIn = (parent: string) => [...disk].filter((path) => path.startsWith(`${parent}/`)).map((path) => path.slice(parent.length + 1));
  return {
    demo: true,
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
  };
}

export const backend: Backend = "__TAURI_INTERNALS__" in globalThis ? native : demoBackend();
