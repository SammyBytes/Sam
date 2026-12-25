// An answer as a person reads it. Built as elements, never as HTML: what an agent writes cannot become markup.

import { For, Match, Switch } from "solid-js";
import { blocks, type Block, type Span } from "../core/markdown";

const Line = (props: { spans: Span[] }) => (
  <For each={props.spans}>{(s) => (s.style === "strong" ? <strong>{s.text}</strong> : s.style === "code" ? <code>{s.text}</code> : s.text)}</For>
);

function Part(props: { block: Block }) {
  const b = props.block;
  return (
    <Switch>
      <Match when={b.kind === "code" && b}>{(code) => <pre>{code().text}</pre>}</Match>
      <Match when={b.kind === "heading" && b}>{(head) => <h4><Line spans={head().spans} /></h4>}</Match>
      <Match when={b.kind === "text" && b}>{(text) => <p><Line spans={text().spans} /></p>}</Match>
      <Match when={b.kind === "list" && !b.ordered && b}>{(list) => <ul><For each={list().items}>{(item) => <li><Line spans={item} /></li>}</For></ul>}</Match>
      <Match when={b.kind === "list" && b.ordered && b}>{(list) => <ol><For each={list().items}>{(item) => <li><Line spans={item} /></li>}</For></ol>}</Match>
    </Switch>
  );
}

export function Markdown(props: { text: string; class?: string }) {
  return (
    <div class={`md ${props.class ?? ""}`}>
      <For each={blocks(props.text)}>{(block) => <Part block={block} />}</For>
    </div>
  );
}
