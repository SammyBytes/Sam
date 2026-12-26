// What the end hands over: one piece of data or several, kept in one string.
// A name never holds `|` (`cleanName` strips it), so it can join them.
export const resultsOf = (result: string): string[] => (result ? result.split("|") : []);

export const toggleResult = (result: string, ref: string): string => {
  const had = resultsOf(result);
  return (had.includes(ref) ? had.filter((r) => r !== ref) : [...had, ref]).join("|");
};

export const mapResults = (result: string, to: (ref: string) => string): string => resultsOf(result).map(to).join("|");
