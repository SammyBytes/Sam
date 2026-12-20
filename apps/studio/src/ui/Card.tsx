import type { JSX } from "@solidjs/web";
import "./card.css";

export type CardProps = {
  title: string;
  /** One quiet line under the title. */
  detail?: string;
  /** The picture on top: an `Icon` or a brand mark. */
  mark: JSX.Element;
  selected?: boolean;
};

/** A square, rounded card: picture on top, name below. The building block of graph nodes. */
export function Card(props: CardProps) {
  return (
    <div class={["s-card", { "s-card--selected": props.selected }]} title={props.detail ? `${props.title}: ${props.detail}` : props.title}>
      <div class="s-card__mark">{props.mark}</div>
      <div class="s-card__title">{props.title}</div>
      {props.detail && <div class="s-card__detail">{props.detail}</div>}
    </div>
  );
}
