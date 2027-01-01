import { For, Show, createEffect, createMemo, createSignal, untrack } from "solid-js";
import { pretty } from "../../core/data";
import { setHint } from "../../state/store";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

const TOKEN = /(\{[^{}]+\.[^{}]+\})/;

/** A value that can be put in the text. */
export type Pick = { ref: string; field: string; step: { id: string; name: string }; note?: string };
/** The values offered under the box, by where they come from; a locked one is only named. */
export type Tray = { name: string; items: { ref: string; label: string; note: string }[]; locked: string[] };
/** How a value is written in the text, and what its chip says. */
export type Marks = { split: RegExp; wrap: (ref: string) => string; ref: (part: string) => string; label: (ref: string) => string };
const BRACES: Marks = { split: TOKEN, wrap: (ref) => `{${ref}}`, ref: (part) => part.slice(1, -1), label: pretty };

function chip(ref: string, label = pretty(ref)): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = "token";
  el.contentEditable = "false";
  el.dataset.ref = ref;
  el.textContent = label;
  return el;
}

/** A place inside a chip is moved just after it: what is put there would be lost. */
function outside(at: Range): Range {
  const chipped = (at.startContainer instanceof Element ? at.startContainer : at.startContainer.parentElement)?.closest(".token");
  if (chipped) { at.setStartAfter(chipped); at.collapse(true); }
  return at;
}

const under = (x: number, y: number): Range | null => {
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  if (!doc.caretPositionFromPoint) return doc.caretRangeFromPoint?.(x, y) ?? null;
  const at = doc.caretPositionFromPoint(x, y);
  if (!at) return null;
  const made = document.createRange();
  made.setStart(at.offsetNode, at.offset);
  return made;
};

const read = (node: Node, wrap: Marks["wrap"]): string =>
  [...node.childNodes].map((n) => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replaceAll("\u00a0", " ");
    const el = n as HTMLElement;
    if (el.dataset.ref) return wrap(el.dataset.ref);
    if (el.tagName === "BR") return "\n";
    return (el.tagName === "DIV" ? "\n" : "") + read(el, wrap);
  }).join("");

export function Editor(props: { value: string; data: Pick[]; onChange: (text: string) => void; api?: (insert: (ref: string) => void) => void;
  marks?: Marks; /** Offer a value as soon as its name is being typed, without `@`. */ eager?: boolean; tray?: Tray[]; label?: string }) {
  let box!: HTMLDivElement;
  let range: Range | null = null;
  /** How much of what was typed the chosen value takes the place of. */
  let asked = 0;
  const marks = untrack(() => props.marks) ?? BRACES;
  const made = (ref: string) => chip(ref, marks.label(ref));
  const text = () => read(box, marks.wrap);
  const [ask, setAsk] = createSignal<string | null>(null);
  const [active, setActive] = createSignal(0);
  const [spot, setSpot] = createSignal({ left: 8, top: 40 });
  const found = createMemo(() => { const q = (ask() ?? "").toLowerCase(); const rank = (d: Pick) => (d.field.toLowerCase().startsWith(q) ? 0 : d.step.name.toLowerCase().startsWith(q) ? 1 : 2);
    return props.data.filter((d) => { const said = marks.label(d.ref).toLowerCase(); return said.split(/\s+/).some((word) => word.startsWith(q)) || said.startsWith(q); }).sort((a, b) => rank(a) - rank(b)); });

  // The box keeps its own content while typing; it is only redrawn when the value changes from outside.
  createEffect(() => props.value, (value) => {
    queueMicrotask(() => {
      if (text() === value) return;
      box.replaceChildren(...value.split(new RegExp(marks.split.source)).map((part, i) => (i % 2 ? made(marks.ref(part)) : document.createTextNode(part))));
      // the old place no longer exists: what comes next goes at the end
      range = null;
    });
  });
  // the lit card never outlives the menu that lit it
  createEffect(() => ask(), (open) => { if (open === null) setHint(null); });
  const remember = () => { const s = window.getSelection(); if (s?.rangeCount && box.contains(s.anchorNode)) range = outside(s.getRangeAt(0).cloneRange()); };
  const typed = () => {
    remember();
    const node = range?.startContainer;
    const before = node?.nodeType === Node.TEXT_NODE ? node.textContent!.slice(0, range!.startOffset) : "";
    // `@` asks for the list; naming a value asks for that one
    const match = /@([^@\s]*)$/.exec(before) ?? (props.eager ? /(?<![\p{L}_])([\p{L}_]{2,})$/u.exec(before) : null);
    asked = match ? match[0].length : 0;
    setAsk(match ? match[1]! : null);
    if (match) {
      const caret = range!.getBoundingClientRect(), host = box.getBoundingClientRect();
      setSpot({ left: Math.max(0, Math.min(caret.left - host.left, host.width - 224)), top: caret.bottom - host.top + 6 });
    }
    setActive(0);
    props.onChange(text());
  };
  const insert = (ref: string) => {
    box.focus();
    const selection = window.getSelection()!;
    const at = range && box.contains(range.startContainer) ? range : (() => { const r = document.createRange(); r.selectNodeContents(box); r.collapse(false); return r; })();
    const node = at.startContainer;
    if (ask() !== null && asked && node.nodeType === Node.TEXT_NODE && at.startOffset >= asked) at.setStart(node, at.startOffset - asked);
    outside(at).deleteContents();
    // a chip never sticks to the word before it
    if (at.startContainer.nodeType === Node.TEXT_NODE && /\S$/.test(at.startContainer.textContent!.slice(0, at.startOffset))) { const gap = document.createTextNode("\u00a0"); at.insertNode(gap); at.setStartAfter(gap); at.collapse(true); }
    const space = document.createTextNode("\u00a0");
    at.insertNode(space);
    at.insertNode(made(ref));
    at.setStartAfter(space);
    at.collapse(true);
    selection.removeAllRanges();
    selection.addRange(at);
    range = at.cloneRange();
    setAsk(null);
    props.onChange(text());
  };
  props.api?.(insert);
  // a chip is pressed to change or remove it, and dragged to move it
  const [picked, setPicked] = createSignal<HTMLElement | null>(null);
  let held: { chip: HTMLElement; x: number; y: number; moved: boolean } | null = null;
  const done = () => { range = null; setPicked(null); props.onChange(text()); };
  const grab = (e: PointerEvent) => {
    const found = (e.target as Element).closest<HTMLElement>(".token");
    if (!found) return void setPicked(null);
    e.preventDefault();
    held = { chip: found, x: e.clientX, y: e.clientY, moved: false };
    box.setPointerCapture(e.pointerId);
  };
  const drag = (e: PointerEvent) => {
    if (!held || (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 5)) return;
    held.moved = true;
    held.chip.dataset.moving = "";
    setPicked(null);
    // the text cursor follows the pointer, to show where it will land
    const at = under(e.clientX, e.clientY);
    if (at && box.contains(at.startContainer)) { box.focus(); const s = window.getSelection()!; s.removeAllRanges(); s.addRange(outside(at)); }
  };
  const drop = (e: PointerEvent) => {
    const was = held;
    held = null;
    if (!was) return;
    delete was.chip.dataset.moving;
    if (!was.moved) {
      const host = box.getBoundingClientRect(), seen = was.chip.getBoundingClientRect();
      setSpot({ left: Math.max(0, Math.min(seen.left - host.left, host.width - 224)), top: seen.bottom - host.top + 6 });
      return void setPicked(was.chip);
    }
    const at = under(e.clientX, e.clientY);
    if (!at || !box.contains(at.startContainer)) return;
    // never in the middle of a word
    const text = at.startContainer.nodeType === Node.TEXT_NODE ? at.startContainer.textContent! : "";
    let i = at.startOffset;
    if (/\S/.test(text[i - 1] ?? " ") && /\S/.test(text[i] ?? " ")) { while (i > 0 && /\S/.test(text[i - 1]!)) i--; at.setStart(at.startContainer, i); at.collapse(true); }
    outside(at).insertNode(was.chip);
    if (/^[^\s\u00a0]/.test(was.chip.nextSibling?.textContent ?? "")) was.chip.after("\u00a0");
    done();
  };
  // a value taken from the tray is pressed to put it where the cursor is, or dragged to where it should go
  let taken: { ref: string; x: number; y: number; moved: boolean } | null = null;
  const take = (e: PointerEvent, ref: string) => {
    e.preventDefault();
    setAsk(null);
    taken = { ref, x: e.clientX, y: e.clientY, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const carry = (e: PointerEvent) => {
    if (!taken || (!taken.moved && Math.hypot(e.clientX - taken.x, e.clientY - taken.y) < 5)) return;
    taken.moved = true;
    const at = under(e.clientX, e.clientY);
    if (at && box.contains(at.startContainer)) { box.focus(); const s = window.getSelection()!; s.removeAllRanges(); s.addRange(outside(at)); }
  };
  const leave = (e: PointerEvent) => {
    const was = taken;
    taken = null;
    if (!was || e.type === "pointercancel") return;
    if (was.moved) {
      const at = under(e.clientX, e.clientY);
      if (!at || !box.contains(at.startContainer)) return;
      range = outside(at);
    }
    insert(was.ref);
  };
  const key = (e: KeyboardEvent) => {
    // a new line is a new line in the text, not a box of its own
    if (e.key === "Enter" && (ask() === null || !found().length) && props.tray) { e.preventDefault(); document.execCommand("insertLineBreak"); return; }
    if (ask() === null || !found().length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") setActive((active() + (e.key === "ArrowDown" ? 1 : found().length - 1)) % found().length);
    else if (e.key === "Enter" || e.key === "Tab") insert(found()[active()]!.ref);
    else if (e.key === "Escape") setAsk(null);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div class="editor">
      <div ref={(el) => (box = el)} class="editor__box" contenteditable="true" role="textbox" aria-multiline="true" aria-label={props.label ?? tr("prompt-label")} data-placeholder={props.label ?? tr("prompt-placeholder")} onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? ""); }} onInput={typed} onKeyDown={key} onKeyUp={remember} onMouseUp={remember} onBlur={remember} onPointerDown={grab} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop} />
      <Show when={!props.tray && props.data.length > 0 && props.value.includes("{")}><p class="editor__how">{tr("chip-how")}</p></Show>
      <Show when={props.tray}>
        <div class="tray">
          <p>{tr("tray-title")}</p>
          <For each={props.tray}>{(group) => (
            <div>
              <b>{group.name}</b>
              <For each={group.items}>{(item) => (
                <button type="button" data-give={item.ref} data-used={props.value.includes(marks.wrap(item.ref)) ? "" : undefined} onPointerDown={(e) => take(e, item.ref)} onPointerMove={carry} onPointerUp={leave} onPointerCancel={leave} onClick={(e) => { if (e.detail === 0) insert(item.ref); }}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" /></svg>{item.label}<small>{item.note}</small>
                </button>
              )}</For>
              <For each={group.locked}>{(name) => <span title={tr("msg-private")}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z" /></svg>{name}<small>{tr("tray-private")}</small></span>}</For>
            </div>
          )}</For>
        </div>
      </Show>
      <Show when={picked()}>
        <ul class="editor__menu" style={{ left: `${spot().left}px`, top: `${spot().top}px` }}>
          <Layer close={() => setPicked(null)} inside={() => box.parentElement} />
          <li><button type="button" class="editor__out" onClick={() => { picked()!.remove(); done(); }}>{tr("chip-remove")}</button></li>
          <For each={props.data.filter((d) => d.ref !== picked()?.dataset.ref)}>{(d) => <li><button type="button" onClick={() => { picked()!.replaceWith(made(d.ref)); done(); }}>{tr("chip-change", { what: marks.label(d.ref) })}</button></li>}</For>
        </ul>
      </Show>
      <Show when={ask() !== null && found().length > 0}>
        <ul class="editor__menu" role="listbox" style={{ left: `${spot().left}px`, top: `${spot().top}px` }}>
          <Layer close={() => setAsk(null)} inside={() => box.parentElement} />
          <For each={found()}>{(d) => <li><button type="button" tabindex="-1" data-active={found()[active()]?.ref === d.ref ? "" : undefined} onPointerEnter={() => setHint(d.step.id)} onPointerLeave={() => setHint(null)} onPointerDown={(e) => { e.preventDefault(); insert(d.ref); setHint(null); }}>{marks.label(d.ref)}<Show when={d.note}><small>{d.note}</small></Show></button></li>}</For>
        </ul>
      </Show>
      <Show when={props.data.length > 0 && !props.api}>
        <button type="button" class="editor__add" aria-expanded={ask() !== null ? "true" : "false"} onPointerDown={(e) => e.preventDefault()} onClick={() => { setSpot({ left: 0, top: box.offsetHeight + 34 }); setActive(0); setAsk(ask() === null ? "" : null); }}>{tr("prompt-use")}<small>{tr("prompt-or")}</small></button>
      </Show>
    </div>
  );
}
