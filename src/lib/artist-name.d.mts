export const ARTIST_SLUG_PATTERN: RegExp;
export function normalizeName(s: string): string;
export function normalizedNameKeys(artist: { name: string; aliases?: string[] }): string[];
