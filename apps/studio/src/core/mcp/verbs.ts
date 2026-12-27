// Whether a tool only reads, told from its name. In doubt it changes things, and no agent gets it.
const READS = /^(read|list|get|search|find|fetch|query|ask|describe|view|show)$/;
const CHANGES = /^(create|add|update|delete|remove|write|edit|send|push|merge|move|post|put|set|run|execute|close|cancel|upload|fork|assign|submit|star|dismiss|manage|mark|rerun)$/;

export function onlyReads(tool: string): boolean {
  const words = tool.split(/_|(?<=[a-z])(?=[A-Z])/).map((w) => w.toLowerCase());
  if (words.some((w) => CHANGES.test(w))) return false;
  return READS.test(words[0]!) || READS.test(words.at(-1)!) || words.at(-1) === "tree";
}
