// Shared artist-name helpers, imported by both src/lib/artists.ts (Astro/TS,
// types come from artist-name.d.mts) and scripts/check-artist-pages.mjs (plain
// Node), so the two can never drift apart.

export const ARTIST_SLUG_PATTERN = /^[a-z0-9-]+$/;

/**
 * The artists of a street-art photo, as tagged: "Ador + Shok" -> ["Ador", "Shok"].
 * @param {string} tag
 * @returns {string[]}
 */
export function splitTag(tag) {
  return tag.split("+").map((name) => name.trim());
}

/**
 * Lowercase, diacritics stripped, whitespace collapsed and trimmed:
 * "  Gaëts " -> "gaets", "Rat  Hür" -> "rat hur".
 * @param {string} s
 * @returns {string}
 */
export function normalizeName(s) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Every normalized key an artist answers to: name plus aliases.
 * @param {{ name: string, aliases?: string[] }} artist
 * @returns {string[]}
 */
export function normalizedNameKeys(artist) {
  return [artist.name, ...(artist.aliases ?? [])].map(normalizeName);
}
