import type { NodeProps } from "@dschz/solid-flow";
import "./frame.css";

export type FrameData = { width: number; height: number };

/** A dashed frame around a loop and its body, so what repeats is visible at a glance. */
export function LoopFrame(props: NodeProps<FrameData>) {
  return <div class="graph-frame" style={{ width: `${props.data.width}px`, height: `${props.data.height}px` }} />;
}
