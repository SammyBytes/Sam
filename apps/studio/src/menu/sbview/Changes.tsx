// The lines the file would get, or got in the last save. To look at, never a step one has to go through.
import { For } from "solid-js";
import { diff } from "../../core/sbview/edit";
import { t } from "../i18n";

export function Changes(props: { before: string; after: string; close: () => void }) {
  return (
    <div class="sb-diff" role="dialog" aria-label={t("sb-edit-see")}>
      <header><b>{t("sb-edit-see")}</b><button type="button" class="button" onClick={props.close}>{t("sb-close")}</button></header>
      <pre><For each={diff(props.before, props.after)}>{(l) => <span data-mark={l.mark}>{l.mark === "…" ? "⋯" : `${l.mark} ${l.text}`}</span>}</For></pre>
    </div>
  );
}
