/** Questions of running flows that wait for a person, each with a deadline. */

export interface PendingApproval {
  id: string;
  run: string;
  trigger: string;
  message: string;
  data: string;
  expiresAt: number;
}

export interface ApprovalQuestion {
  run: string;
  trigger: string;
  message: string;
  data: string;
}

export type Approvals = ReturnType<typeof createApprovals>;

/** Unanswered questions are denied after `timeoutMs`, so no run waits for ever. */
export function createApprovals(timeoutMs: number, notify: (pending: PendingApproval) => void = () => {}) {
  const waiting = new Map<string, { pending: PendingApproval; settle: (approved: boolean) => void }>();
  let closed = false;

  return {
    ask(question: ApprovalQuestion): Promise<boolean> {
      if (closed) return Promise.resolve(false);
      const pending = { id: crypto.randomUUID(), ...question, expiresAt: Date.now() + timeoutMs };
      return new Promise<boolean>((resolve) => {
        const settle = (approved: boolean) => {
          clearTimeout(timer);
          waiting.delete(pending.id);
          resolve(approved);
        };
        const timer = setTimeout(() => settle(false), timeoutMs);
        waiting.set(pending.id, { pending, settle });
        notify(pending);
      });
    },

    list: (): PendingApproval[] => [...waiting.values()].map(({ pending }) => pending),

    /** `false` when there is no such question, or it was already answered. */
    decide(id: string, approved: boolean): boolean {
      const found = waiting.get(id);
      found?.settle(approved);
      return found !== undefined;
    },

    /** Denies what a finished run left open. */
    forget(run: string): void {
      for (const { pending, settle } of [...waiting.values()]) if (pending.run === run) settle(false);
    },

    /** Denies everything, now and from now on. */
    close(): void {
      closed = true;
      for (const { settle } of [...waiting.values()]) settle(false);
    },
  };
}
