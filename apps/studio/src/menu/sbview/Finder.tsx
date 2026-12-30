// Finds a step by its name, also one inside a folded group.
import { For, Show, createMemo, createSignal } from "solid-js";
import { type Step } from "../../core/sbview/translate";
import { t } from "../i18n";
import { Mark, named } from "./marks";

export function Finder(props: { steps: Step[]; go: (step: Step) => void; close: () => void }) {
  const [text, setText] = createSignal("");
  const [at, setAt] = createSignal(0);
  const found = createMemo(() => props.steps.filter((s) => `${named(s)} ${t(`sb-kind-${s.kind}`)}`.toLowerCase().includes(text().trim().toLowerCase())));
  let list: HTMLDivElement | undefined;
  const move = (by: number) => {
    setAt((at() + by + found().length) % Math.max(1, found().length));
    requestAnimationFrame(() => list?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }));
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter") { const step = found()[at()]; if (step) props.go(step); }
    else if (e.key === "Escape") props.close();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div class="sb-find" role="dialog" aria-label={t("sb-find")}>
      <input role="combobox" aria-expanded="true" aria-controls="sb-found" aria-label={t("sb-find")} placeholder={t("sb-find")} value={text()} ref={(el) => setTimeout(() => el.focus())}
        onInput={(e) => { setText(e.currentTarget.value); setAt(0); }} onKeyDown={keys} />
      <div class="sb-find__list" id="sb-found" role="listbox" ref={(el) => { list = el; }}>
        <For each={found()}>{(s, i) => (
          <button type="button" role="option" aria-selected={at() === i() ? "true" : "false"} class="sb-row" onClick={() => props.go(s)}>
            <span class="sb-row__mark"><Mark step={s} /></span><span><b>{named(s)}</b><small>{t(`sb-kind-${s.kind}`)}</small></span>
          </button>
        )}</For>
        <Show when={!found().length}><p>{t("sb-none-found")}</p></Show>
      </div>
    </div>
  );
}
