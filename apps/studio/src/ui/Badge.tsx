import type { JSX } from "@solidjs/web";
import "./badge.css";

export type Status = "idle" | "running" | "ok" | "error" | "warn";

/** A status chip. The dot pulses while `running`; color alone never carries the meaning. */
export function Badge(props: { status: Status; children?: JSX.Element }) {
  return (
    <span class={["s-badge", `s-badge--${props.status}`]}>
      <span class="s-badge__dot" />
      {props.children}
    </span>
  );
}
