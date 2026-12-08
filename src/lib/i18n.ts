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
