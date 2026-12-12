// Gallery search, v1 (docs/search-plan.md, PR 3): pure functions shared by the
// build (Gallery.astro writes each photo's haystack into data-search) and the
// Node tests in scripts/gallery-search.test.mjs. No DOM here.
//
// A photo matches when every word of the query is a substring of its
// normalised text (plan D5): artists and their aliases (D19), city, country
// (stored, English and French names), year photographed (D6, D13).

import { normalizeName, normalizedNameKeys } from "./artist-name.mjs";
import { countryCode, splitPlace } from "./countries.mjs";

/** Locales whose country names are searchable on every page (plan section 1). */
const COUNTRY_LOCALES = ["en", "fr"];

/** What an unknown artist answers to, in both locales (the chip's label). */
const UNKNOWN_WORDS = ["unknown", "inconnu"];

/**
 * "Napoli, Italia" -> { city: "Napoli", country: "Italia" }. A place that does
 * not split into "City, Country" is all city, no country.
 * @param {string} place
 * @returns {{ city: string, country: string }}
 */
export function parsePlace(place) {
  return splitPlace(place) ?? { city: place, country: "" };
}

/**
 * The query as normalised words, without duplicates: "  Rezé  2025 " ->
 * ["reze", "2025"]. An empty or blank query gives [].
 * @param {string} query
 * @returns {string[]}
 */
export function tokenize(query) {
  return [...new Set(normalizeName(query).split(" ").filter(Boolean))];
}

/**
 * True when every token is a substring of the haystack (AND, plan D5). No
 * tokens match everything.
 * @param {string} haystack a normalised haystack from buildHaystack
 * @param {string[]} tokens from tokenize
 * @returns {boolean}
 */
export function matches(haystack, tokens) {
  return tokens.every((token) => haystack.includes(token));
}

/**
 * Every country name a stored country answers to: as stored, plus its English
 * and French names. An unknown country is searchable as stored only.
 * @param {string} country
 * @returns {string[]}
 */
function countryNames(country) {
  if (!country) return [];
  const code = countryCode(country);
  if (!code) return [country];
  return [country, ...COUNTRY_LOCALES.map((locale) => new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? "")];
}

/**
 * The normalised searchable text of one street-art photo. Words are separated
 * by single spaces; since tokens never contain a space, a token cannot match
 * across two values.
 * @param {{ tag: string, place: string, pubDate: Date }} entry the entry's data
 * @param {{ name: string, aliases?: string[] }[]} artistFiles artist files
 *   whose names and aliases are searchable (Gallery.astro passes the visible ones)
 * @returns {string}
 */
export function buildHaystack(entry, artistFiles) {
  const parts = [];
  for (const artist of entry.tag.split("+").map((a) => a.trim()).filter(Boolean)) {
    const key = normalizeName(artist);
    if (key === "unknown") {
      parts.push(...UNKNOWN_WORDS);
      continue;
    }
    parts.push(artist);
    const file = artistFiles.find((f) => normalizedNameKeys(f).includes(key));
    if (file) parts.push(file.name, ...(file.aliases ?? []));
  }
  const { city, country } = parsePlace(entry.place);
  parts.push(city, ...countryNames(country), String(entry.pubDate.getUTCFullYear()));
  return [...new Set(parts.map(normalizeName).filter(Boolean))].join(" ");
}
