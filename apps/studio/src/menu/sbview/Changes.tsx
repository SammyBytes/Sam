// What changed, or did in the last save, said in words: the step, the field, and before and after. The lines of the
// file are there for who wants them, shut. To look at, never a step one has to go through.
import { For, Show } from "solid-js";
import type { Changed } from "../../core/sbview/describe";
import { diff } from "../../core/sbview/edit";
import { t } from "../i18n";

export function Changes(props: { items: Changed[]; before: string; after: string; close: () => void }) {
  return (
    <div class="sb-diff" role="dialog" aria-label={t("sb-edit-see")}>
      <header><b>{t("sb-edit-see")}</b><button type="button" class="button" onClick={props.close}>{t("sb-close")}</button></header>
      <div class="sb-diff__body">
        <For each={props.items}>{(c) => (
          <article>
            <h3>{c.who || t("sb-what-question")} · {t(`sb-what-${c.what}`)}</h3>
            <Show when={c.what !== "added"} fallback={<p>{c.after}</p>}>
              <dl>
                <dt>{t("sb-before")}</dt><dd>{c.before || t("sb-nothing")}</dd>
                <dt>{t("sb-now")}</dt><dd data-now="">{c.after || t("sb-nothing")}</dd>
              </dl>
            </Show>
          </article>
        )}</For>
        <details>
          <summary>{t("sb-see-code")}</summary>
          <pre><For each={diff(props.before, props.after)}>{(l) => <span data-mark={l.mark}>{l.mark === "…" ? "⋯" : `${l.mark} ${l.text}`}</span>}</For></pre>
        </details>
      </div>
    </div>
  );
}
