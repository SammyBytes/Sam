// What the guide teaches, in plain words for someone who has never seen Sam. Pure data: the tour (what to point at and say)
// and the short lessons and shortcuts of the Guide panel. The screen code only plays it.

/** Something the app does for the person before a step, so the step has something to show. */
export type Before = "flow" | "edit" | "agent";

export type TourStep = {
  id: string;
  /** Which part of the screen to point at (the value of its `data-tour` attribute); none means a message in the middle. */
  target?: string;
  title: string;
  body: string;
  side?: "top" | "bottom" | "left" | "right";
  before?: Before;
};

export const TOUR: TourStep[] = [
  { id: "welcome", title: "Welcome to Sam Studio", body: "A flow is a team of AI helpers that work one after another. In one minute you will see how to read one, run it and change it. If nothing is open, an example opens for you.", before: "flow" },
  { id: "canvas", target: "canvas", title: "Every card is a step", body: "Arrows show the order. A sparkle is an AI helper, a fork is a decision, and a frame around cards is something that repeats.", side: "top" },
  { id: "run", target: "run", title: "Watch it work", body: "Run starts the flow and each card lights up as it goes. Dry run does the same without calling any AI, so it is free.", side: "bottom" },
  { id: "edit", target: "edit", title: "Change the flow", body: "Press the pencil to edit. You can then drag cards around and change how each helper behaves.", side: "bottom", before: undefined },
  { id: "card", target: "agent-card", title: "Pick a helper", body: "Click a sparkle card to see and change how that helper works.", side: "right", before: "edit" },
  { id: "panel", target: "panel", title: "How the helper works", body: "Model chooses which AI answers (press Ctrl Space for ideas). Instructions say what to do. Limits keep time and cost in check. Leave a field empty to use the default.", side: "left", before: "agent" },
  { id: "save", target: "tabs", title: "Your changes are safe", body: "Changes are saved to the file as you make them. A dot on the tab means it is not saved yet. Ctrl S saves now and Ctrl Z undoes.", side: "bottom" },
  { id: "palette", title: "Find anything", body: "Press Ctrl K at any time to search every action. The Guide stays in the menu on the left whenever you want this again." },
];

export const LESSONS: { icon: "folder" | "play" | "pencil" | "check"; title: string; text: string }[] = [
  { icon: "folder", title: "Open a flow", text: "Pick an example on the start screen or open a .sb file. The flow appears as cards." },
  { icon: "play", title: "Run it", text: "Press Run to watch each step happen. Dry run shows the path without calling any AI." },
  { icon: "pencil", title: "Change it", text: "Press the pencil, click a helper card, and set its model, instructions and limits." },
  { icon: "check", title: "Keep it", text: "Changes are saved to your file by themselves. Ctrl Z undoes the last one." },
];

/** Shortcuts worth knowing, as the keys the commands use. */
export const SHORTCUTS: { keys: string; what: string }[] = [
  { keys: "mod+k", what: "Search every action" },
  { keys: "mod+s", what: "Save now" },
  { keys: "mod+z", what: "Undo the last change" },
  { keys: "mod+1", what: "Go to the first tab (2, 3 ... for the others)" },
  { keys: "ctrl+tab", what: "Next tab" },
];
