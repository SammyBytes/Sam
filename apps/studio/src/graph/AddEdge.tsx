import { useContext } from "solid-js";
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from "@dschz/solid-flow";
import { isSlot } from "../domain/layout";
import { Icon } from "../ui";
import { AddContext } from "./add-context";
import "./add-edge.css";

/** The usual arrow between two cards, a smooth curve, plus a "+" on its middle while the flow is being edited. */
export function AddEdge(props: EdgeProps) {
  const add = useContext(AddContext);
  const path = () => getBezierPath({ sourceX: props.sourceX, sourceY: props.sourceY, targetX: props.targetX, targetY: props.targetY, sourcePosition: props.sourcePosition, targetPosition: props.targetPosition });
  // The middle of the curve, so the "+" is on the line whatever way it bends; on a labelled line, nearer the card it
  // leads to, so the label stays readable.
  const plus = () => (props.label ? { x: (path()[1] + props.targetX) / 2, y: (path()[2] + props.targetY) / 2 } : { x: path()[1], y: path()[2] });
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
