// Attaching files and folders, however they arrived: the button, or dropped on the window.
import { createSignal } from "solid-js";
import { disk } from "./disk";
import { change, project, workFolder } from "./store";
import { say } from "./ui";
import { tr } from "../i18n";

export const [dragging, setDragging] = createSignal(false);

export async function attach(paths: string[]): Promise<void> {
  const folder = workFolder();
  if (!paths.length || !folder || !project) return;
  try {
    const got = await disk()!.attach(folder, paths);
    change((f) => ({
      ...f,
      textOnly: undefined,
      // a new folder starts its own list
      ...(got.folder ? { folder: got.folder === project ? undefined : got.folder } : {}),
      focus: [...new Set([...(got.folder ? [] : (f.focus ?? [])), ...got.files])],
    }));
    say(got.copied.length ? tr("attach-copied", { n: got.copied.length }) : got.folder && !got.files.length ? tr("attach-folder") : tr("attach-done"));
  } catch (error) {
    say(String(error));
  }
}

export async function pickAndAttach(): Promise<void> {
  const folder = workFolder();
  if (folder) await attach((await disk()?.pickFiles(folder)) ?? []);
}

if (typeof window !== "undefined") {
  window.addEventListener("studio:drag", (e) => setDragging(Boolean((e as CustomEvent).detail)));
  window.addEventListener("studio:files", (e) => void attach((e as CustomEvent<string[]>).detail));
}
