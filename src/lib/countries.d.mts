export const PLACE_PLACEHOLDER: string;
export const COUNTRY_CODES: Readonly<Record<string, string>>;
export function countryCode(name: string): string | undefined;
export function splitPlace(place: string): { city: string; country: string } | null;
export function streetartPlaceError(place: string): string | null;
export function localizePlace(place: string, locale: string): string;
