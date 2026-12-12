export function parsePlace(place: string): { city: string; country: string };
export function tokenize(query: string): string[];
export function matches(haystack: string, tokens: string[]): boolean;
export function buildHaystack(
  entry: { tag: string; place: string; pubDate: Date },
  artistFiles: { name: string; aliases?: string[] }[],
): string;
