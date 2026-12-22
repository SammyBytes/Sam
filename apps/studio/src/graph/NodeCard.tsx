import { createSignal, Show, useContext } from "solid-js";
import { Handle, Position, type NodeProps } from "@dschz/solid-flow";
import type { Brand } from "../domain/brand";
import type { Direction } from "../domain/direction";
import type { NodeKind } from "../domain/layout";
import { nodeRun } from "../domain/run";
import { Card, Icon, type IconName } from "../ui";
import { CLAUDE_MARK, OPENAI_MARK } from "./brands";
import { HoverPreview } from "./HoverPreview";
import { AddContext, isStepCard, SHORTCUTS } from "./add-context";
import { RunContext } from "./run-context";

export type CardData = { kind: NodeKind; title: string; detail?: string; brand?: Brand; direction: Direction; /** A step put on the canvas that is not connected to the flow yet. */ draft?: boolean; /** Just appeared on the canvas: it animates in. */ fresh?: boolean };

const KIND_ICON: Record<NodeKind, IconName> = {
  start: "play",
  agent: "spark",
  check: "check",
  branch: "branch",
  loop: "repeat",
  for: "list",
  slot: "plus",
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
  const add = useContext(AddContext);
  const view = () => (run ? nodeRun(run(), props.id) : {});
  const step = () => run?.().steps[props.id];
  const [hovered, setHovered] = createSignal(false);
  return (
    <div class="node-card" data-kind={props.data.kind} data-draft={props.data.draft ? "" : undefined} data-fresh={props.data.fresh ? "" : undefined} data-tour={props.data.kind === "agent" ? "agent-card" : undefined} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
      <Handle type="target" position={down() ? Position.Top : Position.Left} />
      <Show when={add?.enabled() && !props.data.draft && isStepCard(props.id)}>
        <div class="node-card__tools nodrag" role="toolbar" aria-label={`Actions for ${props.data.title}`} onClick={(event) => event.stopPropagation()}>
          <button type="button" class="node-card__tool" aria-label="Duplicate" title={`Duplicate (${SHORTCUTS.duplicate})`} onClick={() => add!.act(props.id, "duplicate")}><Icon name="copy" size="sm" /></button>
          <button type="button" class="node-card__tool" aria-label="Delete" title={`Delete (${SHORTCUTS.delete})`} onClick={() => add!.act(props.id, "delete")}><Icon name="trash" size="sm" /></button>
          <button type="button" class="node-card__tool" aria-label="More actions" title="More actions" aria-haspopup="menu" onClick={(event) => add!.menu(props.id, event.clientX, event.clientY)}><Icon name="more" size="sm" /></button>
        </div>
      </Show>
      <Show when={hovered() && step() && (step()!.prompt || step()!.output || step()!.status === "running")}>
        <HoverPreview step={step()!} />
      </Show>
      <Card title={props.data.title} detail={props.data.detail} selected={props.selected} status={view().status} note={view().note} mark={<Mark data={props.data} />} />
      <Show when={props.data.kind === "branch" && !props.data.draft} fallback={<Handle type="source" position={down() ? Position.Bottom : Position.Right} />}>
        <Handle type="source" id="then" class="node-card__out" position={down() ? Position.Bottom : Position.Right} />
        <Handle type="source" id="else" class="node-card__out" position={down() ? Position.Bottom : Position.Right} />
        <span class="node-card__out-label" data-out="then" data-down={down() ? "" : undefined}>true</span>
        <span class="node-card__out-label" data-out="else" data-down={down() ? "" : undefined}>false</span>
      </Show>
      <Show when={props.data.draft}>
        <button type="button" class="node-card__remove nodrag" aria-label={`Remove ${props.data.title} from the canvas`} onClick={(event) => { event.stopPropagation(); add?.removeDraft(props.id); }}><Icon name="x" size="sm" /></button>
      </Show>
      {/* The arrow that returns to the start of a loop runs on the side of the flow; these handles stay invisible. */}
      <Handle type="source" id="loop-out" position={down() ? Position.Right : Position.Bottom} />
      <Handle type="target" id="loop-in" position={down() ? Position.Right : Position.Bottom} />
    </div>
  );
}
