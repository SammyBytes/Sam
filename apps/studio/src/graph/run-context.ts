import { createContext, type Accessor } from "solid-js";
import type { RunState } from "../domain/run";

/** What the run did so far, for the cards to show. Absent when the graph is drawn on its own (gallery). */
export const RunContext = createContext<Accessor<RunState> | undefined>(undefined);
