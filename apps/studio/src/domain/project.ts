// What a new project may be called. It becomes a folder, so it must be a plain name.
// The native side checks the same rule: it is the one that counts.

const MAX = 64;

/** Why `name` cannot be a project name, in words for the person; `null` when it can. */
export function projectNameProblem(name: string): string | null {
  if (!name) return "Give the project a name.";
  if (name.length > MAX) return `Keep the name under ${MAX} characters.`;
  if (name.startsWith(".")) return "The name cannot start with a dot.";
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return "Use letters, numbers, dots, dashes and underscores only.";
  return null;
}
