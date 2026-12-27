// Which folder the agents work in, and what in it they should look at first.
import { createEffect, createSignal, For, Show } from "solid-js";
import { disk, type FolderInfo } from "../../state/disk";
import { change, flow, project, workFolder } from "../../state/store";
import { tr } from "../../i18n";

/** The path of a file as seen from the folder; `null` for one outside it. */
const inside = (folder: string, path: string): string | null => {
  const root = `${folder.replace(/[\\/]+$/, "")}/`;
  const file = path.replace(/\\/g, "/");
  return file.startsWith(root.replace(/\\/g, "/")) ? file.slice(root.length) : null;
};

export function WorkFolder() {
  const [info, setInfo] = createSignal<FolderInfo>();
  const [outside, setOutside] = createSignal(false);
  createEffect(workFolder, (folder) => {
    setInfo(undefined);
    if (folder) void disk()?.folderInfo(folder).then(setInfo, () => setInfo(undefined));
  });
  const choose = async () => {
    const folder = await disk()?.pickFolder();
    if (folder) change((f) => ({ ...f, folder, focus: undefined }));
  };
  const addFiles = async () => {
    const folder = workFolder()!;
    const picked = (await disk()?.pickFiles(folder)) ?? [];
    const found = picked.map((path) => inside(folder, path));
    setOutside(found.includes(null));
    change((f) => ({ ...f, focus: [...new Set([...(f.focus ?? []), ...found.filter((x): x is string => Boolean(x))])] }));
  };
  const drop = (path: string) => change((f) => ({ ...f, focus: f.focus?.filter((x) => x !== path) }));
  return (
    <Show when={project}>
      <section class="work">
        <h3>{tr("work-title")}</h3>
        <div class="work__buttons" role="group" aria-label={tr("work-title")}>
          <button type="button" class="work__kind" aria-pressed={flow().textOnly ? "true" : "false"} onClick={() => change((f) => ({ ...f, textOnly: true, folder: undefined, focus: undefined }))}>{tr("work-text")}</button>
          <button type="button" class="work__kind" aria-pressed={flow().textOnly ? "false" : "true"} onClick={() => change((f) => ({ ...f, textOnly: undefined }))}>{tr("work-files-of")}</button>
        </div>
        <Show when={!flow().textOnly} fallback={<p class="help">{tr("work-text-note")}</p>}>
        <p class="help">{tr("work-help")}</p>
        <p class="work__path">{flow().folder || tr("work-own")}</p>
        <div class="work__buttons">
          <button type="button" class="top__button" data-main="" onClick={() => void choose()}>{tr("work-choose")}</button>
          <Show when={flow().folder}><button type="button" class="top__button" onClick={() => change((f) => ({ ...f, folder: undefined, focus: undefined }))}>{tr("work-back")}</button></Show>
        </div>
        <Show when={info()}>
          <p class={info()!.files ? "work__ok" : "work__empty"} role="status">{info()!.files ? tr("work-files", { n: info()!.files }) : tr("work-empty")}</p>
        </Show>
        <Show when={info()?.files}>
          <h4>{tr("work-focus")}</h4>
          <p class="help">{tr("work-focus-help")}</p>
          <ul class="work__focus"><For each={flow().focus ?? []}>{(path) => <li><span>{path}</span><button type="button" aria-label={tr("remove")} onClick={() => drop(path)}>×</button></li>}</For></ul>
          <button type="button" class="top__button" onClick={() => void addFiles()}>{tr("work-add-files")}</button>
          <Show when={outside()}><p class="help help--warn">{tr("work-outside")}</p></Show>
        </Show>
        </Show>
      </section>
    </Show>
  );
}
