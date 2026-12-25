// Comparing the versions the site talks about.
export const numbers = (version: string): number[] => version.replace(/^v/, "").split("-")[0]!.split(".").map(Number);

export const compare = (a: string, b: string): number => {
  const [x, y] = [numbers(a), numbers(b)];
  return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
};
