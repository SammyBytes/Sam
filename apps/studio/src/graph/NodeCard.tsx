import { useContext } from "solid-js";
import { Handle, Position, type NodeProps } from "@dschz/solid-flow";
import type { Brand } from "../domain/brand";
import type { Direction } from "../domain/direction";
import type { NodeKind } from "../domain/layout";
import { nodeRun } from "../domain/run";
import { Card, Icon, type IconName } from "../ui";
import { CLAUDE_MARK, OPENAI_MARK } from "./brands";
import { RunContext } from "./run-context";

export type CardData = { kind: NodeKind; title: string; detail?: string; brand?: Brand; direction: Direction };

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
  const down = () => props.data.direction === "down";
  const run = useContext(RunContext);
  const view = () => (run ? nodeRun(run(), props.id) : {});
  return (
    <>
      <Handle type="target" position={down() ? Position.Top : Position.Left} />
      <Card title={props.data.title} detail={props.data.detail} selected={props.selected} status={view().status} note={view().note} mark={<Mark data={props.data} />} />
      <Handle type="source" position={down() ? Position.Bottom : Position.Right} />
      {/* The arrow that returns to the start of a loop runs on the side of the flow; these handles stay invisible. */}
      <Handle type="source" id="loop-out" position={down() ? Position.Right : Position.Bottom} />
      <Handle type="target" id="loop-in" position={down() ? Position.Right : Position.Bottom} />
    </>
  );
}
