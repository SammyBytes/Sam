// The whole drawing, small, with the part the window shows. Press or drag it to go there.
import { For } from "solid-js";
import { type Drawing } from "../../core/sbview/layout";

type Camera = { x: number; y: number; z: number };

export function Minimap(props: { drawing: Drawing; camera: Camera; board: { w: number; h: number }; go: (x: number, y: number) => void }) {
  const press = (e: PointerEvent) => {
    e.stopPropagation();
    const svg = e.currentTarget as SVGSVGElement;
    const to = (m: PointerEvent) => {
      const point = new DOMPoint(m.clientX, m.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
      props.go(point.x, point.y);
    };
    const up = () => { window.removeEventListener("pointermove", to); window.removeEventListener("pointerup", up); };
    to(e);
    window.addEventListener("pointermove", to);
    window.addEventListener("pointerup", up);
  };
  // the list at the top of the header and the arrow keys do the same without a pointer
  return (
    <svg class="sb-map" aria-hidden="true" viewBox={`${props.drawing.x} ${props.drawing.y} ${props.drawing.width} ${props.drawing.height}`} onPointerDown={press}>
      <For each={props.drawing.frames}>{(f) => <rect class="sb-map__frame" x={(f.ask ?? f).x} y={(f.ask ?? f).y} width={(f.ask ?? f).w} height={(f.ask ?? f).h} rx="24" />}</For>
      <For each={props.drawing.nodes}>{(n) => <rect class="sb-map__step" x={n.x + props.drawing.shape.inset} y={n.y} width={props.drawing.shape.w - props.drawing.shape.inset * 2} height={props.drawing.shape.box} rx="16" />}</For>
      <rect class="sb-map__view" x={-props.camera.x / props.camera.z} y={-props.camera.y / props.camera.z} width={props.board.w / props.camera.z} height={props.board.h / props.camera.z} rx="12" />
    </svg>
  );
}
