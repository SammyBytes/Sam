/**
 * A flow with every decision already taken: what runs, in which order, under
 * which helper names, and where each `return` goes. A backend only has to say
 * it in its own language.
 */
import type { StoreOperation } from "@sam-lang/spec";
import type { TypeAnnotation } from "../parser/ast";

export interface FlowIR {
  name: string;
  isPrivate: boolean;
  params: { name: string; type?: TypeAnnotation }[];
  body: Stmt[];
}

export type Expr =
  | { op: "literal"; value: string | number | boolean }
  | { op: "name"; name: string }
  /** `chunks[i]` comes before `values[i]`. */
  | { op: "template"; chunks: string[]; values: Expr[] }
  | { op: "member"; object: Expr; property: string }
  | { op: "binary"; operator: "==" | "!=" | "<" | ">" | "??"; left: Expr; right: Expr }
  | { op: "unary"; operator: "!"; argument: Expr }
  | { op: "list"; items: Expr[] }
  /** Without a `schema` the answer is the raw text (`use unsafe`). */
  | ({ op: "agent"; agent: string; input: Expr; schema?: string; reads?: string[] } & Traced)
  | ({ op: "check"; check: string } & Traced)
  | { op: "api"; api: string; args: Expr[]; cancel?: string }
  | { op: "mcp"; server: string; tool: string; args: { name: string; value: Expr }[]; approve?: true; schema?: string; cancel?: string }
  /** `record` is `append(value)`; `fields` are the named arguments. */
  | { op: "store"; store: string; operation: StoreOperation; record?: Expr; fields: { name: string; value: Expr }[]; limit?: number; cancel?: string }
  | { op: "approve"; message: string; value: Expr; cancel?: string }
  | { op: "publish"; vcs: string; title: Expr; body: Expr; cancel?: string }
  | { op: "readFile"; path: Expr }
  | { op: "callFlow"; flow: string; args: Expr[] }
  | { op: "call"; callee: Expr; args: Expr[] };

/** `cancel` names the signal of the enclosing worker; `node` identifies it for events. */
export interface Traced {
  cancel?: string;
  node?: string;
}

/**
 * How a `return` leaves where it is written:
 * - `flow`: it is the flow's own body.
 * - `worker`: inside a parallel item.
 * - `loop`: inside a loop that produces a value.
 */
export type Route = "flow" | "worker" | "loop";

export type Stmt =
  | { op: "let"; name: string; value: Expr }
  | { op: "eval"; value: Expr }
  | { op: "return"; value?: Expr; route: Route }
  /** Ends a bounded loop, saying why. `rounds` is its round counter. */
  | { op: "stop"; reason: Expr; value?: Expr; rounds: string }
  /** The value of one item: of a parallel loop, or appended to `list`. */
  | { op: "yieldItem"; value: Expr }
  | { op: "append"; list: string; value: Expr }
  | { op: "if"; condition: Expr; then: Stmt[]; else: Stmt[]; node?: string }
  | { op: "break" }
  | { op: "continue" }
  | { op: "nextItem" }
  | { op: "forEach"; item: string; iterable: Expr; body: Stmt[]; node?: string }
  | ParallelLoop
  | CollectLoop
  | BoundedLoop;

/** A loop that runs in its own scope and may carry a `return` out through it. */
export interface Nested {
  item: string;
  iterable: Expr;
  body: Stmt[];
  node?: string;
  /** Where a `return` from inside goes next. */
  exit: Route;
}

export interface ParallelLoop extends Nested {
  op: "parallel";
  /** Holds the outcome of all items. */
  result: string;
  limit: Expr;
  ordered: boolean;
  /** Signal of the enclosing worker, and the one each item receives. */
  cancel?: string;
  itemCancel: string;
  /** Variable for the yielded values, when the loop is used as one. */
  bind?: string;
}

/** A sequential loop used as a value: the list of what it yields. */
export interface CollectLoop extends Nested {
  op: "collect";
  outcome: string;
  list: string;
  bind: string;
}

/** `loop with { max_rounds }`, which cannot run forever. */
export interface BoundedLoop {
  op: "bounded";
  maxRounds: Expr;
  outcome: string;
  rounds: string;
  index: string;
  max: string;
  body: Stmt[];
  node?: string;
  exit: Route;
  bind?: string;
}
