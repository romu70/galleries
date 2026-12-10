// Pure helpers for the artist page text (plan F9, F13, F16). No imports, so
// scripts/artist-text.test.mjs can load this file with Node's type stripping
// and test it on made-up values the site data does not cover.

export type FiguresKey = "artist.figures.none" | "artist.figures.one" | "artist.figures.other";

/** Dictionary key for the figures line: a sentence for 0, else the locale's plural rule (F9). */
export function figuresKey(locale: string, count: number): FiguresKey {
  if (count === 0) return "artist.figures.none";
  return new Intl.PluralRules(locale).select(count) === "one" ? "artist.figures.one" : "artist.figures.other";
}

/**
 * Bio shown on a page in `locale` (F13): the translation for that locale when
 * there is a non-empty one, else the original bio in its own language.
 */
export function pickBio(
  locale: string,
  bio: string,
  bioLang: string,
  bioTranslations: Partial<Record<string, string>>,
): { text: string; lang: string } {
  const translated = Object.hasOwn(bioTranslations, locale) ? bioTranslations[locale] : undefined;
  return translated ? { text: translated, lang: locale } : { text: bio, lang: bioLang };
}

/** Generic link labels are UI (F16); any other label is a name and stays as authored. */
const GENERIC_LINK_LABELS = new Map<string, "artist.link.website">([["Website", "artist.link.website"]]);

export function genericLinkKey(label: string): "artist.link.website" | undefined {
  return GENERIC_LINK_LABELS.get(label);
}
