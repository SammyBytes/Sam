// What a step answers, written as text: names, types in colour, and indenting to put fields inside others.

import { createEffect, createMemo, createSignal, For, Show, untrack } from "solid-js";
import { Pascal, readField, schemaBlocks, type Field } from "./schema";
import { canHold, example, fromText, toText, typeWord, WORDS_SHOWN } from "./schema-text";

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const tone = (kind: string): string => {
  const k = plain(kind.trim());
  if (k.startsWith("lista de num") || k.startsWith("num")) return "number";
  if (k === "si/no" || k === "lista de si/no") return "boolean";
  if (k === "texto" || k === "lista") return "string";
  if (k.startsWith("lista de obj") || k === "objeto") return "object";
  return /[,|]/.test(k) ? "choice" : "unknown";
};
/** The rest of the type word being written, offered in grey. */
const completion = (line: string): string => {
  const m = /^[^:]*:\s*(\S.*)$/.exec(line);
  if (!m || /[,|]/.test(m[1]!)) return "";
  const typed = plain(m[1]!);
  const word = WORDS_SHOWN.find((w) => plain(w).startsWith(typed) && plain(w) !== typed);
  return word ? word.slice(m[1]!.length) : "";
};

export function Shape(props: { fields: Field[]; onChange: (fields: Field[]) => void; onRenames: (pairs: [string, string][]) => void; onFocus: () => void }) {
  let area!: HTMLTextAreaElement;
  const [text, setText] = createSignal(untrack(() => toText(props.fields)));
  const [caret, setCaret] = createSignal(-1);
  let before: Field[] = [];
  const read = createMemo(() => fromText(text(), untrack(() => props.fields)));
  // changed from outside (undo, a ready-made role): the text follows, unless it already says the same
  createEffect(() => toText(props.fields), (outside) => {
    if (outside !== toText(fromText(untrack(text), untrack(() => props.fields)).fields)) setText(outside);
  });
  const lineAt = (at: number) => { const start = area.value.lastIndexOf("\n", at - 1) + 1; const end = area.value.indexOf("\n", at); return { start, end: end < 0 ? area.value.length : end, index: area.value.slice(0, start).split("\n").length - 1 }; };
  const where = () => { const at = caret(); if (at < 0 || !area) return { index: -1, ghost: "" }; const l = lineAt(at); return { index: l.index, ghost: at === l.end ? completion(text().slice(l.start, l.end)) : "" }; };
  const apply = () => {
    setText(area.value);
    setCaret(area.selectionStart);
    props.onChange(fromText(area.value, untrack(() => props.fields)).fields);
  };
  /** Text typed by the editor itself keeps the browser's own undo. */
  const type = (value: string) => { area.focus(); document.execCommand("insertText", false, value); };
  const names = (fields: Field[], into = new Map<string, string>()): Map<string, string> => { for (const f of fields) { into.set(f.id, f.name); names(f.fields, into); } return into; };
  const done = () => {
    setCaret(-1);
    const now = names(props.fields);
    const pairs = [...names(before)].flatMap(([id, old]): [string, string][] => (now.has(id) && now.get(id) !== old ? [[old, now.get(id)!]] : []));
    before = props.fields;
    if (pairs.length) props.onRenames(pairs);
  };
  const key = (e: KeyboardEvent) => {
    const at = area.selectionStart;
    const l = lineAt(at);
    const line = area.value.slice(l.start, l.end);
    const pad = line.length - line.trimStart().length;
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey) {
      e.preventDefault();
      const inside = /:\s*(objeto|lista de objetos?)\s*$/i.test(line) ? 2 : 0;
      // an empty indented line steps back out
      if (!line.trim() && pad >= 2) { area.setSelectionRange(l.start, l.start + 2); document.execCommand("delete"); return; }
      type("\n" + " ".repeat(pad + (at === l.end ? inside : 0)));
    } else if (e.key === "Escape") { e.stopPropagation(); area.blur(); }
    else if (e.key === "Tab") {
      e.preventDefault();
      const ghost = !e.shiftKey && at === l.end ? completion(line) : "";
      if (ghost) { e.preventDefault(); type(ghost); return; }
      const above = area.value.slice(0, Math.max(0, l.start - 1)).split("\n").filter((x) => x.trim() && x.length - x.trimStart().length === pad).at(-1);
      // indenting is only offered under a line that can hold fields: a type is never overwritten
      if (!e.shiftKey && above !== undefined && canHold(above.trim())) { e.preventDefault(); area.setSelectionRange(l.start, l.start); type("  "); area.setSelectionRange(at + 2, at + 2); apply(); }
      else if (e.shiftKey && pad >= 2) { e.preventDefault(); area.setSelectionRange(l.start, l.start + 2); document.execCommand("delete"); area.setSelectionRange(Math.max(l.start, at - 2), Math.max(l.start, at - 2)); apply(); }
    }
  };
  const lines = createMemo(() => text().split("\n"));
  /** A line with no type says which one it will get, in grey. */
  const guessed = (i: number) => {
    const line = lines()[i] ?? "";
    const depth = (x: string) => x.length - x.trimStart().length;
    if (!line.trim() || line.includes(":") || where().index === i || depth(lines()[i + 1] ?? "") > depth(line)) return "";
    const read = readField(line.trim());
    return read && "field" in read ? `  ${typeWord(read.field)}` : "";
  };
  const problemOn = (i: number) => read().problems.find((p) => p.line === i);
  return (
    <div class="code">
      <div class="code__box">
        <pre class="code__paint" aria-hidden="true">
          <For each={lines().map((_, i) => i)}>
            {(i) => {
              const line = () => lines()[i] ?? "";
              const colon = () => line().indexOf(":");
              return (
                <div class="code__line" data-bad={problemOn(i) && where().index !== i ? "" : undefined} style={{ "--depth": String(Math.floor((line().length - line().trimStart().length) / 2)) }}>
                  <span class="code__name">{colon() < 0 ? line() : line().slice(0, colon())}</span>
                  <Show when={colon() >= 0}><span class="code__colon">:</span><span class="code__type" data-type={tone(line().slice(colon() + 1))}>{line().slice(colon() + 1)}</span></Show>
                  <Show when={where().index === i && where().ghost}><span class="code__ghost">{where().ghost}</span></Show>
                  <span class="code__ghost">{guessed(i)}</span>
                  {"\u200b"}
                </div>
              );
            }}
          </For>
        </pre>
        <textarea ref={(el) => (area = el)} class="code__input" aria-label="Qué responde" spellcheck={false} wrap="off" rows={Math.max(3, lines().length)} value={text()} placeholder={"aprobado: sí/no\nprioridad: alta, media, baja"} onInput={apply} onKeyDown={key} onKeyUp={() => setCaret(area.selectionStart)} onClick={() => setCaret(area.selectionStart)} onFocus={() => { before = untrack(() => props.fields); setCaret(area.selectionStart); props.onFocus(); }} onBlur={done} />
      </div>
      <For each={read().problems.filter((p) => p.line !== where().index).slice(0, 3)}>{(p) => <p class="help help--warn">Línea {p.line + 1}: {p.text}</p>}</For>
      <p class="code__hint">Un campo por línea · <b>:</b> su tipo, o opciones con comas · sangría para meterlo dentro (Tab)</p>
      <Show when={!text().trim()}><button type="button" class="link" onClick={() => { const fields = example(); props.onChange(fields); setText(toText(fields)); }}>Escribir un ejemplo</button></Show>
    </div>
  );
}

/** The same shape as Sam writes it. */
export function ShapeCode(props: { name: string; fields: Field[] }) {
  const [shown, setShown] = createSignal(false);
  return (
    <Show when={props.fields.length > 0}>
      <button type="button" class="fold" aria-expanded={shown() ? "true" : "false"} onClick={() => setShown(!shown())}><span>Ver como código</span></button>
      <Show when={shown()}><pre class="shape__code">{schemaBlocks(`${Pascal(props.name)}Answer`, props.fields).join("\n").trim()}</pre></Show>
    </Show>
  );
}
