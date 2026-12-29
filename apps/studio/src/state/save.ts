// Keeping what a run answered. Where it went is always said: a file nobody can find was not saved.
import { createSignal } from "solid-js";
import { fileName, type Format, type Report, toHtml, toMarkdown } from "../core/report";
import { disk, type Saved } from "./disk";
import { say } from "./ui";
import { language, tr } from "../i18n";

/** The last file saved; `folder` is empty when the browser chose where. */
export const [saved, setSaved] = createSignal<Saved | null>(null);

function download(name: string, content: string, type: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function save(report: Report, format: Format): Promise<void> {
  const name = fileName(report.title, format);
  const content = format === "html" ? toHtml(report, language()) : toMarkdown(report);
  setSaved(null);
  try {
    const native = disk();
    if (native) setSaved(await native.saveAs(name, content));
    else {
      download(name, content, format === "html" ? "text/html" : "text/markdown");
      setSaved({ path: name, folder: "" });
    }
  } catch (error) {
    say(tr("save-failed", { why: String(error) }));
  }
}

export const showSaved = (folder: string): void => void disk()?.show(folder).catch((error) => say(String(error)));
