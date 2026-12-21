import "./icon.css";

const PATHS = {
  play: "M8 5.5v13l10.5-6.5z",
  stop: "M7 7h10v10H7z",
  undo: "M9 7L4.5 11.5 9 16M5 11.5h8.5a5 5 0 010 10H11",
  redo: "M15 7l4.5 4.5L15 16M19 11.5h-8.5a5 5 0 000 10H13",
  help: "M12 3.5a8.5 8.5 0 100 17 8.5 8.5 0 000-17zM9.7 9.5a2.4 2.4 0 114.1 1.7c-.8.8-1.8 1.2-1.8 2.3M12 16.8v.2",
  book: "M5 4.5h11a3 3 0 013 3v12H8a3 3 0 01-3-3zM5 16.5a3 3 0 013-3h11",
  pencil: "M5 19l1-4L16.5 4.5a2 2 0 013 3L9 18zM14.5 6.5l3 3",
  pause: "M7.5 6h3v12h-3zM13.5 6h3v12h-3z",
  alert: "M12 4l9 16H3zM12 10v4M12 17v.5",
  file: "M7 3.5h7l4 4v13H7zM14 3.5v4h4",
  check: "M5 12.5l4.5 4.5L19 7.5",
  trash: "M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5",
  x: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  chevron: "M9.5 6l6 6-6 6",
  search: "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM20 20l-4.8-4.8",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
  moon: "M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z",
  branch: "M6 3v12M18 3a3 3 0 100 6 3 3 0 000-6zM6 15a3 3 0 100 6 3 3 0 000-6zM18 9a9 9 0 01-9 9",
  repeat: "M17 2l4 4-4 4M3 11v-1a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 01-4 4H3",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  spark: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.7 1.8L21.5 18.5l-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z",
  rows: "M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 12h18",
  columns: "M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2zM12 3v18",
  sliders: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4",
  plus: "M12 5v14M5 12h14",
  home: "M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6",
  copy: "M9 9h10v11H9zM15 9V4H5v11h4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  panel: "M3 5a2 2 0 012-2h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2zM9 3v18",
  folder: "M3 7a2 2 0 012-2h4l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z",
} as const;

export type IconName = keyof typeof PATHS;

/** A stroke icon that inherits the text color. Decorative unless given a `label`. */
export function Icon(props: { name: IconName; size?: "sm" | "md" | "lg" | "xl"; label?: string }) {
  return (
    <svg
      class={["s-icon", `s-icon--${props.size ?? "md"}`]}
      viewBox="0 0 24 24"
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
    >
      <path d={PATHS[props.name]} />
    </svg>
  );
}
