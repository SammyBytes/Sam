import { For, Show, createEffect, createMemo, createSignal } from "solid-js";
import { type Datum, pretty } from "../../core/data";
import { setHint } from "../../state/store";
import { tr } from "../../i18n";
import { Layer } from "../../ui/layers";

const TOKEN = /(\{[^{}]+\.[^{}]+\})/;

function chip(ref: string): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = "token";
  el.contentEditable = "false";
  el.dataset.ref = ref;
  el.textContent = pretty(ref);
  return el;
}

const read = (node: Node): string =>
  [...node.childNodes].map((n) => {
    if (n.nodeType === Node.TEXT_NODE) return (n.textContent ?? "").replaceAll("\u00a0", " ");
    const el = n as HTMLElement;
    if (el.dataset.ref) return `{${el.dataset.ref}}`;
    if (el.tagName === "BR") return "\n";
    return (el.tagName === "DIV" ? "\n" : "") + read(el);
  }).join("");

export function Editor(props: { value: string; data: Datum[]; onChange: (text: string) => void; api?: (insert: (ref: string) => void) => void }) {
  let box!: HTMLDivElement;
  let range: Range | null = null;
  const [ask, setAsk] = createSignal<string | null>(null);
  const [active, setActive] = createSignal(0);
  const [spot, setSpot] = createSignal({ left: 8, top: 40 });
  const found = createMemo(() => { const q = (ask() ?? "").toLowerCase(); const rank = (d: Datum) => (d.field.toLowerCase().startsWith(q) ? 0 : d.step.name.toLowerCase().startsWith(q) ? 1 : 2);
    return props.data.filter((d) => pretty(d.ref).toLowerCase().split(/\s+/).some((word) => word.startsWith(q)) || pretty(d.ref).toLowerCase().startsWith(q)).sort((a, b) => rank(a) - rank(b)); });

  // The box keeps its own content while typing; it is only redrawn when the value changes from outside.
  createEffect(() => props.value, (value) => {
    queueMicrotask(() => {
      if (read(box) === value) return;
      box.replaceChildren(...value.split(TOKEN).filter(Boolean).map((part) => (TOKEN.test(part) ? chip(part.slice(1, -1)) : document.createTextNode(part))));
    });
  });
  // the lit card never outlives the menu that lit it
  createEffect(() => ask(), (open) => { if (open === null) setHint(null); });
  const remember = () => { const s = window.getSelection(); if (s?.rangeCount && box.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); };
  const typed = () => {
    remember();
    const node = range?.startContainer;
    const before = node?.nodeType === Node.TEXT_NODE ? node.textContent!.slice(0, range!.startOffset) : "";
    const match = /@([^@\s]*)$/.exec(before);
    setAsk(match ? match[1]! : null);
    if (match) {
      const caret = range!.getBoundingClientRect(), host = box.getBoundingClientRect();
      setSpot({ left: Math.max(0, Math.min(caret.left - host.left, host.width - 224)), top: caret.bottom - host.top + 6 });
    }
    setActive(0);
    props.onChange(read(box));
  };
  const insert = (ref: string) => {
    box.focus();
    const selection = window.getSelection()!;
    const at = range && box.contains(range.startContainer) ? range : (() => { const r = document.createRange(); r.selectNodeContents(box); r.collapse(false); return r; })();
    const node = at.startContainer;
    if (ask() !== null && node.nodeType === Node.TEXT_NODE && /@[^@\s]*$/.test(node.textContent!.slice(0, at.startOffset))) at.setStart(node, at.startOffset - ask()!.length - 1);
    at.deleteContents();
    // a chip never sticks to the word before it
    if (at.startContainer.nodeType === Node.TEXT_NODE && /\S$/.test(at.startContainer.textContent!.slice(0, at.startOffset))) { const gap = document.createTextNode("\u00a0"); at.insertNode(gap); at.setStartAfter(gap); at.collapse(true); }
    const space = document.createTextNode("\u00a0");
    at.insertNode(space);
    at.insertNode(chip(ref));
    at.setStartAfter(space);
    at.collapse(true);
    selection.removeAllRanges();
    selection.addRange(at);
    range = at.cloneRange();
    setAsk(null);
    props.onChange(read(box));
  };
  props.api?.(insert);
  const key = (e: KeyboardEvent) => {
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
      <div ref={(el) => (box = el)} class="editor__box" contenteditable="true" role="textbox" aria-multiline="true" aria-label={tr("prompt-label")} data-placeholder={tr("prompt-placeholder")} onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData?.getData("text/plain") ?? ""); }} onInput={typed} onKeyDown={key} onKeyUp={remember} onMouseUp={remember} onBlur={remember} />
      <Show when={ask() !== null && found().length > 0}>
        <ul class="editor__menu" role="listbox" style={{ left: `${spot().left}px`, top: `${spot().top}px` }}>
          <Layer close={() => setAsk(null)} inside={() => box.parentElement} />
          <For each={found()}>{(d) => <li><button type="button" tabindex="-1" data-active={found()[active()]?.ref === d.ref ? "" : undefined} onPointerEnter={() => setHint(d.step.id)} onPointerLeave={() => setHint(null)} onPointerDown={(e) => { e.preventDefault(); insert(d.ref); setHint(null); }}>{pretty(d.ref)}</button></li>}</For>
        </ul>
      </Show>
      <Show when={props.data.length > 0 && !props.api}>
        <button type="button" class="editor__add" aria-expanded={ask() !== null ? "true" : "false"} onPointerDown={(e) => e.preventDefault()} onClick={() => { setSpot({ left: 0, top: box.offsetHeight + 34 }); setActive(0); setAsk(ask() === null ? "" : null); }}>{tr("prompt-use")}<small>{tr("prompt-or")}</small></button>
      </Show>
    </div>
  );
}
