import { cameraNow, look } from "../../state/camera";

export function wheel(e: WheelEvent): void {
  e.preventDefault();
  const c = cameraNow();
  if (e.ctrlKey || e.metaKey) {
    const z = Math.min(1.6, Math.max(0.35, c.z * Math.exp(-e.deltaY * 0.0022)));
    look({ z, x: e.clientX - ((e.clientX - c.x) / c.z) * z, y: e.clientY - ((e.clientY - c.y) / c.z) * z });
  } else look({ ...c, x: c.x - e.deltaX - (e.shiftKey ? e.deltaY : 0), y: c.y - (e.shiftKey ? 0 : e.deltaY) });
}
