import type { JSX } from "@solidjs/web";
import { Icon, type IconName } from "./Icon";
import "./button.css";

export type ButtonProps = {
  /** `signal` is reserved for starting a run: the accent gradient means "execution". */
  variant?: "primary" | "secondary" | "ghost" | "signal";
  size?: "sm" | "md" | "lg";
  icon?: IconName;
  /** Icon-only buttons need a `label` for assistive technology. */
  label?: string;
  disabled?: boolean;
  /** For a button that is one of a set of choices: whether it is the chosen one (announced to assistive technology). */
  pressed?: boolean;
  type?: "button" | "submit";
  onClick?: (event: MouseEvent) => void;
  children?: JSX.Element;
};

export function Button(props: ButtonProps) {
  return (
    <button
      class={[
        "s-btn",
        `s-btn--${props.variant ?? "secondary"}`,
        `s-btn--${props.size ?? "md"}`,
        { "s-btn--icon-only": !props.children },
      ]}
      type={props.type ?? "button"}
      disabled={props.disabled}
      aria-label={props.label}
      aria-pressed={props.pressed === undefined ? undefined : props.pressed ? "true" : "false"}
      onClick={props.onClick}
    >
      {props.icon && <Icon name={props.icon} size={props.size === "sm" ? "sm" : "md"} />}
      {props.children}
    </button>
  );
}
