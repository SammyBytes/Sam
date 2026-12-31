// What this step sends its agent, in a hand-written `.sb`: the person's text with the data put where it goes. A
// value is sent whole or by the fields chosen; a private field cannot be chosen, its value never reaches a model.

import { createSignal, For, Show, untrack } from "solid-js";
import { plain, write, type Block, type Message, type Source } from "../../../core/sbview/message";
import { tr } from "../../../i18n";

const icon = (d: string) => <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
type Data = Extract<Block, { from: string }>;

export function MessageSection(props: { message: Message; change: (blocks: Block[]) => void }) {
  const sources = untrack(() => props.message.sources);
  const [blocks, setBlocks] = createSignal<Block[]>(untrack(() => props.message.blocks));
  const put = (next: Block[]) => {
    const kept = next.length ? next : [{ text: "" }];
    setBlocks(kept);
    props.change(kept);
  };
  const at = (i: number, block: Block) => put(blocks().map((b, j) => (j === i ? block : b)));
  const drop = (i: number) => put(blocks().filter((_, j) => j !== i));
  const up = (i: number) => { const next = [...blocks()]; [next[i - 1], next[i]] = [next[i]!, next[i - 1]!]; put(next); };
  /** Data goes on a line of its own after what is written. */
  const add = (from: string) => {
    const next = [...blocks()];
    const last = next.at(-1);
    if (last && "text" in last && last.text === "") next.pop();
    else if (last && "text" in last && !last.text.endsWith("\n")) next[next.length - 1] = { text: `${last.text}\n` };
    else if (last && "from" in last) next.push({ text: "\n" });
    put([...next, { from, fields: null }]);
  };
  const between = (i: number) => (blocks()[i] as { text?: string }).text === "\n" && "from" in (blocks()[i - 1] ?? {}) && "from" in (blocks()[i + 1] ?? {});
  /** The box just added takes the cursor. */
  let fresh = -1;
  const addText = () => (fresh = blocks().length, put([...blocks(), { text: blocks().some((b) => "from" in b) ? "\n" : "" }]));
  return (
    <section class="message">
      <div class="message__write">
        <h3>{tr("msg-title")}</h3>
        <p class="help">{tr("msg-help")}</p>
        <div class="message__blocks">
          {/* by position, so that the box being typed in keeps the cursor */}
          <For each={blocks()} keyed={false}>{(block, i) => (
            <Show when={"from" in block() ? (block() as Data) : null} fallback={
              /* a line break alone between two values is only how the file parts them */
              <Show when={!between(i)}><TextBlock text={(block() as { text: string }).text ?? ""} fresh={fresh === i} change={(text) => at(i, { text })} drop={() => drop(i)} /></Show>
            }>
              {(data) => <DataBlock block={data()} source={sources.find((s) => s.from === data().from)} first={i === 0} change={(b) => at(i, b)} up={() => up(i)} drop={() => drop(i)} />}
            </Show>
          )}</For>
          <div class="message__add">
            <button type="button" onClick={addText}>{icon("M5 6h14M12 6v13")}{tr("msg-add-text")}</button>
            <For each={sources}>{(s) => <button type="button" title={s.from} onClick={() => add(s.from)}>{icon("M12 5v14M5 12h14")}{s.name}</button>}</For>
          </div>
        </div>
      </div>
      <div class="message__preview">
        <h3>{tr("msg-as-model")}</h3>
        <pre>{plain(blocks())}</pre>
        {/* for who reads the file: shut until asked */}
        <details><summary>{tr("msg-as-file")}</summary><pre>{write(blocks())}</pre></details>
      </div>
    </section>
  );
}

function DataBlock(props: { block: Data; source: Source | undefined; first: boolean; change: (block: Block) => void; up: () => void; drop: () => void }) {
  const open = () => props.source?.fields ?? [];
  const toggle = (name: string) => {
    const had = props.block.fields ?? [];
    const next = had.includes(name) ? had.filter((f) => f !== name) : open().map((f) => f.name).filter((f) => f === name || had.includes(f));
    // the last field taken out would send nothing: it stays
    if (next.length) props.change({ from: props.block.from, fields: next });
  };
  const some = () => props.change({ from: props.block.from, fields: open().filter((f) => !f.private).slice(0, 1).map((f) => f.name) });
  return (
    <div class="message__data">
      <header>
        {icon("M4 8h13l-4-4M20 16H7l4 4")}
        <b>{props.block.from}</b>
        <span />
        <Show when={!props.first}><button type="button" aria-label={tr("msg-up")} title={tr("msg-up")} onClick={props.up}>{icon("M12 19V5M6 11l6-6 6 6")}</button></Show>
        <button type="button" aria-label={tr("msg-remove")} title={tr("msg-remove")} onClick={props.drop}>{icon("M6 6l12 12M18 6L6 18")}</button>
      </header>
      <Show when={open().some((f) => !f.private)}>
        <div class="seg" role="group">
          <button type="button" aria-pressed={props.block.fields ? "false" : "true"} onClick={() => props.change({ from: props.block.from, fields: null })}>{tr("msg-all")}</button>
          <button type="button" aria-pressed={props.block.fields ? "true" : "false"} onClick={() => { if (!props.block.fields) some(); }}>{tr("msg-some")}</button>
        </div>
      </Show>
      <Show when={props.block.fields}>
        <For each={open()}>{(f) => (
          <label class="message__field">
            <input type="checkbox" checked={props.block.fields?.includes(f.name) ?? false} disabled={f.private} onChange={() => toggle(f.name)} />
            <b>{f.name}</b>
            <small>{f.private ? tr("msg-private") : f.type}</small>
          </label>
        )}</For>
      </Show>
    </div>
  );
}

/** A line break at either end parts the text from the values beside it: kept, and not shown as an empty line. */
function TextBlock(props: { text: string; fresh: boolean; change: (text: string) => void; drop: () => void }) {
  const lead = () => (props.text.startsWith("\n") ? "\n" : "");
  const trail = () => (props.text.length > 1 && props.text.endsWith("\n") ? "\n" : "");
  const shown = () => props.text.slice(lead().length, props.text.length - trail().length);
  return (
    <div class="message__text">
      <textarea aria-label={tr("msg-text")} placeholder={tr("msg-text")} rows={Math.max(1, shown().split("\n").length)} value={shown()} ref={(el) => { if (untrack(() => props.fresh)) queueMicrotask(() => el.focus()); }} onInput={(e) => props.change(`${lead()}${e.currentTarget.value}${trail()}`)} />
      <button type="button" aria-label={tr("msg-remove")} title={tr("msg-remove")} onClick={props.drop}>{icon("M6 6l12 12M18 6L6 18")}</button>
    </div>
  );
}
