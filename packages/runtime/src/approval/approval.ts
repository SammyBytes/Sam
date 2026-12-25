import { err, ok, type Result } from "../result";

/** What a person is asked to approve: the program's question and the exact data. */
export interface ApprovalRequest {
  message: string;
  data: string;
}

export type Approver = (request: ApprovalRequest, signal?: AbortSignal) => Promise<boolean>;

export interface ApprovalError {
  code: "APPROVAL_DENIED";
  message: string;
}

export type Approve = <T>(message: string, data: T, options?: { signal?: AbortSignal }) => Promise<Result<T, ApprovalError>>;

/**
 * The `approve` of one run. Without an approver, or if it fails, the answer is no.
 * Questions are asked one at a time, so parallel work cannot mix them up.
 */
export function createApprove(approver?: Approver): Approve {
  let queue: Promise<unknown> = Promise.resolve();

  return <T>(message: string, data: T, options?: { signal?: AbortSignal }) => {
    const answer = queue.then(() => ask(approver, { message: printable(message), data: printable(show(data)) }, options?.signal));
    queue = answer;
    return answer.then((approved) =>
      approved ? ok(data) : err<ApprovalError>({ code: "APPROVAL_DENIED", message: `Not approved: ${message}` }),
    );
  };
}

async function ask(approver: Approver | undefined, request: ApprovalRequest, signal?: AbortSignal): Promise<boolean> {
  if (!approver || signal?.aborted) return false;
  try {
    return (await approver(request, signal)) === true;
  } catch {
    return false;
  }
}

function show(data: unknown): string {
  return typeof data === "string" ? data : (JSON.stringify(data, null, 2) ?? "");
}

/**
 * Makes what a person reads match what will be used: control, bidirectional and
 * invisible characters are written out instead of acting on the screen.
 */
export function printable(text: string): string {
  return text.replace(/(?![\n\t])[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu, (found) => `\\u{${found.codePointAt(0)!.toString(16)}}`);
}
