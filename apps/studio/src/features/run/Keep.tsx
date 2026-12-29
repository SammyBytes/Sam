// What can be done with an answer: copy it, save it as a file, read it large. And where the last file went.
import { Show, createSignal } from "solid-js";
import { textOf, type Report } from "../../core/report";
import { save, saved, setSaved, showSaved } from "../../state/save";
import { tr } from "../../i18n";
import { Close } from "../../ui/Close";
import { Layer } from "../../ui/layers";
import { Markdown } from "../../ui/Markdown";

/** The text of a report as it is copied: the answers, without the page around them. */
const plain = (report: Report) => report.parts.map((p) => textOf(p.answer)).join("\n\n") || (report.result?.text ?? "");

function Actions(props: { report: () => Report }) {
  const [copied, setCopied] = createSignal(false);
  const copy = () => void navigator.clipboard.writeText(plain(props.report())).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  });
  return (
    <>
      <button type="button" data-done={copied() ? "" : undefined} onClick={copy}>{copied() ? tr("copied") : tr("copy")}</button>
      <button type="button" onClick={() => void save(props.report(), "html")}>{tr("save-html")}</button>
      <button type="button" onClick={() => void save(props.report(), "md")}>{tr("save-md")}</button>
    </>
  );
}

/** The row under an answer. A click here is not a click on the step around it. */
export function Keep(props: { report: () => Report }) {
  const [large, setLarge] = createSignal(false);
  return (
    <div class="keep" onClick={(e) => e.stopPropagation()}>
      <Actions report={props.report} />
      <button type="button" onClick={() => setLarge(true)}>{tr("read-large")}</button>
      <Show when={large()}>
        <div class="scrim" onClick={() => setLarge(false)}>
          <Layer close={() => setLarge(false)} modal />
          <div class="sheet reader" role="dialog" aria-label={props.report().title} onClick={(e) => e.stopPropagation()}>
            <header><h2>{props.report().title}</h2><Close label={tr("close")} onClick={() => setLarge(false)} /></header>
            <div class="reader__text"><Markdown text={plain(props.report())} /></div>
            <SavedAt />
            <footer class="keep"><Actions report={props.report} /></footer>
          </div>
        </div>
      </Show>
    </div>
  );
}

export function SavedAt() {
  return (
    <Show when={saved()}>
      {(file) => (
        <div class="saved" role="status" onClick={(e) => e.stopPropagation()}>
          <span>{tr(file().folder ? "saved-at" : "saved-download", { path: file().path })}</span>
          <Show when={file().folder}><button type="button" onClick={() => showSaved(file().folder)}>{tr("open-folder")}</button></Show>
          <Close label={tr("close")} onClick={() => setSaved(null)} />
        </div>
      )}
    </Show>
  );
}
