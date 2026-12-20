import { Badge } from "../../ui";
import "./flow.css";

/** A flow that cannot be drawn, with sam's own explanation. */
export function Problem(props: { message: string }) {
  return (
    <div class="flow-empty">
      <Badge status="error">Cannot draw this flow</Badge>
      <p class="flow-empty__hint flow-problem">{props.message}</p>
    </div>
  );
}
