// The question a running flow is waiting on. No question waits for ever: past its deadline it is a no.

import { createSignal } from "solid-js";

export type Reply = "yes" | "no" | "expired";
export type Question = { message: string; data: string; until: number; answer: (approved: boolean) => void };

/** The same limits as `[serve.approval]`: an hour unless the card says otherwise, a week at most. */
export const DEFAULT_MINUTES = 60;
export const MOST_MINUTES = 7 * 24 * 60;
export const waitMinutes = (wanted = DEFAULT_MINUTES): number => Math.min(MOST_MINUTES, Math.max(1, Math.round(wanted) || DEFAULT_MINUTES));

export const [asked, setAsked] = createSignal<Question | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;

/** Takes the question down without answering it: the run is over. */
export function forget(): void {
  clearTimeout(timer);
  setAsked(null);
}

export function ask(question: { message: string; data: string }, minutes: number | undefined, done: (reply: Reply) => void): void {
  forget();
  const wait = waitMinutes(minutes) * 60_000;
  const until = Date.now() + wait;
  const settle = (reply: Reply) => {
    forget();
    done(reply);
  };
  // a computer that slept may run the timer late: the clock has the last word
  const answer = (approved: boolean) => settle(Date.now() >= until ? "expired" : approved ? "yes" : "no");
  timer = setTimeout(() => settle("expired"), wait);
  setAsked({ ...question, until, answer });
}
