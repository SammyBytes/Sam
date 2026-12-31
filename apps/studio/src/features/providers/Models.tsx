import { For, Show, createSignal } from "solid-js";
import { type Model, type ProviderId, parts, providerOf, repeated } from "../../core/providers";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

const TIER_ICON: Record<string, string> = {
  balanced: "M12 4v16M7 20h10M5 8h14M5 8l-2 6h4zM19 8l-2 6h4z",
  fast: "M13 3L5 14h6l-1 7 8-11h-6z",
  best: "M6 4h12l3 5-9 11L3 9zM3 9h18",
  strong: "M12 3l3 6 6 1-4.5 4 1 6L12 17l-5.5 3 1-6L3 10l6-1z",
};

/** Any model by its name, for the ones nobody listed. */
export function OtherModel(props: { provider: ProviderId; onPick: (model: string) => void }) {
  const [typing, setTyping] = createSignal(false);
  const send = (raw: string) => { const v = raw.trim().replace(/["\\\s]/g, ""); setTyping(false); if (v) props.onPick(v); };
  return (
    <Show when={typing()} fallback={<button type="button" class="other" onClick={() => setTyping(true)}><b>{tr("other-model")}</b><small>{tr("whichever")}</small></button>}>
      <input class="other__name mono" aria-label={tr("model-name-of", { who: providerOf(props.provider).title })} placeholder={tr("model-name-ph")} ref={(el) => queueMicrotask(() => el.focus())} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") send(e.currentTarget.value); else if (e.key === "Escape") setTyping(false); }} onBlur={(e) => { if (!e.currentTarget.value.trim()) setTyping(false); }} />
    </Show>
  );
}

/** A tool can have dozens of models: a short list is shown whole, a long one in its own searchable menu. */
export function Models(props: { provider: ProviderId; model: string; onPick: (model: string) => void }) {
  const p = () => providerOf(props.provider);
  const known = () => p().models.some((m) => m.id === props.model);
  return (
    <Show when={p().models.length > 4 || repeated(p().models)} fallback={
      <div class="models models--row" role="radiogroup" aria-label={tr("model")}>
        <For each={p().models}>{(m) => <button type="button" role="radio" aria-checked={props.model === m.id ? "true" : "false"} onClick={() => props.onPick(m.id)}><svg class="icon models__tier" viewBox="0 0 24 24" aria-hidden="true"><path d={TIER_ICON[m.tier ?? "balanced"] ?? TIER_ICON.balanced} /></svg><b><ModelName model={m} /></b><small>{m.label}</small></button>}</For>
        <Show when={!known() && props.model}><button type="button" role="radio" aria-checked="true"><b>{tr("yours")}</b><small>{props.model}</small></button></Show>
        <OtherModel provider={props.provider} onPick={props.onPick} />
      </div>
    }>
      <ModelMenu provider={props.provider} model={props.model} onPick={props.onPick} />
    </Show>
  );
}

/** `llama3.2` with `1b` beside it, `helium` with `high`. */
export function ModelName(props: { model: Model }) {
  return <>{parts(props.model).name}<Show when={parts(props.model).tag}>{(tag) => <em class="tag">{tag()}</em>}</Show></>;
}

const groupOf = (id: string) => (id.includes("/") ? id.split("/")[0]! : "");

/** The button says what is chosen; open, one field both searches and takes a name nobody listed. */
function ModelMenu(props: { provider: ProviderId; model: string; onPick: (model: string) => void }) {
  const [open, setOpen] = createSignal(false);
  const [text, setText] = createSignal("");
  const all = () => providerOf(props.provider).models;
  const current = () => all().find((m) => m.id === props.model);
  const title = (m: Model) => (m.id === "default" ? tr("model-in-use") : <ModelName model={m} />);
  const found = () => all().filter((m) => m.id.toLowerCase().includes(text().trim().toLowerCase()));
  const groups = () => [...new Set(found().map((m) => groupOf(m.id)))];
  const typed = () => text().trim().replace(/["\\\s]/g, "");
  let trigger: HTMLButtonElement | undefined;
  let list: HTMLDivElement | undefined;
  const close = () => { setOpen(false); setText(""); };
  const pick = (model: string) => { close(); props.onPick(model); trigger?.focus(); };
  /** Arrows walk the options; the field keeps the keyboard until then. */
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") { close(); return trigger?.focus(); }
    const options = [...(list?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? [])];
    const at = options.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      options[Math.max(0, Math.min(options.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } else if (e.key === "Enter" && at < 0) {
      e.preventDefault();
      if (options[0]) options[0].click();
      else if (typed()) pick(typed());
    }
  };
  return (
    <div class="picker" onFocusOut={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close(); }} onKeyDown={(e) => { if (open()) keys(e); }}>
      <button type="button" class="picker__trigger" ref={(el) => (trigger = el)} aria-haspopup="listbox" aria-expanded={open() ? "true" : "false"} onClick={() => (open() ? close() : setOpen(true))}>
        <span>
          <b>{current() ? title(current()!) : props.model}</b>
          <small>{current() ? (current()!.id === "default" && props.provider === "opencode" ? tr("your-opencode") : groupOf(props.model) || (current()!.level ? providerOf(props.provider).title : current()!.label)) : tr("typed-by-you")}</small>
        </span>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <Show when={open()}>
        <div class="picker__menu">
          <Layer close={close} />
          <input class="picker__search" aria-label={tr("find-model")} placeholder={tr("find-model-ph")} value={text()} onInput={(e) => setText(e.currentTarget.value)} ref={(el) => queueMicrotask(() => el.focus())} />
          <div class="picker__list" role="listbox" aria-label={tr("model")} ref={(el) => (list = el)}>
            <For each={groups()}>
              {(group) => (
                <>
                  <Show when={group}><p>{group}</p></Show>
                  <For each={found().filter((m) => groupOf(m.id) === group)}>
                    {(m) => (
                      <button type="button" role="option" aria-selected={props.model === m.id ? "true" : "false"} onClick={() => pick(m.id)}>
                        <span>{title(m)}</span>
                        <Show when={props.model === m.id}><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg></Show>
                      </button>
                    )}
                  </For>
                </>
              )}
            </For>
            <Show when={typed() && !all().some((m) => m.id === typed())}>
              <button type="button" role="option" class="picker__own" aria-selected="false" onClick={() => pick(typed())}><span>{tr("use-typed", { model: typed() })}</span></button>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  );
}
