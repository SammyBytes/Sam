import { useContext } from "solid-js";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, Position, type EdgeProps } from "@dschz/solid-flow";
import { isSlot } from "../domain/layout";
import { Icon } from "../ui";
import { AddContext } from "./add-context";
import "./add-edge.css";

/** How far from the card the "+" sits, so it stays clear of the arrow's own label ("yes", "no"). */
const GAP = 32;

/** The usual arrow between two cards, plus a "+" next to the card it leads to while the flow is being edited. */
export function AddEdge(props: EdgeProps) {
  const add = useContext(AddContext);
  const path = () => getSmoothStepPath({ sourceX: props.sourceX, sourceY: props.sourceY, targetX: props.targetX, targetY: props.targetY, sourcePosition: props.sourcePosition, targetPosition: props.targetPosition });
  const plus = () => (props.targetPosition === Position.Left ? { x: props.targetX - GAP, y: props.targetY } : { x: props.targetX, y: props.targetY - GAP });
  return (
    <>
      <BaseEdge path={path()[0]} labelX={path()[1]} labelY={path()[2]} label={typeof props.label === "string" ? props.label : undefined} markerEnd={props.markerEnd} />
      <EdgeLabelRenderer>
        <button
          type="button"
          class="add-edge"
          hidden={!add?.enabled() || isSlot(props.target)}
          style={{ transform: `translate(-50%, -50%) translate(${plus().x}px, ${plus().y}px)` }}
          aria-label="Add a step here"
          onClick={(event) => { const box = event.currentTarget.getBoundingClientRect(); add?.open(props.target, box.right + 8, box.top); }}
        >
          <Icon name="plus" size="sm" />
        </button>
      </EdgeLabelRenderer>
    </>
  );
}
