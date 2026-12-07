# Implementation plan — French language (i18n)

Goal: serve the site in French in addition to English, without breaking any existing URL or feature. English stays the default and keeps its current unprefixed URLs; French is served under `/fr/`. Every implementation PR must pass `astro check && astro build` (`npm run build`), must include automated tests, and must leave the site fully usable in both languages.

## 1. Current state

- Astro 7 site, single language (English), no i18n configured in `astro.config.mjs`. `<html lang="en">` is hardcoded in `src/layouts/Page.astro`.
- User-facing strings are hardcoded in components and pages:
  - Chrome: `src/components/Menu.astro` (menu entries), `src/components/Heading.astro` (RSS "copied" alert), `src/components/Gallery.astro` (`Clear filter` aria-label, filter labels), `src/layouts/Page.astro` (`lang` attribute).
  - Detail view: `src/components/Detail.astro` ("Photo viewer", "Previous/Next photo", "Close", "Artist"/"Artists", "Unknown", "Date", "This wall over time", wall aria-labels, "About <name>").
  - Pages: `src/pages/index.astro` (intro paragraph, home button labels), `src/pages/about.astro` (whole page incl. changelog), `src/pages/fonts.astro` / `src/pages/streetart.astro` (page titles), `src/pages/artists/[slug].astro` (back link, "Artist" eyebrow, "Based in", figures line).
  - Dates: `src/components/Date.astro` renders ISO `YYYY-MM-DD` (universal, locale-independent); `src/lib/walls.ts` `formatShortDate` / `formatLongDate` hardcode `en-GB`.
  - RSS: `src/pages/fonts/rss.xml.js`, `src/pages/streetart/rss.xml.js` (title + description in English).
- Content (photo `place`, `tag`, artist `bio`, image `alt`) is authored data in its original language (many place names are already French proper nouns). It is **not** translated; only UI strings are.
- No test suite today. `playwright` is already a devDependency and is used by `scripts/measure-load.mjs` (chromium against a locally served build). Build = `npm run build` = `astro check && astro build`; deploy runs on push to `main` (`.github/workflows/deploy.yml`).

## 2. Decisions

| # | Decision |
|---|---|
| F1 | Use Astro's built-in i18n (no new dependency): `i18n: { defaultLocale: "en", locales: ["en", "fr"], routing: { prefixDefaultLocale: false } }` in `astro.config.mjs`. English URLs stay exactly as today (`/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, RSS) — zero broken links; French lives under `/fr/...`. |
| F2 | UI strings live in dictionaries `src/i18n/ui.ts` (`en`, `fr`) with a `useTranslations(locale)` helper, following Astro's documented i18n pattern. `astro check` type-checks every key, so a missing French key fails the build. |
| F3 | `<html lang>` is set from the current locale in `src/layouts/Page.astro`. The ISO `YYYY-MM-DD` date from `src/components/Date.astro` is universal and stays byte-identical in both languages. Only the long/short dates in `src/lib/walls.ts` (`formatLongDate` / `formatShortDate`, used on artist pages and wall controls) become locale-aware (`fr-FR` for French, `en-GB` unchanged for English). |
| F4 | A language switcher (EN / FR) is added to the header/menu, built with `getRelativeLocaleUrl` so it always points at the same page in the other language. |
| F5 | Photo content (`place`, `tag`, `alt`, artist `bio`) is data, not UI: never machine-translated. |
| F6 | RSS feeds keep their current English URLs and content (they are content feeds); localized feeds are out of scope for phase 1. |
| F7 | The exact page-routing mechanism for `/fr/` (locale-segmented routes vs. per-locale page wrappers) is finalized in PR 1; the constraint is F1: default-locale URLs must not change. Verified by build + link crawl (section 4). |
| F8 | Delivery in small PRs (repo convention), each one built, tested and keeping the site usable on its own. |

## 3. Scope and PR breakdown

In scope: all UI strings listed in section 1, `<html lang>`, date formatting, language switcher, French versions of every page, automated smoke tests.
Out of scope: translating photo content/place names/artist bios, localized RSS feeds, a `/fr` sitemap entry beyond what Astro generates.

- **PR 1 — i18n foundation**: `astro.config.mjs` i18n config (F1), `src/i18n/ui.ts` dictionaries with all keys, `useTranslations` helper, `<html lang>` (F3), `/fr/` routes for all existing pages, language switcher in `Menu.astro` (F4), menu + heading strings. English output must be byte-identical in behavior to today.
- **PR 2 — page content**: French for `index.astro`, `about.astro` (incl. changelog), gallery page titles, RSS titles/descriptions stay English per F6.
- **PR 3 — detail view, artist pages, dates**: French for `Detail.astro` labels/aria-labels, `Gallery.astro` filter UI, `artists/[slug].astro` strings, locale-aware long dates (F3); `Date.astro` `YYYY-MM-DD` untouched.
- **PR 4 — tests + docs**: Playwright smoke test (section 4), changelog entry on the about page (both languages), this plan marked done.

## 4. Testing and "site stays usable" requirements (every PR)

1. **Build**: `npm run build` (`astro check && astro build`) must pass — this also type-checks that every `fr` dictionary key exists.
2. **Automated smoke test** (new, PR 4, Playwright already a devDependency, same pattern as `scripts/measure-load.mjs`):
   - serve the built `dist/` locally (loopback only, e.g. `astro preview` or a static server);
   - assert 200 + expected French strings on `/fr/`, `/fr/streetart`, `/fr/fonts`, `/fr/about`, at least one `/fr/artists/<slug>`;
   - assert 200 + expected English strings on the unchanged URLs `/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, `/fonts/rss.xml`, `/streetart/rss.xml`;
   - crawl all internal links from the home page in both locales and assert none 404 (site stays usable, no broken links after adding `/fr/`);
   - assert the language switcher links point at the same page in the other locale.
3. **Manual usability check** before merge: navigation, tag filter, detail view open/next/previous/close, keyboard navigation, and the `?artist=` filter — exercised once in English and once in French.
4. **CI**: the deploy workflow builds on push to `main`; every PR must keep that build green.
