// Which lessons were finished. The editor writes it (features/guide/lessons.ts); the menu only reads it.
export const finished = (): number[] => { try { return JSON.parse(localStorage.getItem("sam-lessons") ?? "[]") as number[]; } catch { return []; } };
