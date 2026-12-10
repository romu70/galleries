# Implementation plan — French language (i18n)

## 1. Goal

Serve the site in French in addition to English, without breaking any existing URL or feature. English stays the default with its current unprefixed URLs; French is served under `/fr/`.

Acceptance criteria (observable, checkable by a reviewer):

- `npm run build` (`astro check && astro build`) passes locally and in CI on every implementation PR (CI gate: `.github/workflows/pr-checks.yml`, merged in #89).
- Every pre-existing URL (`/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, both RSS feeds) returns the same visible content as before in English (the `<head>` may additionally gain hreflang link tags).
- The same pages exist under `/fr/` with French UI strings, `<html lang="fr">`, and hreflang alternates.
- Every page, in both locales, shows the language switcher (F12), visible on phones without opening the hamburger menu.
- No internal link rendered on a `/fr/` page points outside `/fr/`, except the language switcher's link to the English version of the same page (F12).
- An automated smoke test asserts all of the above; the site remains manually usable in both languages.

## 2. Baseline

Verified against `main @ dbecae807228a4bdc738821fffea1ce12400cab8` on 2026-12-10: PR 1 (#90), PR 1b (#94), PR 2 (#96) and PR 3a (#98) of this plan merged, plus the plan revisions #92, #93, #95 and #97. Re-baselined from `ce1b961` (2026-12-10, after PR 2) per AGENTS.md rule 5: every Evidence log command was re-run at `dbecae8`, the 2 counts PR 3a changed were updated (`t("` 24 → 45, dates 4 → 3), the `file:line` references that PR 3a moved were updated, and the findings of the separate plan review of #98 (rule 7, listed in the #98 description) were applied. All `file:line` evidence below refers to `dbecae8`. Re-run the Evidence log before each following PR and re-baseline after each implementation PR merges.

## 3. Current state

Each line carries its evidence; commands and hit counts are in section 10.

**Done in PR 1 (#90):**

- Astro i18n configured: `astro.config.mjs:6` (`rg -n "i18n" astro.config.mjs` → 1), English unprefixed, French under `/fr/` (F1).
- Five `/fr/` routes exist (`git ls-files src/pages/fr` → 5). Since PR 1b every English and French route is a thin file rendering a shared page component (`rg -n 'components/[A-Za-z]+Page\.astro' src/pages` → 10: 5 English + 5 French routes): `src/components/HomePage.astro`, `AboutPage.astro`, `FontsPage.astro`, `StreetartPage.astro`, `ArtistPage.astro` (F8, F14).
- Dictionaries: `src/i18n/ui.ts` holds 62 keys per locale since PR 3a (44 after PR 1, 54 after PR 2; an earlier revision of this plan said 38, a miscount: its pattern skipped keys with digits such as `about.p1`) (section 3.1); `fr` is checked with `satisfies Record<keyof typeof en, string>` (`src/i18n/ui.ts:144`; the previous revision cited the wrong line, `rg -n 'satisfies Record' src/i18n/ui.ts` → 1), so a missing French key fails `astro check` (F2). Helpers `useTranslations` / `currentLocale` in `src/lib/i18n.ts`.
- Layout: `<html lang={locale}>` at `src/layouts/Page.astro:24` (`rg -n 'lang="en"' src` → 0), `noindex` on `/fr/` at `src/layouts/Page.astro:27` (F3/F10), `#i18n-strings` JSON block at `src/layouts/Page.astro:36` (F7).
- Strings served from the dictionary (`rg -n 't\("' src/components src/layouts` → 45 lines): from PR 1, menu labels `src/components/Menu.astro:14-16`, clear-filter aria-label `src/components/Gallery.astro:25`, and the 3 script strings passed to `#i18n-strings` at `src/layouts/Page.astro:18-20`, read by `src/components/Gallery.astro:174,230` and `src/components/Heading.astro:65`; from PR 2 and PR 3a, see below. The pattern misses calls with a computed key (`t(figuresKey(…))`, `t(key)` in `src/components/ArtistPage.astro:18-19,25`). One of the 45 lines matches only through `.split("` (`src/components/AboutPage.astro:39`), but that line is itself a dictionary call, `t(`about.changelog.${month}`)`.
- Internal links (rule 4, two patterns). By syntax, `rg -n 'getRelativeLocaleUrl\(' src` → 9: `Menu.astro:11,14,15,16`, `src/components/HomePage.astro:18,19` (routes passed to `HomeButton.astro:7`), `Detail.astro:89`, `Gallery.astro:36` (`#artist-links` payload base), `ArtistPage.astro:27` (back link, rendered at `:32`). By intent, `rg -n 'href=' src/components src/pages src/layouts` → 21 = 7 localized page links (`Menu.astro:11,14,15,16`, `HomeButton.astro:7`, `Detail.astro:89`, `ArtistPage.astro:32`) + 2 intentional root-based exceptions (RSS button `Heading.astro:12` per F6, favicon `Page.astro:28`) + 1 local asset link, the full-size photo built by Astro under `/_astro/` (`Detail.astro:51`; the previous revision counted it as external) + 7 external link lines (`Detail.astro:154`, `Page.astro:32,33`, `Menu.astro:17`, `src/components/AboutPage.astro:25` — one line rendering both the Astro and Guillaume links, whose URLs are at `src/components/AboutPage.astro:11-12` since PR 2 —, `Location.astro:9`, `ArtistPage.astro:46`) + 4 SVG `xlink:href` (`Detail.astro:59,64,69`, `Gallery.astro:27`). Hits in the syntax list only: `src/components/HomePage.astro:18,19`, `Gallery.astro:36`, `ArtistPage.astro:27` — URLs built there and rendered elsewhere. The remaining `BASE_URL` uses (`rg -n "BASE_URL" src` → 4, 2 of them comments) are exactly the two exceptions: `Heading.astro:5` and `Page.astro:10`.
- Smoke test: `scripts/smoke-i18n.mjs`, run by the `smoke` job at `.github/workflows/pr-checks.yml:51` (`rg -n '^  smoke:' .github/workflows/pr-checks.yml` → 1). It uses Playwright's request API only: no browser is installed in CI (`rg -n 'playwright install' .github/workflows` → 0).

**Done in PR 1b (#94, F14)** — the two gaps found in the PR 1 review are closed:

- The smoke test checks the locale invariant on every page of both locales, not only the homes: it loops over all pages (`scripts/smoke-i18n.mjs:190`, `rg -n 'const pages = ' scripts/smoke-i18n.mjs` → 1) and reads `href`, `data-route` and the `#artist-links` payload base. The invariant runs in both directions (`scripts/smoke-i18n.mjs:196-199`): a `/fr/` page must not link outside `/fr/`, an English page must not link into `/fr/`. English pages are checked with page-specific markers (`scripts/smoke-i18n.mjs:68-74`). On the PR 1b branch, a deliberately broken back link on `/fr/artists/ador/` passed the PR 1 smoke script and failed the new one (#94 description).
- English pages no longer load other pages' CSS: a build of the PR 1b head `44afaad` (the code of `bb9b6af`) has no `Gallery.*.css` reference in `dist/index.html`, `dist/about/index.html` or `dist/artists/ador/index.html`; screenshots of the 10 pages were pixel-identical to the build of `1341c2c` (#94 description).

**Done in PR 2 (#96)** — French page content:

- Page bodies read their text from the dictionary: `src/components/HomePage.astro:13,15,18-19` (title, intro, gallery buttons), `src/components/FontsPage.astro:28`, `src/components/StreetartPage.astro:29` (titles), `src/components/AboutPage.astro:16-39` (title, 6 paragraphs, changelog). The changelog has one key per month (`about.changelog.YYYY-MM`, one entry per line; month list at `src/components/AboutPage.astro:8`); month headings stay ISO (F3). The two links inside `about.p4` are rendered in place of `{astro}`/`{guillaume}` placeholders by `splitPlaceholders` (`src/lib/i18n.ts`), so the dictionary holds no HTML.
- Detail alt templates translated, including the `detail.alt.and` joiner (`src/components/Detail.astro:44-46`, F5); the date inside follows the page locale since PR 3a (F3).
- French wording reviewed by Romu in chat on 2026-12-10 (OQ1 for PR 2): "Galerie Typo", "Mises à jour", "l'ouvrir en grand" kept; the English changelog typo "only my photo" fixed to "only my phone" (#96 description).
- The smoke test checks each `/fr/` page for its French markers and for the absence of the matching English ones (`scripts/smoke-i18n.mjs:81`). Before merge, screenshots of the 5 English pages were pixel-identical to `main` (#96 description).

**Done in PR 3a (#98, F15)** — detail view, artist page, dates, bios:

- Detail view strings from the dictionary: aria-labels `src/components/Detail.astro:49,57,62,67,89,103,129,140` (`rg -n "aria-label" src/components` → 10: 9 in `Detail.astro`, the 9th, `:115`, a date; 1 in `Gallery.astro:25`), labels `:79,81,99,105`, wall counter, "(this photo)", Earlier/Later buttons and map link `:106,113,136,146,156`. The previous inventory missed these 5 strings; an intent search for literal text nodes and literal `title`/`alt`/`placeholder`/`aria-label` values now finds none in `src/components` and `src/layouts` (Evidence log).
- Artist page strings from the dictionary: `src/components/ArtistPage.astro:34,37,39`; the figures line uses `figuresKey` (`src/lib/artist-text.ts`): a sentence for 0, else the locale's plural rule (F9 as revised); the `Website` link label is translated through `genericLinkKey` (F16).
- Dates: `rg -n 'toLocaleDateString|toISOString' src` → 3: `src/lib/walls.ts:44,49` take the page locale (`fr-FR` / `en-GB`), `src/components/Detail.astro:22` is the ISO date; `src/components/Date.astro` still renders ISO `YYYY-MM-DD` (F3).
- Bios (F13): the artist schema has `bioLang` and `bioTranslations` (`src/content.config.ts:57-58`); the schema rejects an empty translation, a translation keyed by `bioLang`, and translations without an original bio (`src/content.config.ts:64-69`). `pickBio` (`src/lib/artist-text.ts`) chooses the text and its language; `src/components/ArtistPage.astro:41` sets `lang` when it differs from the page. `ador.json` has its French bio. Two artist files (`git ls-files src/content/artists` → 2); `gaets.json` is hidden (`rg -n '"visible": false' src/content/artists` → 1).
- The `unknown` tag chip reads "inconnu" on French pages (F17, `src/components/Tag.astro:9`).
- Romu's wording, chat claude 2026-12-10 (OQ1 for PR 3a, recorded in the #98 description): "Basé.e à {basedIn}", "En savoir plus sur {name}" (avoids "À propos de Ador"), the French bio sentence "on lui a déconseillé de poursuivre"; kept as drafted: "Street art" back link, "Visionneuse de photos", short dates such as "19 juil. 2025".
- Tests: `scripts/artist-text.test.mjs` (run by `npm run test:scripts`, `package.json:15`) covers the singular, the bio fallback, empty translations and inherited object keys on made-up values; the smoke test checks French markers on `/fr/artists/ador` and the `/fr/` detail views, long dates in the page language on the gallery and artist pages (`scripts/smoke-i18n.mjs:117`), F9 and the F13 bio invariant per visible artist. Mutations in #98: an English date on the French artist page, an `en` translation of an `en` bio, and an empty `fr` translation each fail.

**Still to do:**

- Browser-side text: `rg -n 'textContent = |alert\(' src/components` → 6 = the 3 localized strings above (`Gallery.astro:174,230`, `Heading.astro:65`), the filter label `Gallery.astro:155` (the clicked chip's visible text or an artist name, data), the status reset `Gallery.astro:244` (empty string), and `Menu.astro:30` (commented out, dead code).
- Content (`place`, `tag`, image `alt`) is authored data — not translated (F5); only the display of the `unknown` sentinel is translated (F17).
- Header layout on phones (relevant to F12): below 768px `#header` is `position: absolute`, a column, `width: 50%` (`src/components/Header.astro:12-19`), and `position: fixed` while a photo is open (`src/components/Header.astro:31`); from 768px it is a full-width row (`src/components/Header.astro:40-44`). A top-right switcher needs a change to this layout.
- Mobile menu: below 768px `#menu` is hidden (`visibility: collapse`, `src/components/Menu.astro:44`) until the hamburger is opened (relevant to F12).
- No sitemap integration: `rg -ln "sitemap" astro.config.mjs package.json` → 0 hits.
- CI: `.github/workflows/pr-checks.yml` gates every `pull_request` to main with `build`, `smoke`, and `plans` (`check-plan.mjs --changed`); `deploy.yml` builds on `push: main` (`deploy.yml:6`) and `workflow_dispatch` (`:9`).
- Outdated test base path: `scripts/measure-load.mjs:19` and `scripts/check-artist-pages.mjs:21` still use `BASE_PATH = "/galleries/"` (`rg -n 'BASE_PATH = ' scripts` → 3, the third is a comment in `scripts/smoke-i18n.mjs:5` warning against it). The site is served from the root since PR #84.

### 3.1 UI string inventory — keys of `src/i18n/ui.ts`

All 62 keys exist in both locales (44 since PR 1, 10 added by PR 2, 8 net added by PR 3a: 9 new keys, `artist.figures.line` removed). "Wired" means the page reads the string from the dictionary. Photo content (`place`, `tag`, alt values) is excluded per F5; artist bios are content data, handled by F13, not dictionary keys. French values were reviewed by Romu for PR 2 and PR 3a (OQ1).

| Key | English value | Source | Wired |
|---|---|---|---|
| `nav.streetart` / `nav.fonts` / `nav.about` | Street Art Gallery / Fonts Gallery / About | `src/components/Menu.astro:14-16` | yes (PR 1) |
| `home.intro` | "I'm passionate about fonts and street art…" (full paragraph) | `src/components/HomePage.astro:15` | yes (PR 2) |
| `home.streetart` / `home.fonts` | Street Art Gallery / Fonts Gallery (button labels + image alt) | `src/components/HomePage.astro:18-19` | yes (PR 2) |
| `page.title` / `page.title.fonts` / `page.title.streetart` / `page.title.about` | Galleries / Fonts Gallery / Street Art Gallery / About | `src/components/HomePage.astro:13`, `src/components/FontsPage.astro:28`, `src/components/StreetartPage.astro:29`, `src/components/AboutPage.astro:16` | yes (PR 2) |
| `about.p1`…`about.p6` / `about.changelog.title` / `about.changelog.YYYY-MM` (8 months) | 6 paragraphs, changelog heading, changelog entries (one per line) | `src/components/AboutPage.astro:18-39` | yes (PR 2) |
| `gallery.filter.clear` | Clear filter (aria-label) | `src/components/Gallery.astro:25` | yes (PR 1) |
| `gallery.script.aboutArtist` | `About {name}` (template) | `src/components/Gallery.astro:174` | yes (PR 1, F7) |
| `gallery.script.filterCleared` | `Artist filter “{filter}” cleared to show this photo.` (template) | `src/components/Gallery.astro:230` | yes (PR 1, F7) |
| `heading.rss.copied` | `RSS link copied!\n\n{url}` (alert) | `src/components/Heading.astro:65` | yes (PR 1, F7) |
| `detail.dialog` / `detail.previous` / `detail.next` / `detail.close` | Photo viewer / Previous photo / Next photo / Close (aria-labels) | `src/components/Detail.astro:49,57,62,67` | yes (PR 3a) |
| `detail.artists.one` / `detail.artists.many` / `detail.unknown` | Artist / Artists / Unknown | `src/components/Detail.astro:79,81` | yes (PR 3a) |
| `detail.aboutArtist` | `About {name}` (aria-label) | `src/components/Detail.astro:89` | yes (PR 3a) |
| `detail.date` | Date | `src/components/Detail.astro:99` | yes (PR 3a) |
| `detail.wall.label` | This wall over time | `src/components/Detail.astro:105` | yes (PR 3a) |
| `detail.wall.group` / `detail.wall.earlier` / `detail.wall.later` | `Same wall, photo {position} of {total}` / `Earlier on this wall, {date}` / `Later on this wall, {date}` (templates) | `src/components/Detail.astro:103,129,140` | yes (PR 3a) |
| `detail.wall.count` / `detail.wall.thisPhoto` / `detail.wall.earlierButton` / `detail.wall.laterButton` / `detail.map` | `{position} of {total}` / (this photo) / Earlier / Later / See on the map — missed by the inventory before PR 3a | `src/components/Detail.astro:106,113,136,146,156` | yes (PR 3a) |
| `detail.alt.unknown` / `detail.alt.known` / `detail.alt.and` | `Photo taken in {place} on {date}` / `Work by {artists}, {place}` (templates, F5) / and | `src/components/Detail.astro:44-46` | yes (PR 2) |
| `tag.unknown` | unknown (chip text of the `unknown` sentinel, F17) | `src/components/Tag.astro:9` | yes (PR 3a) |
| `artist.back` / `artist.eyebrow` / `artist.basedIn` | Street art / Artist / `Based in {basedIn}` | `src/components/ArtistPage.astro:34,37,39` | yes (PR 3a) |
| `artist.figures.none` / `artist.figures.one` / `artist.figures.other` | No photos published yet. / `{count} photo · Last photo {date}` / `{count} photos · Last photo {date}` (F9) | `src/components/ArtistPage.astro:16-19` | yes (PR 3a) |
| `artist.link.website` | Website (F16) | `src/components/ArtistPage.astro:25` | yes (PR 3a) |
| `rss.fonts.title` / `rss.fonts.description` / `rss.streetart.title` / `rss.streetart.description` | feed title + description strings | `src/pages/fonts/rss.xml.js:8-9`, `src/pages/streetart/rss.xml.js:8-9` | no — kept English per F6 |

`Date.astro`'s ISO `YYYY-MM-DD` is not a dictionary key — it stays as-is per F3.

## 4. Open questions

- **OQ1 — French wording of UI strings.** Visible on the site, so it belongs to Romu. Process: Claude drafts the French strings, Romu reviews the wording in the PR. Resolved for PR 2 (Romu — chat claude 2026-12-10, answers recorded in #96) and for PR 3a, including Ador's French bio (Romu — chat claude 2026-12-10, answers recorded in the #98 description; see section 3). Resolved for the PR 3b switcher too: its `aria-label` (`switcher.label`) is "Language" / "Langue" (Romu — chat claude 2026-12-10); the visible `EN · FR` codes are decided by F12. New UI strings in later PRs follow the same process.
- **OQ2 — RESOLVED** (Romu — chat claude 2026-12-07): RSS feeds stay English-only for the first iteration (F6); localized feeds may be revisited in a later iteration.
- **OQ4 — RESOLVED** (Romu — chat claude 2026-12-08): language switcher design (placement, label, target, no auto-detection) — see F12.
- **OQ5 — RESOLVED** (Romu — chat claude 2026-12-08): the PR 1 review gaps (section 3, "Known gaps left by PR 1") are fixed in a separate PR 1b, merged before PR 2 — see F14.
- **OQ3 — RESOLVED** (Romu — chat claude 2026-12-07): the `/fr/` routing mechanism is the localized folder `src/pages/fr/…` (F8), so PR 1 does not depend on an open question anymore.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected |
|---|---|---|---|---|
| F1 | Astro built-in i18n, `defaultLocale: "en"`, `locales: ["en","fr"]`, `routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false }`: English URLs unchanged at the root, French under `/fr/`. `redirectToDefaultLocale` stays false so `/` never redirects. Config shape verified against Astro i18n docs (docs.astro.build/en/guides/internationalization, 2026-12-07). | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Prefixing English too (`/en/…`) — would break every existing link. Third-party i18n lib — unnecessary dependency. `redirectToDefaultLocale: true` — `/` would redirect, breaking the home URL. |
| F2 | Dictionaries in `src/i18n/ui.ts` (new file, added by PR 1 of this plan) with `useTranslations(locale)`; `fr` typed as `Record<keyof typeof en, string>` so a missing key fails `astro check`. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Silent English fallback (Astro's default pattern) — hides missing translations. |
| F3 | `<html lang>` from current locale in `Page.astro` from PR 1. Hreflang alternates — **absolute** URLs built from `Astro.site`, one per locale plus `x-default`, **including a self-referencing alternate** on each page (Astro routing alone emits no hreflang — verified in Astro docs, 2026-12-07) — are emitted only from PR 3, together with the switcher (F10), so half-English `/fr/` pages are never advertised to search engines. Until then, `/fr/` pages carry `<meta name="robots" content="noindex">`. ISO `YYYY-MM-DD` in `Date.astro` stays byte-identical in both languages (universal format). Long/short dates (`walls.ts:44,49`, used by `Detail.astro:23`) are locale-aware since PR 3a: `fr-FR` / `en-GB`. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Localizing YYYY-MM-DD — rejected: universal, not language-dependent. Relative hreflang URLs — search engines ignore them. |
| F4 | Every internal link locale-aware from PR 1 via a helper built on `getRelativeLocaleUrl`. Implemented in PR 1 (#90); the link sites as of the baseline are listed in section 3: `Menu.astro:11,14,15,16`, `src/components/HomePage.astro:18,19`, `Detail.astro:89`, `ArtistPage.astro:27` (back link), `Gallery.astro:36` (JSON payload base). Excepted: the RSS button `Heading.astro:12` (stays root-based per F6) and the favicon `Page.astro:10` (not locale-specific). Links on `/fr/` must stay under `/fr/`, except the language switcher's link to the other locale (F12, from PR 3). | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Switcher-only localization — leaves French readers bounced back to English. |
| F5 | Photo content (`place`, `tag`, `alt` values) is data, never machine-translated. Artist bios: see F13. Exception: the `alt` *templates* in `Detail.astro` ("Photo taken in …", "Work by …") are UI and get translated; names inside stay as authored. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Translating place names — they are proper nouns. |
| F6 | RSS feeds keep their current English URLs/content in phase 1, and no `/fr/…/rss.xml` endpoints are generated (the `rss.xml.js` files stay outside the localized folder). Consequently the RSS button `Heading.astro:12` keeps pointing at the root-based feed URL on all locales — it is the one internal link NOT localized (no 404, no contradiction). | Romu — chat claude 2026-12-07 (first iteration) | 2026-12-07 | Localized feeds now — extra scope before the core works. Duplicated English feeds under `/fr/` — confusing and unlinked. Localizing the RSS button — would 404 on `/fr/`. |
| F7 | Browser-script strings (`Gallery.astro:174,230`, `Heading.astro:65`; implemented in PR 1) receive text via a `<script type="application/json" id="i18n-strings">` block rendered by the layout (pattern of the existing `#artist-links` payload). | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | data-* attributes per element — messier; server-side helper only — impossible, scripts can't call it. |
| F8 | With `prefixDefaultLocale: false`, Astro requires file structure to match URLs: non-default locale pages live in a localized folder `src/pages/fr/…` mirroring the routes; the default locale stays at the `src/pages/` root (verified in Astro i18n docs, 2026-12-07). PR 1 implements exactly this; resolves OQ3. | Romu — chat claude 2026-12-07 | 2026-12-07 | `[...lang]` catch-all with manual prefixing — more code for the same URLs. |
| F9 | Artist page figures line (`ArtistPage.astro:16-19`): for 0 photos, a sentence in both locales ("No photos published yet." / "Aucune photo publiée pour le moment."), so no count is shown; from 1, the locale's plural rule (`Intl.PluralRules`): "1 photo", "2 photos" in both languages. Revises the 2026-12-07 wording ("0 photo" singular in French), which the code never rendered: the plan review of #98 found the contradiction and Romu chose to keep the sentence. | Romu — chat claude 2026-12-10 (revises Romu — chat mistral-vibe 2026-12-07) | 2026-12-10 | "0 photo" in French — replaces the existing sentence with a bare count. A hand-written `count === 1` test — repeats per locale what `Intl.PluralRules` already knows. |
| F10 | Language switcher (EN/FR) and hreflang emission ship only in PR 3 (the last content PR), so `/fr/` is never live half-English *and advertised*: PRs 1-2 mark `/fr/` pages `noindex` (F3), PR 3 removes `noindex` and adds the switcher (design in F12) plus hreflang. | Romu — chat claude 2026-12-07 (`noindex` on `/fr/` until PR 3) | 2026-12-07 | Shipping switcher/hreflang in PR 1 — intermediate deploys would expose and index half-translated pages. Switcher placement alternatives: see F12. |
| F11 | Small PRs, each independently built, tested in PR CI, and not breaking the site (repo convention). | `docs/artist-pages-plan.md` | 2026-12-07 | One big PR — unreviewable, breaks the site on any mistake. |
| F12 | Language switcher design, shipped in PR 3 (F10): (a) placement — own component `src/components/LanguageSwitcher.astro` (new, added by PR 3) rendered in `src/components/Header.astro` outside `#menu`, top-right, visible at every width without opening the hamburger; (b) label — `EN · FR`, both codes shown; the current locale is plain text with `aria-current="true"`, the other is a link carrying `hreflang` and `lang`; the wrapper is a `<nav>` with a localized `aria-label` (new key `switcher.label`: "Language" / "Langue", OQ1); (c) target — the same page in the other locale, built at build time with `getRelativeLocaleUrl`; a small script appends the current `location.search` at click time so an `?artist=` filter survives the switch; `?artist=` is the only view state in the URL (`src/components/Gallery.astro:126`), so an open photo or a filter set by clicking a chip is not carried over: the visitor lands on the same page in the other language, with no photo open (option (a), Romu — chat claude 2026-12-10); without JavaScript the plain link still works; (d) no automatic language detection, no redirect, no stored preference: the visitor chooses. | Romu — chat claude 2026-12-08 ((c) revised and placement confirmed, chat claude 2026-12-10) | 2026-12-10 | Inside `Menu.astro` — hidden behind the hamburger below 768px; reconsidered 2026-12-10 and rejected again: without automatic detection the switcher is the only way to change language, so it stays visible (`src/components/Menu.astro:44`). Footer — far from where visitors look on long gallery pages. Flags — they stand for countries, not languages, and read poorly with screen readers. Single other-language link ("Français" / "English") — less compact in the phone header. Landing on the other locale's home, or on the same page without the query — the visitor loses their `?artist=` filter. Putting the open photo and the chip filter in the URL first (e.g. `?photo=<id>`), option (b) — a new feature in its own PR, delays the French site. Remembered choice with client-side redirect — flash of the wrong page, shared links jump language. Browser-language hint banner — extra UI, not requested. |
| F13 | Artist bios can be translated, by hand. Schema (artist collection, `src/content.config.ts`): two optional fields next to `bio` — `bioLang`, one of the site locales, default `"en"`: the language `bio` is written in; `bioTranslations`, an object keyed by locale, e.g. `{ "fr": "…" }`. Display (`src/components/ArtistPage.astro`): on a page in locale L, show `bioTranslations[L]` when present; otherwise show `bio`, and when `bioLang` differs from L put `lang={bioLang}` on the bio element so screen readers switch language. No build-time or unreviewed machine translation: a translation is written by Romu, or drafted by Claude and reviewed by Romu in the PR, before it is committed. A missing translation never breaks a page (fallback above). Extends the field list A3 of `docs/artist-pages-plan.md`. | Romu — chat claude 2026-12-08 | 2026-12-08 | Keep the original bio only (F5 as first written) — French visitors read an English bio about a French artist. One bio per artist, in the artist's language, for both locales — English visitors lose it. Bios in the `src/i18n/ui.ts` dictionary — long per-artist content, not UI. Translation at build time by a service — unreviewed text and an external dependency on every build. |
| F14 | The two PR 1 review gaps (section 3) are fixed in a separate PR 1b, merged before PR 2: (a) the smoke test asserts the `/fr/` link invariant on every page of `FR_PAGES` and checks specific English text per page; (b) the page bodies of `src/pages/{index,about,fonts,streetart}.astro` move into components shared by the English and `/fr/` routes, so English pages stop loading other pages' CSS. PR 2 then changes French pages under a test that covers all of them. | Romu — chat claude 2026-12-08 | 2026-12-08 | Fold the fixes into PR 2 — one PR fewer, but it mixes two topics (AGENTS.md rule 8) and PR 2's own changes would run under the narrow home-only crawl. Leave them — the link invariant stays unasserted on most `/fr/` pages. |
| F15 | PR 3 is split in two, both after PR 2: **PR 3a** — detail-view and artist-page strings, F9 pluralisation, locale-aware long/short dates (F3), F13 bio fields and Ador's French bio; `/fr/` stays `noindex`. **PR 3b** — language switcher (F12), hreflang alternates (F3), removal of `noindex` on `/fr/` (F10), Chromium install in the `smoke` job. Everything F10 requires to ship together (switcher, hreflang, `noindex` removal) stays together in PR 3b, so half-translated `/fr/` pages are still never advertised. Elsewhere in this plan, "PR 3" means PR 3a and PR 3b together. | Romu — chat claude 2026-12-10 | 2026-12-10 | One PR 3 — large and harder to review: strings, dates, data schema, a new component, SEO tags and a CI change at once. Shipping the switcher in PR 3a — would advertise `/fr/` before `noindex` is removed and hreflang exists (contradicts F10). |
| F16 | Artist link labels (`links[].label` in the artist files) are data, shown as authored, except the generic label `Website`, which is translated through a new dictionary key `artist.link.website` ("Website" / "Site web") in `src/components/ArtistPage.astro`. Brand names such as `Instagram` stay as authored in both locales. | Romu — chat claude 2026-12-10 | 2026-12-10 | Per-locale labels in each artist file (like F13 bios) — more data to maintain for a one-word label. Leaving "Website" in English on `/fr/` — visible English word on a French page. |
| F17 | The `unknown` tag sentinel is data (F5) and keeps its value in the content files and in `data-tag`, so the filter and `?artist=` links are unchanged; only its visible chip text follows the page language through the key `tag.unknown` ("unknown" / "inconnu", `src/components/Tag.astro:9`). The filter bar and the "filter cleared" message show the clicked chip's text. | Romu — chat claude 2026-12-10 | 2026-12-10 | Leave "unknown" on French pages — an English word on every unattributed photo. Change the data value — breaks F5 and the existing filter values. |

## 6. Out of scope

- Translating photo content, place names, image alt values (F5). Artist bios are translated only by hand-reviewed text stored in the artist file (F13).
- Localized RSS feeds (OQ2).
- Installing a sitemap integration (none exists today, section 3).
- A `/fr/` sitemap entry beyond what Astro generates natively.
- Automatic language detection, redirects based on the browser language, or a remembered language choice (F12).

## 7. PR breakdown

The per-PR build/test/plan gate already exists in CI: `pr-checks.yml` (merged in #89) runs `npm run build`, `npm run test:scripts` and `check-plan.mjs --changed` on every PR to main.

| PR | Files touched | Check that proves it works | Must not break |
|---|---|---|---|
| PR 1 — i18n foundation + smoke test — **DONE (#90, merged 2026-12-08)** | as merged: `astro.config.mjs`, `src/i18n/ui.ts`, `src/lib/i18n.ts`, `src/lib/artists.ts`, `src/layouts/Page.astro`, `src/components/{Menu,Heading,Gallery,Detail,ArtistPage}.astro`, `src/pages/index.astro`, `src/pages/artists/[slug].astro`, `src/pages/fr/…`, `scripts/smoke-i18n.mjs`, `.github/workflows/pr-checks.yml` (`smoke` job, no browser install: request API only) | `build` and `smoke` jobs green on #90 | English pages pixel-identical (checked on `/`, `/about/`, `/artists/ador/`) |
| PR 1b — PR 1 follow-ups (F14) — **DONE (#94, merged 2026-12-10)** | page bodies of `src/pages/{index,about,fonts,streetart}.astro` moved into `src/components/{HomePage,AboutPage,FontsPage,StreetartPage}.astro`, rendered by both the English and the `src/pages/fr/` routes; `scripts/smoke-i18n.mjs`: assert the `/fr/` link invariant on every page of `FR_PAGES` (not only the homes) and compare specific English text per page | `smoke` job green with the wider crawl; after `npm run build`, `dist/index.html` and `dist/about/index.html` no longer reference `Gallery.*.css` | English pages pixel-identical; `/fr/` routes unchanged |
| PR 2 — page content — **DONE (#96, merged 2026-12-10)** | `src/components/HomePage.astro`, `src/components/AboutPage.astro`, `src/components/FontsPage.astro`, `src/components/StreetartPage.astro`, `scripts/smoke-i18n.mjs` (French strings per `/fr/` page), `src/components/Detail.astro` (alt templates), `src/i18n/ui.ts` (changelog keys) | `npm run build` green; `/fr/` pages show French strings; OQ1 wording reviewed by Romu | English pages unchanged |
| PR 3a — detail, artists, dates, bios (F15) — **DONE (#98, merged 2026-12-10)** | as merged: `src/components/{Detail,ArtistPage,Tag,Gallery}.astro`, `src/lib/walls.ts`, `src/lib/artist-text.ts` (new), `src/content.config.ts`, `src/content/artists/ador.json`, `src/i18n/ui.ts`, `scripts/smoke-i18n.mjs`, `scripts/artist-text.test.mjs` (new), `package.json` (`test:scripts`) | `build`, `smoke` and `plans` jobs green on #98; mutation tests in the #98 description; `/fr/` still `noindex` | English pages pixel-identical to `main` before the review round (#98 description); `Date.astro` ISO dates untouched |
| PR 3b — switcher, hreflang, `noindex` removal (F15) | `src/components/LanguageSwitcher.astro` (new, added by PR 3b, F12), `src/components/Header.astro` (places the switcher outside `#menu`), `src/i18n/ui.ts` (`switcher.label`), `src/layouts/Page.astro` (hreflang, remove `noindex` on `/fr/`), `src/components/Header.astro` layout below 768px (section 3: absolute, column, 50% wide, fixed while a photo is open), `scripts/smoke-i18n.mjs` (switcher assertions; exempt exactly the switcher link from the every-page locale invariant at `scripts/smoke-i18n.mjs:196-199`, in both directions: English pages link into `/fr/` and `/fr/` pages link out of it only through the switcher; `noindex` absent), `.github/workflows/pr-checks.yml` (Chromium install step in the `smoke` job: the 375px and query checks need a real browser, the earlier script only uses Playwright's request API) | `npm run build` green; smoke job green with the PR 3b assertions of section 8; hreflang present and absolute | filter/keyboard nav work in both locales; the hamburger menu still opens and closes on phones; the header and the open photo on phones |
| PR 4 — changelog + docs | `src/i18n/ui.ts` (new `about.changelog.YYYY-MM` key in both locales, French wording reviewed by Romu per OQ1), `src/components/AboutPage.astro` (month list), `scripts/smoke-i18n.mjs` (changelog markers on `/about` and `/fr/about`), this plan (final state). The assertions listed for PR 4 in earlier revisions — French strings, `lang`, hreflang, switcher, F9, `noindex` — belong to PR 3a and PR 3b (section 8) | Smoke test green in the pr-checks `smoke` job; changelog entry visible on `/about` and `/fr/about` | Existing scripts and workflow jobs otherwise untouched |

## 8. Verification

Exact commands and expected results; CI gates named explicitly (AGENTS.md rule 6).

1. `npm run build` (= `astro check && astro build`) — must pass locally before each PR is opened. ENFORCED BY CI: `pr-checks.yml` `build` job on every `pull_request` to main (verified at `.github/workflows/pr-checks.yml`, merged #89). Expected: exit 0.
2. `npm run check-plans -- docs/french-language-plan.md` — must pass (sections, baseline, decisions format, refs, evidence counts). ENFORCED BY CI: `pr-checks.yml` `plans` job via `check-plan.mjs --changed`. Expected: exit 0.
3. Smoke test (exists from PR 1): `npm run build && node scripts/smoke-i18n.mjs` — serves `dist/` on loopback at `/` (NOT `/galleries/`; see section 3), runs in the pr-checks `smoke` job. Assertions, added incrementally per PR:
   - **from PR 1** (as merged): 200 + one English marker each on `/`, `/streetart`, `/fonts`, `/about`, `/artists/ador`, `/fonts/rss.xml`, `/streetart/rss.xml`; `lang="en"` on English pages; `/fr/` routes 200 with `lang="fr"` and `noindex`; crawl of the links of the two homes: no 404, links of `/fr/` stay under `/fr/`, links of `/` do not point into `/fr/`;
   - **from PR 1b** (F14, as merged): on every page of both locales, internal URLs (`href`, `data-route`, `#artist-links` base) stay in the page's locale and every internal URL found returns 200; page-specific English markers;
   - **from PR 2** (as merged): French markers present and the matching English markers absent on `/fr/`, `/fr/streetart`, `/fr/fonts`, `/fr/about` (markers matched after decoding HTML entities);
   - **from PR 3a** (as merged): French strings on `/fr/artists/<slug>` and in the `/fr/` detail views, `inconnu` chip (F17); a figures line on every visible artist page and its plural form (F9); long dates in the page language on `/streetart`, `/fr/streetart`, `/artists/ador`, `/fr/artists/ador`; F13 bio invariant, data-driven from `src/content/artists/*.json` so the fallback is covered whenever an artist lacks a translation: on every visible artist page in each locale L, the `.bio` text equals `bioTranslations[L]` if present, else `bio`, and its effective language (its `lang` attribute, else the page's) equals L, resp. `bioLang`; `noindex` still present on `/fr/`;
   - **from PR 3b**: `<html lang>` is `fr` on `/fr/`, `en` on `/`; hreflang alternates present, absolute, self-referencing; `noindex` gone from `/fr/`; switcher (F12) on every page, current locale marked `aria-current`, its link targets the same page in the other locale; in Chromium at 375px width the switcher is visible without opening the hamburger, and a click from `/streetart/?artist=<slug>` lands on `/fr/streetart/?artist=<slug>` (query kept; an open photo is not in the URL and is not kept, F12);
   - **from PR 4**: the new changelog entry on `/about` and `/fr/about`.
4. `npm run test:scripts` — unit tests of `scripts/check-plan.mjs` and, since PR 3a, of `src/lib/artist-text.ts` (F9 singular, F13 fallback, F16 labels on made-up values). ENFORCED BY CI: `pr-checks.yml` `plans` job. Expected: all pass.
5. Manual usability before merge: navigation, tag filter, detail open/next/previous/close, keyboard nav, `?artist=` filter — once in English, once in French.
6. CI gates: `pr-checks.yml` on `pull_request` (build + script tests + plan checks, since #89); `deploy.yml` on push to `main` (`deploy.yml:6,9`).

## 9. Risks

| Risk | How it would show | Rollback |
|---|---|---|
| A `/fr/` route missed in PR 1 | smoke test 404 on `/fr/…` | Fix in the same PR before merge |
| Internal link left non-locale-aware | link crawl finds a `/fr/` page linking to `/` | Fix in PR 1; test asserts the invariant |
| Missing French key slips through | would be silent with fallback — prevented by F2 typing; `astro check` fails in pr-checks | Add the key, rebuild |
| Half-English `/fr/` goes live between PRs | `/fr/` carries `noindex` from PR 1; hreflang + switcher only from PR 3b (F3, F10, F15) — nothing advertises half-translated pages; direct `/fr/` links still reachable but not indexed | Revert the offending PR |
| `noindex` forgotten on `/fr/` in PRs 1-3a, or left on after PR 3b | the smoke test (exists from PR 1) asserts `noindex` present on `/fr/` up to PR 3a and absent from PR 3b; search console shows /fr/ indexed early | Fix meta tag in the same PR |
| Playwright smoke test lacks browsers in CI | Up to PR 3a the smoke test uses only Playwright's request API, so no browser is needed (`rg -n 'playwright install' .github/workflows` → 0); from PR 3b the 375px checks would fail to launch Chromium | PR 3b adds the browser-install step in the `smoke` job together with the Chromium assertions |
| The switcher breaks the phone header (PR 3b) | Below 768px the header is absolute, a column, 50% wide, and fixed while a photo is open (section 3): a top-right switcher can overlap the hamburger or the open photo, or wrap under it | PR 3b screenshots at 375px with the menu closed, open, and with a photo open, compared with `main`; fix in PR 3b before merge |
| Switcher hidden on phones, or switching loses the `?artist=` filter | PR 3b smoke assertions in Chromium at 375px fail (section 8) | Fix in PR 3b before merge |
| The plan drifts after each implementation PR (PR 1 already did: 7 evidence counts changed) | `check-plans` fails at HEAD on the next PR that edits the plan | Re-baseline in a docs-only PR right after each implementation PR merges (done after PR 1, PR 1b, PR 2 and PR 3a) |
| A `/fr/` page links back to English unnoticed | Caught since PR 1b (#94): the `smoke` job checks every page of both locales | Fix in the PR that breaks it |
| A translated bio goes stale when the original `bio` is edited (F13) | Not detected automatically; a reader sees two different stories | Edit `bio` and its translations in the same PR; the PR review checks both changed together |
| `main` moves under the plan | Evidence log counts differ on re-run | Per AGENTS.md rule 5: stop, update plan, say what changed |
| PR 1 misconfigures routing (`prefixDefaultLocale`) and every existing English URL 404s or redirects — biggest blast radius, those URLs are indexed and directly linked | First hits on `/`, `/streetart`, `/fonts`, `/about` return 404/redirect; the PR 1 smoke test (in pr-checks `smoke` job) asserts English URLs unchanged, so the PR is red before merge; build may still pass | Revert PR 1 immediately; fix config before re-merge |

## 10. Evidence log

Commands run at baseline `dbecae8` (2026-12-10). Re-run before each implementation PR and diff the counts; re-baseline after each implementation PR merges. Notes: the `pull_request` count includes 1 comment line plus the actual trigger; the `textContent`/`alert` count includes 1 commented-out line (`Menu.astro:30`); the `BASE_URL` count includes 2 comment lines; the `BASE_PATH = ` count includes 1 comment line (`scripts/smoke-i18n.mjs:5`); the literal-text intent search returning 0 lists no hit to read; `href=` and `getRelativeLocaleUrl(` are decomposed in section 3.

```evidence
rg -n "i18n" astro.config.mjs → 1
rg -n 'lang="en"' src → 0
rg -n 'lang=\{locale\}' src/layouts/Page.astro → 1
rg -n 'name="robots" content="noindex"' src/layouts/Page.astro → 1
rg -n 'satisfies Record' src/i18n/ui.ts → 1
rg -n 't\("' src/components src/layouts → 45
rg -n "aria-label" src/components → 10
rg -n 'toLocaleDateString|toISOString' src → 3
rg -n 'textContent = |alert\(' src/components → 6
rg -n 'getRelativeLocaleUrl\(' src → 9
rg -n 'href=' src/components src/pages src/layouts → 21
rg -n 'base \+ "|\$\{base\}/' src/pages src/components → 2
rg -n "BASE_URL" src → 4
git grep -n "BASE_URL" -- src → 4
rg -n 'components/[A-Za-z]+Page\.astro' src/pages → 10
git ls-files src/pages/fr → 5
rg -n 'const pages = ' scripts/smoke-i18n.mjs → 1
rg -n '"playwright"' package.json → 1
rg -n "pull_request" .github/workflows → 2
rg -n '^  smoke:' .github/workflows/pr-checks.yml → 1
rg -n 'playwright install' .github/workflows → 0
rg -ln "sitemap" astro.config.mjs package.json → 0
rg -n 'BASE_PATH = ' scripts → 3
rg -n 'visibility: collapse' src/components/Menu.astro → 1
rg -n 'bio: z.string' src/content.config.ts → 1
rg -n 'bioTranslations: z' src/content.config.ts → 1
rg -n '"tag.unknown"' src/i18n/ui.ts → 2
git ls-files src/lib/artist-text.ts scripts/artist-text.test.mjs → 2
rg -n -P '>\s*[A-Za-z][A-Za-z ,.!?-]{2,}\s*<|(title|alt|placeholder|aria-label)="[A-Za-z]' src/components src/layouts → 0
rg -n 'position: absolute' src/components/Header.astro → 1
git ls-files src/content/artists → 2
rg -n '"visible": false' src/content/artists → 1
rg -n '"label"' src/content/artists → 2
git ls-files .github/workflows → 2
```
