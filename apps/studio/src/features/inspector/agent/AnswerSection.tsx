// What the step answers with: one row for each value, opened to set it. In a project the fields are the card's own;
// in a hand-written `.sb` they are its `schema`, where a value read elsewhere in the file keeps its name and type.

import { For, Show, createSignal, untrack } from "solid-js";
import { RECIPES } from "../../../core/recipes";
import { type Field, type FieldType, TYPES, anyPrivate, canLock, cleanName, field } from "../../../core/schema";
import { uses } from "../../../core/uses";
import { change, flow, now } from "../../../state/store";
import { Shape } from "../../schema/Shape";
import { ShapeCode } from "../../schema/ShapeCode";
import { useStep, type Can, type Shaped } from "../shared";
import { tr } from "../../../i18n";

const icon = (d: string) => <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const KIND_ICON: Record<FieldType, string> = {
  string: "M4 6h16M4 12h16M4 18h10",
  number: "M9 4L7 20M17 4l-2 16M4 9h16M3 15h16",
  boolean: "M4 13l5 5L20 7",
  choice: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
  object: "M4 5h7v6H4zM13 13h7v6h-7zM7 11v5h6",
};
const label = (type: FieldType) => TYPES.find((t) => t.id === type)!.label;

const free = (fields: Field[], name: string, but = ""): string => {
  const used = new Set(fields.filter((f) => f.id !== but).map((f) => f.name));
  for (let n = 1; ; n++) { const tried = n === 1 ? name : `${name} ${n}`; if (!used.has(tried)) return tried; }
};

export function AnswerSection(props: { id: string; can?: Can; /** Given when a `.sb` lets its schema be changed. */ shape?: Shaped }) {
  const { step, set } = useStep(() => props.id);
  const [open, setOpen] = createSignal("");
  const file = () => Boolean(props.can);
  /** A file that cannot take the change shows the fields as they are. */
  const shut = () => file() && !props.shape;
  const fields = () => step().fields;
  const kinds = () => TYPES.filter((t) => !file() || t.id !== "object");
  const save = (next: Field[], why = "") => set({ fields: next }, why);

  /** Answers renamed in the text keep everything that reads them pointing at them. */
  const renamed = (from: string, to: string) => {
    if (file()) return;
    const who = now().steps[props.id]!.name;
    const ref = (r: string) => (r === `${who}.${from}` ? `${who}.${to}` : r);
    const text = (t: string) => t.replace(/\{([^{}]+\.[^{}]+)\}/g, (_, r: string) => `{${ref(r)}}`);
    change((f) => ({ ...f, steps: Object.fromEntries(Object.entries(f.steps).map(([key, s]) => [key, { ...s, prompt: text(s.prompt), list: ref(s.list), result: ref(s.result), cond: { ...s.cond, ref: ref(s.cond.ref) } }])) }), `${props.id}-fields`);
  };
  /** Who reads a value: in a file, the places it names it; in a project, the cards that do. */
  const readers = (f: Field): string[] => (file() ? (props.shape?.used[f.id.replace(/^o:/, "")] ?? []) : (uses(flow(), props.id).find((u) => u.field === f.name)?.by ?? []));
  const who = (names: string[]) => names.map((n) => (n === "if" ? tr("ans-by-question") : n === "approve" ? tr("ans-by-approval") : n === "flow" ? tr("ans-by-flow") : n)).join(", ");
  const add = (type: FieldType, name?: string) => {
    const made = field(free(fields(), name || label(type).toLowerCase()), type);
    setOpen(made.id);
    save([...fields(), made]);
  };

  // dragged by its handle to where it should be
  let held: string | null = null;
  const over = (e: PointerEvent) => {
    if (!held) return;
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-field]");
    const to = fields().findIndex((f) => f.id === row?.dataset.field), from = fields().findIndex((f) => f.id === held);
    if (to < 0 || from < 0 || to === from) return;
    move(from, to);
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= fields().length) return;
    const next = [...fields()];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    save(next);
  };

  const Row = (row: { id: string }) => {
    const f = () => fields().find((x) => x.id === row.id) ?? untrack(() => field("", "string"));
    const put = (part: Partial<Field>, why = "") => save(fields().map((x) => (x.id === row.id ? { ...x, ...part } : x)), why);
    const used = () => readers(f());
    /** What the file reads by this name and type cannot change under it. */
    const held_ = () => file() && used().length > 0;
    const on = () => open() === row.id;
    const rename = (el: HTMLInputElement) => {
      const old = f().name, clean = cleanName(el.value);
      const name = clean ? free(fields(), clean, row.id) : old;
      el.value = name;
      if (name === old) return;
      put({ name });
      renamed(old, name);
    };
    const option = (el: HTMLInputElement) => {
      const more = el.value.split(",").map((o) => o.trim().replace(/["\\]/g, "")).filter((o) => o && !f().options.includes(o));
      if (more.length) put({ options: [...f().options, ...new Set(more)] });
      el.value = "";
    };
    return (
      <div class="ans__field" data-field={row.id} data-open={on() ? "" : undefined}>
        <div class="ans__row">
          <span class="ans__grip" title={tr("ans-drag")} onPointerDown={(e) => { e.preventDefault(); held = row.id; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={over} onPointerUp={() => (held = null)} onPointerCancel={() => (held = null)}>{icon("M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01")}</span>
          <button type="button" aria-expanded={on() ? "true" : "false"} onClick={() => setOpen(on() ? "" : row.id)}>
            <i>{icon(KIND_ICON[f().type])}</i>
            <span><b>{f().name}</b><small data-unused={used().length ? undefined : ""}>{label(f().type)}{f().list ? ` · ${tr("ans-many")}` : ""} · {used().length ? tr("used-by", { who: who(used()) }) : tr("answer-unused")}</small></span>
            <Show when={f().private}>{icon("M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z")}</Show>
            {icon("M6 9l6 6 6-6")}
          </button>
        </div>
        <Show when={on()}>
          <div class="ans__body" inert={shut()}>
            <label>{tr("ans-name")}<input value={f().name} readonly={held_()} onChange={(e) => rename(e.currentTarget)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); rename(e.currentTarget); e.currentTarget.blur(); } }} /></label>
            {/* a file has nowhere to keep this */}
            <Show when={!file()}>
              <label>{tr("about-label")}<textarea rows="2" value={f().about ?? ""} placeholder={tr(`about-ph-${f().type}`)} onInput={(e) => put({ about: e.currentTarget.value }, `${props.id}-about`)} /></label>
            </Show>
            <h4>{tr("ans-kind")}</h4>
            <Show when={!held_()} fallback={<p class="help">{tr("ans-held", { who: who(used()) })}</p>}>
              <div class="ans__kinds" role="radiogroup" aria-label={tr("ans-kind")}>
                <For each={kinds()}>{(t) => <button type="button" role="radio" aria-checked={f().type === t.id ? "true" : "false"} onClick={() => put({ type: t.id })}>{icon(KIND_ICON[t.id])}{t.label}</button>}</For>
              </div>
            </Show>
            <Show when={f().type === "choice"}>
              <h4>{tr("ans-only")}</h4>
              <div class="ans__options">
                <For each={f().options}>{(o) => <button type="button" title={tr("remove-option")} onClick={() => put({ options: f().options.filter((x) => x !== o) })}>{o} ×</button>}</For>
                <input placeholder={f().options.length ? tr("another-option-ph") : tr("write-option-ph")} aria-label={tr("new-option", { name: f().name })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); option(e.currentTarget); } }} onChange={(e) => option(e.currentTarget)} />
              </div>
            </Show>
            <Show when={f().type === "object" && !file()}>
              <Shape nested fields={f().fields} onChange={(inner) => put({ fields: inner })} />
            </Show>
            <Show when={!held_()}>
              <label class="ans__switch"><input type="checkbox" role="switch" checked={f().list} onChange={(e) => put({ list: e.currentTarget.checked })} /><span><b>{tr("ans-several")}</b><small>{tr("ans-several-note")}</small></span></label>
            </Show>
            <Show when={canLock(f())}>
              <label class="ans__switch" title={tr("private-why")}><input type="checkbox" role="switch" checked={Boolean(f().private)} onChange={(e) => put({ private: e.currentTarget.checked })} /><span><b>{tr("private")}</b><small>{tr("ans-private-note")}</small></span></label>
            </Show>
            <footer>
              <button type="button" aria-label={tr("ans-up")} title={tr("ans-up")} onClick={() => { const i = fields().findIndex((x) => x.id === row.id); move(i, i - 1); }}>{icon("M12 19V5M6 11l6-6 6 6")}</button>
              <button type="button" aria-label={tr("ans-down")} title={tr("ans-down")} onClick={() => { const i = fields().findIndex((x) => x.id === row.id); move(i, i + 1); }}>{icon("M12 5v14M6 13l6 6 6-6")}</button>
              <Show when={used().length && !file()}><span class="ans__warn">{tr("ans-check", { who: who(used()) })}</span></Show>
              <Show when={!held_()}><button type="button" class="ans__remove" onClick={() => save(fields().filter((x) => x.id !== row.id))}>{icon("M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13")}{tr("remove")}</button></Show>
            </footer>
          </div>
        </Show>
      </div>
    );
  };

  return (
    <section class="answers-to" inert={shut()}>
      <div class="ans__main">
        <h3>{tr("ans-title")}</h3>
        <p class="help">{tr("ans-help")}</p>
        <Show when={(props.shape?.shared ?? 0) > 1}><p class="help help--warn">{tr("ans-shared", { count: props.shape!.shared })}</p></Show>
        <Show when={fields().length === 0 && !file()}>
          <div class="recipes" role="group" aria-label={tr("recipes")}>
            <For each={RECIPES}>{(r) => (
              <button type="button" onClick={() => save(r.fields())}><b>{tr(`recipe-${r.id}`)}</b><span>{r.fields().map((f) => f.name).join(" · ")}</span><small>{tr(`recipe-${r.id}-for`)}</small></button>
            )}</For>
          </div>
          <p class="help">{tr("answer-free")}</p>
        </Show>
        <For each={fields().map((f) => f.id)}>{(id) => <Row id={id} />}</For>
        <Show when={!shut()}>
          <div class="ans__add">
            <input aria-label={tr("ans-new")} placeholder={tr("ans-new")} onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); const name = cleanName(e.currentTarget.value); if (name) { e.currentTarget.value = ""; add("string", name); } }} />
            <div><For each={kinds()}>{(t) => <button type="button" data-type={t.id} onClick={() => add(t.id)}>{icon(KIND_ICON[t.id])}{t.label}</button>}</For></div>
          </div>
        </Show>
        <Show when={anyPrivate(step().fields)}><p class="help">{tr("private-limits")}</p></Show>
        <Show when={!file()}><ShapeCode name={step().name} fields={fields()} /></Show>
      </div>
      <Show when={fields().length}>
        <div class="ans__see">
          <h4>{tr("ans-shape")}</h4>
          <dl><For each={fields()}>{(f) => <div><dt>{f.name}<em>{label(f.type)}{f.list ? ` · ${tr("ans-many")}` : ""}</em></dt><dd>{f.type === "choice" && f.options.length ? f.options.join(" · ") : f.private ? tr("ans-private-note") : tr("ans-filled")}</dd></div>}</For></dl>
        </div>
      </Show>
    </section>
  );
}
