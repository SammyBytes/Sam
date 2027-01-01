// What this step asks of its agent, in a hand-written `.sb`: one box to write in, with the data of earlier steps put
// where it goes as chips. Only what the file says of each value is shown: its name, its type and the step it comes
// from, never a made-up example. A private value cannot be put in: it never reaches a model.

import { createSignal, untrack } from "solid-js";
import { fromText, mark, MARKED, plain, toText, write, type Block, type Message } from "../../../core/sbview/message";
import { Editor, type Marks, type Pick, type Tray } from "../../editor/PromptEditor";
import { tr } from "../../../i18n";

export function MessageSection(props: { message: Message; change: (blocks: Block[]) => void }) {
  const { blocks, sources } = untrack(() => props.message);
  const [text, setText] = createSignal(toText(blocks));
  // made once for the step on show: the names are read in the language of that moment
  const { marks, data, tray } = untrack(() => {
    const type = (t: string) => tr(`msg-type-${t}`);
    const whole = (s: Message["sources"][number]) => (s.fields.length ? tr("msg-whole", { name: s.name }) : s.name);
    const open = (s: Message["sources"][number]) => s.fields.filter((f) => !f.private);
    const note = (s: Message["sources"][number]) => (s.fields.length ? tr("msg-fields", { count: s.fields.length }) : "");

    const labels = new Map(sources.flatMap((s): [string, string][] => [[s.from, whole(s)], ...s.fields.map((f): [string, string] => [`${s.from}.${f.name}`, f.name])]));
    const marks: Marks = { split: MARKED, wrap: mark, ref: (part) => part, label: (ref) => labels.get(ref) ?? ref };
    const data: Pick[] = sources.flatMap((s) => {
      const step = { id: "", name: s.name };
      return [{ ref: s.from, field: s.name, step, note: note(s) }, ...open(s).map((f) => ({ ref: `${s.from}.${f.name}`, field: f.name, step, note: `${s.name} · ${type(f.type)}` }))];
    });
    const group = (s: Message["sources"][number]) => ({
      name: s.input ? tr("msg-from-start") : tr("msg-from", { name: s.name }),
      items: [{ ref: s.from, label: whole(s), note: note(s) }, ...open(s).map((f) => ({ ref: `${s.from}.${f.name}`, label: f.name, note: type(f.type) }))],
      locked: s.fields.filter((f) => f.private).map((f) => f.name),
    });
    // what the flow is given stands together, as one place it comes from
    const tray = sources.map(group).reduce<Tray[]>((all, next) => {
      const same = all.find((g) => g.name === next.name);
      if (same) { same.items.push(...next.items); same.locked.push(...next.locked); } else all.push(next);
      return all;
    }, []);
    return { marks, data, tray };
  });

  const put = (next: string) => {
    setText(next);
    props.change(fromText(next, sources));
  };
  const said = () => fromText(text(), sources);
  /** Only what the person wrote can be counted: the values are not known until it runs. */
  const size = () => Math.ceil(said().map((b) => ("text" in b ? b.text : "")).join("").length / 4);

  return (
    <section class="message">
      <div class="message__write">
        <h3>{tr("msg-title")}</h3>
        <p class="help">{tr("msg-help")}</p>
        <Editor value={text()} data={data} onChange={put} marks={marks} eager tray={tray} label={tr("msg-title")} api={() => {}} />
      </div>
      <div class="message__see">
        <details open>
          <summary>{tr("msg-as-model")}<small>{tr("msg-size", { count: size() })}</small></summary>
          <pre>{plain(said())}</pre>
          <p class="help">{tr("msg-filled")}</p>
          {/* for who reads the file: shut until asked */}
          <details><summary class="message__code">{tr("msg-as-file")}</summary><pre>{write(said())}</pre></details>
        </details>
      </div>
    </section>
  );
}
