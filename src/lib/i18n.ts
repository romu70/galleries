import { defaultLocale, locales, ui, en } from "../i18n/ui";

export { defaultLocale, locales };
export type Locale = (typeof locales)[number];
export type UiKey = keyof typeof en;

export function isLocale(value: string | undefined): value is Locale {
  return (locales as readonly string[]).includes(value ?? "");
}

/** Current locale for an .astro file, falling back to the default. */
export function currentLocale(locale: string | undefined): Locale {
  return isLocale(locale) ? locale : defaultLocale;
}

/**
 * Returns t(key, vars): the string for `key` in `locale`, with `{placeholder}`
 * values replaced from `vars`. The fr dictionary is typed
 * Record<keyof typeof en, string>, so an unknown key fails type-check.
 */
export function useTranslations(locale: string | undefined) {
  const lang = currentLocale(locale);
  const dict: Record<UiKey, string> = ui[lang];
  return function t(key: UiKey, vars?: Record<string, string | number>): string {
    let out = dict[key];
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        out = out.replaceAll(`{${name}}`, String(value));
      }
    }
    return out;
  };
}

/**
 * Splits a translated string around its `{placeholder}` tokens, so a page can
 * render markup (e.g. a link) in their place without putting HTML in the
 * dictionary: "made with the {astro} framework" →
 * ["made with the ", { name: "astro" }, " framework"].
 */
export function splitPlaceholders(text: string): Array<string | { name: string }> {
  const parts: Array<string | { name: string }> = [];
  let last = 0;
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push({ name: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/**
 * Path of a page without its locale prefix, for building the same page in
 * another locale: "/fr/streetart/" → "/streetart/", "/fr" → "/", "/about/" → "/about/".
 * Assumes `base` is "/" (astro.config.mjs): with another base the path would
 * keep it and getRelativeLocaleUrl would add it a second time.
 */
export function pathWithoutLocale(pathname: string): string {
  for (const l of locales) {
    if (l === defaultLocale) continue;
    if (pathname === `/${l}` || pathname.startsWith(`/${l}/`)) return pathname.slice(l.length + 1) || "/";
  }
  return pathname || "/";
}
