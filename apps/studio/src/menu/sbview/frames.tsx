// The groups of a drawing: their name, which a person can change, and the way to fold them into one step.
import { Show, createSignal } from "solid-js";
import { type Folded, type Frame } from "../../core/sbview/layout";
import { t } from "../i18n";

/** Studio's words for a group. */
export const titled = (f: Pick<Folded, "kind" | "over" | "at" | "when"> & { count?: number }): string => {
  const words = t(`sb-${f.kind}`, { over: f.over ?? "", at: f.at ?? "", count: f.count ?? 0 });
  return f.when ? `${words} · ${t("sb-only-if", { when: f.when })}` : words;
};

export function GroupFrame(props: { frame: Frame; name: string | undefined; rename: (title: string) => void; fold: () => void }) {
  const [renaming, setRenaming] = createSignal(false);
  // a question is said as the file asks it
  const own = () => (props.frame.ask ? [props.frame.over, props.frame.when ? t("sb-only-if", { when: props.frame.when }) : ""].filter(Boolean).join(" · ") : titled(props.frame));
  const shown = () => props.name ?? own();
  let editing = false;
  const open = () => { editing = true; setRenaming(true); };
  const save = (input: HTMLInputElement | null) => {
    if (!editing) return;
    editing = false;
    setRenaming(false);
    if (input) props.rename(input.value === own() ? "" : input.value);
  };
  return (
    // a branch is only its question: no box, so nothing is inside anything
    <div class="sb__frame" data-group={props.frame.id} data-kind={props.frame.kind} data-round={props.frame.round ? "" : undefined} data-optional={props.frame.when ? "" : undefined}
      style={{ left: `${(props.frame.ask ?? props.frame).x}px`, top: `${(props.frame.ask ?? props.frame).y}px`, width: `${(props.frame.ask ?? props.frame).w}px`, height: `${(props.frame.ask ?? props.frame).h}px` }}>
      <div class="sb__group">
        <Show when={renaming()} fallback={props.frame.ask
          // pressing a question shuts it and opens it; its name is changed with the pencil
          ? <><button type="button" class="sb__title sb__question" aria-expanded="true" title={`${own()} — ${t("sb-fold")}`} onClick={props.fold}><span>{shown()}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></button>
            <button type="button" class="sb-icon sb__pencil" title={t("sb-rename")} aria-label={`${t("sb-rename")}: ${shown()}`} onClick={open}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z" /></svg></button></>
          : <button type="button" class="sb__title" title={`${own()} — ${t("sb-rename")}`} onClick={open}><span>{shown()}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l4-1L19 8l-3-3L5 16z" /></svg></button>}>
          <input class="sb__rename" aria-label={t("sb-rename")} value={shown()} ref={(el) => setTimeout(() => { el.focus(); el.select(); })}
            onKeyDown={(e) => { if (e.key === "Enter") save(e.currentTarget); else if (e.key === "Escape") { e.stopPropagation(); save(null); } }} onBlur={(e) => save(e.currentTarget)} />
        </Show>
        <Show when={!props.frame.ask}><button type="button" class="sb-icon sb__fold" title={t("sb-fold")} aria-label={`${t("sb-fold")}: ${shown()}`} onClick={props.fold}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l5 5 5-5M7 20l5-5 5 5" /></svg></button></Show>
      </div>
    </div>
  );
}
