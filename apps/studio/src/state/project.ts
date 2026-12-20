import { createSignal } from "solid-js";
import { projectNameProblem } from "../domain/project";
import type { SamHost } from "../host";
import type { FlowSession } from "./flow";

/** Creating a project: checks the name, asks the host to make the folder, and opens its flow. */
export function createProjectCreator(host: SamHost, flow: FlowSession) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  return {
    busy,
    /** Why the last attempt failed, until the next one. */
    error,
    clearError: () => setError(null),
    /** `true` when a project was created and opened; `false` when the name was refused, the person cancelled, or it failed. */
    async create(rawName: string): Promise<boolean> {
      const name = rawName.trim();
      const problem = projectNameProblem(name);
      setError(problem);
      if (problem) return false;
      setBusy(true);
      try {
        const path = await host.createProject(name);
        if (!path) return false;
        return await flow.openPath(path);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}

export type ProjectCreator = ReturnType<typeof createProjectCreator>;
