// The groups of a flow, one under another: its branches and repetitions, to go straight to one.
import { For, Show } from "solid-js";
import { type Frame } from "../../core/sbview/layout";
import { t } from "../i18n";
import { titled } from "./frames";

export function GroupIndex(props: { groups: Frame[]; titles: Record<string, string>; go: (group: Frame) => void; close: () => void }) {
  return (
    <nav class="sb-index" aria-label={t("sb-index")}>
      <header><b>{t("sb-index")}</b><button type="button" class="sb-icon" aria-label={t("sb-close")} title={t("sb-close")} onClick={props.close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
      <div>
        <For each={props.groups}>{(group) => (
          <button type="button" class="sb-index__row" data-kind={group.kind} style={{ "padding-left": `${10 + 14 * props.groups.filter((o) => o !== group && group.keys.every((k) => o.keys.includes(k)) && o.keys.length > group.keys.length).length}px` }} onClick={() => props.go(group)}>
            <i /><span>{props.titles[group.id] ?? titled(group)}</span><small>{group.keys.length}</small>
          </button>
        )}</For>
        <Show when={!props.groups.length}><p>{t("sb-index-none")}</p></Show>
      </div>
    </nav>
  );
}
