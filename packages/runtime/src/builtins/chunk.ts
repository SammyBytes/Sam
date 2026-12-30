/**
 * Splits the input text into chunks of a specified maximum number of characters.
 * @param text The input text to be chunked.
 * @param maxChars The maximum number of characters allowed in each chunk. Must be a positive integer.
 * @param whole Spans `[start, end)` that are never cut, even if a chunk must exceed `maxChars`.
 * @returns An array of strings, where each string is a chunk of the input text.
 */
export function chunk(text: string, maxChars: number, whole: readonly [number, number][] = []): string[] {
  if (!Number.isInteger(maxChars) || maxChars <= 0) {
    throw new Error("maxChars must be a positive integer");
  }
  if (text.length === 0) {
    return [];
  }

  if (text.length <= maxChars) {
    return [text];
  }

  return scanner(text, maxChars, whole);
}

/**
 * Scans the input text and splits it into chunks based on the specified maximum number of characters.
 * It prefers to break at newline characters, then at spaces, and finally at the maximum character limit.
 */
function scanner(text: string, maxChars: number, whole: readonly [number, number][]): string[] {
  const chunks: string[] = [];
  let startIndex = 0;

  while (startIndex < text.length) {
    if (startIndex + maxChars >= text.length) {
      chunks.push(text.slice(startIndex));
      break;
    }
    let [end, next] = breakAt(text, startIndex, maxChars);
    // a cut inside a span moves before it, or after it when the chunk starts there
    for (let span = inside(whole, end); span; span = inside(whole, end)) {
      end = next = span[0] > startIndex ? span[0] : span[1];
    }
    // the space that would be dropped may be where a span begins
    if (inside(whole, next)) next = end;
    chunks.push(text.slice(startIndex, end));
    startIndex = next;
  }

  return chunks;
}

const inside = (spans: readonly [number, number][], at: number) => spans.find(([start, end]) => start < at && at < end);

/** Where a chunk ends and the next one starts. */
function breakAt(text: string, start: number, maxChars: number): [number, number] {
  const end = start + maxChars;
  // search only positions inside the chunk, since its end is exclusive
  const newline = text.lastIndexOf("\n", end - 1);
  if (newline > start) return [newline + 1, newline + 1];
  // the space at the break is dropped
  const space = text.lastIndexOf(" ", end);
  if (space > start) return [space, space + 1];
  return [end, end];
}
