# Implementation plan — French language (i18n)

Goal: serve the site in French in addition to English, without breaking any existing URL or feature. English stays the default and keeps its current unprefixed URLs; French is served under `/fr/`. Every implementation PR must pass `astro check && astro build` (`npm run build`) in CI on the PR itself, must include automated tests, and must leave the site fully usable in both languages.

Revision 1: incorporates review comments — locale-aware internal links, complete string inventory (incl. browser-script strings and Detail.astro's own date/alt strings), typed dictionaries with no silent fallback, a PR build workflow, corrected test base path, French pluralisation, hreflang, switcher shipped only in the last PR.

## 1. Current state (verified against the code)

- Astro 7 site, single language (English), no i18n configured in `astro.config.mjs`. `<html lang="en">` is hardcoded in `src/layouts/Page.astro`.
- User-facing strings are hardcoded in components and pages. **Complete inventory** (regenerate mechanically with grep before each PR — do not rely on reading):
  - Chrome: `src/components/Menu.astro` (menu entries), `src/components/Heading.astro` (RSS "copied" alert, set browser-side), `src/components/Gallery.astro` (`Clear filter` aria-label; browser-side `About <name>` and `Artist filter "…" cleared…` texts), `src/layouts/Page.astro` (`lang` attribute).
  - Detail view: `src/components/Detail.astro` ("Photo viewer", "Previous/Next photo", "Close", "Artist"/"Artists", "Unknown", "Date", "This wall over time", wall aria-labels, "About <name>", plus its own `toLocaleDateString('en-GB', …)` at line 21 and the alt texts `Photo taken in <place> on <date>` / `Work by <artists>, <place>`).
  - Pages: `src/pages/index.astro` (intro paragraph, home button labels), `src/pages/about.astro` (whole page incl. changelog), `src/pages/fonts.astro` / `src/pages/streetart.astro` (page titles), `src/pages/artists/[slug].astro` (back link, "Artist" eyebrow, "Based in", figures line — English pluralisation, see F9).
  - Dates: `src/components/Date.astro` renders ISO `YYYY-MM-DD` (universal, locale-independent); `src/lib/walls.ts` `formatShortDate` / `formatLongDate` and `Detail.astro:21` hardcode `en-GB`.
  - RSS: `src/pages/fonts/rss.xml.js`, `src/pages/streetart/rss.xml.js` (title + description in English).
- Internal links are built as `base + "/streetart"` etc. in `Menu.astro`, `index.astro` (HomeButton routes), `Detail.astro` (artist links), `artists/[slug].astro` (back link), and the `artist-links` JSON payload in `Gallery.astro`. None of them is locale-aware today.
- Content (photo `place`, `tag`, `alt`, artist `bio`) is authored data in its original language (many place names are already French proper nouns). It is **not** translated; only UI strings are.
- No test suite today. `playwright` is already a devDependency. Note: `scripts/measure-load.mjs` and `scripts/check-artist-pages.mjs` still serve `dist/` under `BASE_PATH = "/galleries/"`, which is outdated since the site is served from the root (PR #84) — new tests must serve `dist/` at `/`.
- Build = `npm run build` = `astro check && astro build`. CI: `deploy.yml` runs only on push to `main` and `workflow_dispatch` — nothing builds on PRs today (fixed by PR 0 below). No sitemap integration is installed.

## 2. Decisions

| # | Decision |
|---|---|
| F1 | Use Astro's built-in i18n (no new dependency): `i18n: { defaultLocale: "en", locales: ["en", "fr"], routing: { prefixDefaultLocale: false } }` in `astro.config.mjs`. English URLs stay exactly as today (`/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, RSS) — zero broken links; French lives under `/fr/...`. |
| F2 | UI strings live in dictionaries `src/i18n/ui.ts` (`en`, `fr`) with a `useTranslations(locale)` helper, following Astro's documented i18n pattern — but typed so that `fr` is declared as `Record<keyof typeof en, string>`. A missing French key is then a **type error** and fails `astro check`; there is no silent fallback to English. |
| F3 | `<html lang>` is set from the current locale in `src/layouts/Page.astro`, which also emits `hreflang` alternates (`en`, `fr`, `x-default`) in `<head>`. The ISO `YYYY-MM-DD` date from `src/components/Date.astro` is universal and stays byte-identical in both languages. Only the long/short dates (`src/lib/walls.ts` `formatLongDate` / `formatShortDate`, `Detail.astro:21`) become locale-aware (`fr-FR` for French, `en-GB` unchanged for English). |
| F4 | **Every internal link becomes locale-aware from PR 1** via a helper (e.g. `localizeHref(locale, path)`, built on `getRelativeLocaleUrl`): `Menu.astro`, `index.astro` HomeButton routes, `Detail.astro` artist links, `artists/[slug].astro` back link, and the `artist-links` JSON payload in `Gallery.astro` (its `base` becomes the locale-prefixed base). A link rendered on a `/fr/` page must point under `/fr/`. |
| F5 | Photo content (`place`, `tag`, `alt`, artist `bio`) is data, not UI: never machine-translated. Exception: the image `alt` is UI-adjacent accessibility text built from templates in `Detail.astro` ("Photo taken in …", "Work by …") — those templates are translated; the place/artist names inside them are not. |
| F6 | RSS feeds keep their current English URLs and content (they are content feeds); localized feeds are out of scope for phase 1. |
| F7 | **Strings set by browser-side scripts** (`Gallery.astro` `About <name>` / `Artist filter "…" cleared…`, `Heading.astro` RSS alert) cannot be reached by server-side `useTranslations()`. They receive their text through a `<script type="application/json" id="i18n-strings">` block rendered by the layout (same pattern as the existing `#artist-links` payload in `Gallery.astro`), parsed by the scripts at `DOMContentLoaded`. |
| F8 | The exact page-routing mechanism for `/fr/` (locale-segmented routes vs. per-locale page wrappers) is finalized in PR 1; the constraint is F1: default-locale URLs must not change. Verified by build + link crawl (section 4). |
| F9 | French pluralisation: in `artists/[slug].astro` the figures line uses French rules — singular for 0 and 1 (`0 photo`, `1 photo`), plural otherwise (`2 photos`). |
| F10 | The language switcher (EN / FR in the header, built with `getRelativeLocaleUrl`) is added only in the **last** PR, so `/fr/` never goes live half-English between merges. |
| F11 | Delivery in small PRs (repo convention), each one built and tested in CI on the PR and keeping the site usable on its own. |

## 3. Scope and PR breakdown

In scope: all UI strings listed in section 1, `<html lang>` + hreflang, date formatting, locale-aware internal links, French versions of every page, automated smoke tests, a PR build workflow.
Out of scope: translating photo content/place names/artist bios, localized RSS feeds, installing a sitemap integration.

- **PR 0 — CI hardening**: add a build-only GitHub Actions workflow triggered on `pull_request` (install + `npm run build`), so a break is caught on the PR, not after merge. Also serves as the template proving `astro check && astro build` runs per PR.
- **PR 1 — i18n foundation**: `astro.config.mjs` i18n config (F1), `src/i18n/ui.ts` typed dictionaries (F2), `useTranslations` helper, `<html lang>` + hreflang (F3), `/fr/` routes for all existing pages, the `#i18n-strings` JSON block for script-set strings (F7), **all internal links locale-aware** (F4), menu + heading strings. English output must be behaviorally identical to today.
- **PR 2 — page content**: French for `index.astro`, `about.astro` (incl. changelog), gallery page titles; Detail.astro alt templates and its `en-GB` long date (F5, F3).
- **PR 3 — detail view, artist pages, dates, switcher**: French for `Detail.astro` labels/aria-labels, `Gallery.astro` filter UI (script strings via F7), `artists/[slug].astro` strings incl. French pluralisation (F9), locale-aware long dates (F3), language switcher (F10). `Date.astro` `YYYY-MM-DD` untouched.
- **PR 4 — tests + docs**: Playwright smoke test (section 4), changelog entry on the about page (both languages), this plan marked done.

## 4. Testing and "site stays usable" requirements (every PR)

1. **Build in CI on the PR**: PR 0's `pull_request` workflow runs `npm run build` (`astro check && astro build`); the dictionary typing (F2) makes a missing French key fail here.
2. **Automated smoke test** (new, PR 4, Playwright already a devDependency — but serve `dist/` at the root `/`, **not** under `/galleries/`; the `BASE_PATH` in `measure-load.mjs` / `check-artist-pages.mjs` is outdated since PR #84):
   - assert 200 + expected French strings on `/fr/`, `/fr/streetart`, `/fr/fonts`, `/fr/about`, at least one `/fr/artists/<slug>`;
   - assert 200 + expected English strings on the unchanged URLs `/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, `/fonts/rss.xml`, `/streetart/rss.xml`;
   - crawl all internal links from each locale's home page and assert none 404 **and** that links found on `/fr/` pages stay under `/fr/` (F4);
   - assert the language switcher links point at the same page in the other locale (once shipped, F10);
   - assert `<html lang>` is `fr` on `/fr/` and `en` on `/`, and that hreflang alternates are present.
3. **Manual usability check** before merge: navigation, tag filter, detail view open/next/previous/close, keyboard navigation, and the `?artist=` filter — exercised once in English and once in French.
4. **CI**: the deploy workflow still builds on push to `main`; PRs are additionally gated by PR 0's `pull_request` build.

## 5. Review checklist for each i18n PR (guards against missed strings/links)

- [ ] String inventory regenerated mechanically (grep for hardcoded text, `toLocaleDateString`, `textContent =`, `alert(`, template literals in `.astro` frontmatter **and** `<script>` blocks) and every hit is either translated or listed as intentionally untranslated data.
- [ ] Every internal `href` goes through the locale-aware helper (F4) — grep for `base +` / `${base}/` outside the helper.
- [ ] Script-set strings come from the `#i18n-strings` JSON block (F7).
- [ ] `fr` dictionary satisfies `Record<keyof typeof en, string>` (F2); `npm run build` green in the PR's CI run.
- [ ] Smoke test green, including "links from `/fr/` stay under `/fr/`".
