// Street-art places: "City, Country", with the country as stored in the entry
// (the name Nominatim returns, in the country's own language). Each stored
// country maps to an ISO 3166-1 alpha-2 code, so pages can show it in their
// own language with Intl.DisplayNames (search plan D10).
//
// Plain .mjs (types in countries.d.mts) so src/content.config.ts and the
// Node tests in scripts/ share one table.

/** The placeholder add-items.mjs writes when it finds no place (plan D18). */
export const PLACE_PLACEHOLDER = "City, Country";

/**
 * Stored country name -> ISO code. A new country at ingest fails the build
 * until it is added here (plan D10): one line.
 * @type {Readonly<Record<string, string>>}
 */
export const COUNTRY_CODES = Object.freeze({
  France: "FR",
  Italia: "IT",
  España: "ES",
});

/**
 * ISO code of a stored country name, or undefined when it is not in the table.
 * @param {string} name
 * @returns {string | undefined}
 */
export function countryCode(name) {
  return Object.hasOwn(COUNTRY_CODES, name) ? COUNTRY_CODES[name] : undefined;
}

/**
 * "Napoli, Italia" -> { city: "Napoli", country: "Italia" }. Null unless the
 * place is exactly two non-empty parts, without outer spaces, separated by ", ".
 * @param {string} place
 * @returns {{ city: string, country: string } | null}
 */
export function splitPlace(place) {
  const parts = place.split(", ");
  if (parts.length !== 2) return null;
  const [city, country] = parts;
  for (const part of parts) {
    if (part === "" || part !== part.trim()) return null;
  }
  return { city, country };
}

/**
 * Why a street-art place is invalid, or null when it is valid.
 * @param {string} place
 * @returns {string | null}
 */
export function streetartPlaceError(place) {
  if (place === PLACE_PLACEHOLDER) {
    return `place is the ingest placeholder "${PLACE_PLACEHOLDER}": set the real town and country`;
  }
  const parts = splitPlace(place);
  if (!parts) {
    return `place "${place}" must be "City, Country": two non-empty parts separated by ", "`;
  }
  if (!countryCode(parts.country)) {
    const known = Object.keys(COUNTRY_CODES).join(", ");
    return `unknown country "${parts.country}" in place "${place}": add it to src/lib/countries.mjs (known: ${known})`;
  }
  return null;
}

/**
 * The place as shown on a street-art page: the city as stored, the country in
 * the page language (plan D10, D16). "Napoli, Italia" -> "Napoli, Italy" (en),
 * "Napoli, Italie" (fr). A place that does not split, or whose country is not
 * in the table, is returned as stored (the build rejects those for street art).
 * @param {string} place
 * @param {string} locale
 * @returns {string}
 */
export function localizePlace(place, locale) {
  const parts = splitPlace(place);
  const code = parts && countryCode(parts.country);
  if (!parts || !code) return place;
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? parts.country;
  return `${parts.city}, ${country}`;
}
