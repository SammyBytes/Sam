// An agent's answer, drawn as it meant it. Links stay as written: the window must not navigate away.
import { For, createMemo } from "solid-js";
import { type Block, type Span, blocks } from "../core/markdown";

const TAG = { code: "code", bold: "strong", italic: "em" } as const;

const Line = (props: { spans: Span[] }) => (
  <For each={props.spans}>{(s) => (s.kind === "text" ? s.text : TAG[s.kind] === "code" ? <code>{s.text}</code> : s.kind === "bold" ? <strong>{s.text}</strong> : <em>{s.text}</em>)}</For>
);

function One(props: { block: Block }) {
  const b = props.block;
  switch (b.kind) {
    case "heading": return <h4 data-level={b.level}><Line spans={b.spans} /></h4>;
    case "paragraph": return <p><Line spans={b.spans} /></p>;
    case "quote": return <blockquote><Line spans={b.spans} /></blockquote>;
    case "code": return <pre><code>{b.text}</code></pre>;
    case "rule": return <hr />;
    case "list": {
      const items = <For each={b.items}>{(item) => <li data-depth={item.depth}><Line spans={item.spans} /></li>}</For>;
      return b.ordered ? <ol>{items}</ol> : <ul>{items}</ul>;
    }
    case "table": return (
      <div class="md__table"><table>
        <thead><tr><For each={b.head}>{(c) => <th><Line spans={c} /></th>}</For></tr></thead>
        <tbody><For each={b.rows}>{(row) => <tr><For each={row}>{(c) => <td><Line spans={c} /></td>}</For></tr>}</For></tbody>
      </table></div>
    );
  }
}

export function Markdown(props: { text: string; class?: string }) {
  const parsed = createMemo(() => blocks(props.text));
  return <div class={props.class ? `md ${props.class}` : "md"}><For each={parsed()}>{(block) => <One block={block} />}</For></div>;
}
