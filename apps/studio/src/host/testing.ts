import type { SamHost } from "./types";

/** A host that does nothing, for tests: override only what a test cares about, so adding a host method never touches every test. */
export const stubHost = (overrides: Partial<SamHost> = {}): SamHost => ({
  samVersion: async () => "test",
  openFlow: async () => null,
  loadFlow: async () => {
    throw new Error("not stubbed");
  },
  createProject: async () => null,
  listExamples: async () => [],
  readLayout: async () => null,
  writeLayout: async () => {},
  inspectText: async () => {
    throw new Error("not stubbed");
  },
  writeFlow: async () => {},
  readFlow: async () => "",
  unsetEnv: async () => [],
  onFileDrag: () => () => {},
  runFlow: () => ({ finished: Promise.resolve(), cancel: async () => {} }),
  ...overrides,
});
