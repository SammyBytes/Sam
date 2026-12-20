import { Handle, Position, type NodeProps } from "@dschz/solid-flow";
import type { Brand } from "../domain/brand";
import type { NodeKind } from "../domain/layout";
import { Card, Icon, type IconName } from "../ui";
import { CLAUDE_MARK, OPENAI_MARK } from "./brands";

export type CardData = { kind: NodeKind; title: string; detail?: string; brand?: Brand };

const KIND_ICON: Record<NodeKind, IconName> = {
  start: "play",
  agent: "spark",
  check: "check",
  branch: "branch",
  loop: "repeat",
  for: "list",
};

const BRAND_MARK: Partial<Record<Brand, string>> = { claude: CLAUDE_MARK, openai: OPENAI_MARK };

function Mark(props: { data: CardData }) {
  const path = () => (props.data.brand ? BRAND_MARK[props.data.brand] : undefined);
  return path() ? (
    <svg viewBox="0 0 24 24" fill="currentColor" role="img" aria-label={props.data.brand}>
      <path d={path()} />
    </svg>
  ) : (
    <Icon name={KIND_ICON[props.data.kind]} size="xl" />
  );
}

/** One node of the flow, drawn as a card. Add a node kind by giving it an icon above. */
export function NodeCard(props: NodeProps<CardData>) {
  return (
    <>
      <Handle type="target" position={Position.Left} />
      <Card title={props.data.title} detail={props.data.detail} selected={props.selected} mark={<Mark data={props.data} />} />
      <Handle type="source" position={Position.Right} />
      {/* Bottom handles carry the arrow that returns to the start of a loop; they stay invisible. */}
      <Handle type="source" id="loop-out" position={Position.Bottom} />
      <Handle type="target" id="loop-in" position={Position.Bottom} />
    </>
  );
}
