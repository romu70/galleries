export const ARTIST_SLUG_PATTERN: RegExp;
export function splitTag(tag: string): string[];
export function normalizeName(s: string): string;
export function normalizedNameKeys(artist: { name: string; aliases?: string[] }): string[];
