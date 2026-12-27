/** True when the text contains every word of the query, in any order. */
export function matches(text: string, query: string): boolean {
  const t = text.toLowerCase();
  return query.toLowerCase().split(/\s+/).every((word) => t.includes(word));
}
