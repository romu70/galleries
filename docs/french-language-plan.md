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

Verified against `main @ dfcbced95db79677b76fbda78e90c18794075d60` on 2026-12-07 (PR #89 merged: plan-review skill, `scripts/check-plan.mjs`, `pr-checks.yml`). This branch is rebased onto that commit, so the baseline is an ancestor of HEAD. All `src/` evidence below refers to that commit; per AGENTS.md rule 5, re-run the Evidence log commands before starting each PR and update this plan if counts differ.

## 3. Current state

Each line carries its evidence; commands and hit counts are in section 10.

- Astro 7 (`package.json`, astro `^7.4.14`), single language: `rg -n "i18n" astro.config.mjs` → 0 hits; `<html lang="en">` hardcoded at `src/layouts/Page.astro:11`.
- UI strings hardcoded in components/pages: 10 `aria-label` attributes in `src/components` (`rg -n "aria-label" src/components` → 10), menu labels at `src/components/Menu.astro:12-14`, detail-view labels in `src/components/Detail.astro`, page bodies in `src/pages/*.astro`.
- Browser-side scripts set user-facing text: `rg -n 'textContent = |alert\(' src/components` → 6 hits: `Gallery.astro:142,161,216,230`, `Heading.astro:57`, and `Menu.astro:28` which is commented out (dead code, not a real string).
- Dates: `rg -n 'toLocaleDateString|toISOString' src` → 4 hits: `src/lib/walls.ts:39,44` and `src/components/Detail.astro:20,21` hardcode `en-GB`/ISO; `src/components/Date.astro` renders ISO `YYYY-MM-DD`.
- Internal links: `rg -n 'base \+ "|\$\{base\}/' src/pages src/components` → 12 hits = 4 comment lines (`Menu.astro:4`, `index.astro:7`, `Detail.astro:11`, `Heading.astro:4`) + 8 real link expressions (`Menu.astro:9,12,13,14`, `index.astro:16,17`, `Detail.astro:87`, `Heading.astro:12` RSS button). A second pattern by intent, `rg -n "BASE_URL" src` → 13 hits = 6 comment lines + 7 code lines: 4 `const base` definitions, the favicon `src/layouts/Page.astro:8`, the real `artist-links` JSON payload `src/components/Gallery.astro:32`, and the back link in `src/pages/artists/[slug].astro` line 30 (a real link, not a definition). The favicon `src/layouts/Page.astro:8` is intentionally NOT localized (not locale-specific). So 10 real link-bearing sites: 9 localized per F4, the RSS button excepted per F6. None is locale-aware today.
- Content (`place`, `tag`, image `alt`, artist `bio`) is authored data in its original language — not translated (decision F5).
- No test suite: `rg -l '\.test\.|playwright'` (excluding node_modules) hits only `scripts/measure-load.mjs`, `scripts/check-artist-pages.mjs`, `package.json`, and since #89 `scripts/check-plan.test.mjs`. `playwright` is already a devDependency (`package.json:23`).
- CI: `.github/workflows/pr-checks.yml` (since #89) gates every `pull_request` to main with `npm run build`, `npm run test:scripts`, and `node scripts/check-plan.mjs --changed`; `deploy.yml` builds on `push: main` (`deploy.yml:6`) and `workflow_dispatch` (`:9`).
- No sitemap integration: `rg -ln "sitemap" astro.config.mjs package.json` → 0 hits.
- Mobile menu: below 768px `#menu` is hidden (`visibility: collapse`, `src/components/Menu.astro:42`) until the hamburger is opened, so a control placed inside `Menu.astro` is not reachable on phones without opening it.
- Outdated test base path: `scripts/measure-load.mjs:19` and `scripts/check-artist-pages.mjs:21` still serve `dist/` under `BASE_PATH = "/galleries/"` (`rg -n 'BASE_PATH = ' scripts` → 2); the site has been served from the root since PR #84. New tests must serve `dist/` at `/`.

### 3.1 UI string inventory — the future `src/i18n/ui.ts` keys (created in PR 1, F2)

Every user-facing UI string today, with its source. Photo content (`place`, `tag`, alt values, `bio`) is excluded per F5. French values are drafted in PR 2/3 and reviewed by Romu (OQ1).

| Key | English value | Source |
|---|---|---|
| `nav.streetart` / `nav.fonts` / `nav.about` | Street Art Gallery / Fonts Gallery / About | `src/components/Menu.astro:12-14` |
| `home.intro` | "I'm passionate about fonts and street art…" (full paragraph) | `src/pages/index.astro:13` |
| `home.streetart` / `home.fonts` | Street Art Gallery / Fonts Gallery (button labels + image alt) | `src/pages/index.astro:16-17` |
| `page.title` / `page.title.fonts` / `page.title.streetart` | Galleries / Fonts Gallery / Street Art Gallery | `src/pages/index.astro:11`, `fonts.astro:26`, `streetart.astro:27` |
| `about.*` | 5 paragraphs + changelog heading and all entries | `src/pages/about.astro:8-92` |
| `gallery.filter.clear` | Clear filter (aria-label) | `src/components/Gallery.astro:21` |
| `gallery.script.aboutArtist` | `About ${name}` (template) | `src/components/Gallery.astro:161` |
| `gallery.script.filterCleared` | `Artist filter “…” cleared to show this photo.` (template) | `src/components/Gallery.astro:216` |
| `heading.rss.copied` | `RSS link copied!\n\n${url}` (alert) | `src/components/Heading.astro:57` |
| `detail.dialog` / `detail.previous` / `detail.next` / `detail.close` | Photo viewer / Previous photo / Next photo / Close (aria-labels) | `src/components/Detail.astro:47,55,60,65` |
| `detail.artists.one` / `detail.artists.many` / `detail.unknown` | Artist / Artists / Unknown | `src/components/Detail.astro:77,79` |
| `detail.aboutArtist` | `About ${name}` (aria-label) | `src/components/Detail.astro:87` |
| `detail.date` | Date | `src/components/Detail.astro:97` |
| `detail.wall.label` | This wall over time | `src/components/Detail.astro:103` |
| `detail.wall.group` / `detail.wall.earlier` / `detail.wall.later` | `Same wall, photo N of M` / `Earlier on this wall, ${date}` / `Later on this wall, ${date}` (templates) | `src/components/Detail.astro:101,127,138` |
| `detail.alt.unknown` / `detail.alt.known` | `Photo taken in ${place} on ${date}` / `Work by ${artists}, ${place}` (templates, F5) | `src/components/Detail.astro:43-45` |
| `artist.back` / `artist.eyebrow` / `artist.basedIn` | Street art / Artist / `Based in ${basedIn}` | `src/pages/artists/[slug].astro:37,40,42` |
| `artist.figures.none` / `artist.figures.line` | No photos published yet. / `${n} photo(s) · Last photo ${date}` (F9 pluralisation) | `src/pages/artists/[slug].astro:27` |
| `rss.fonts.title` / `rss.fonts.description` / `rss.streetart.title` / `rss.streetart.description` | feed title + description strings | `src/pages/fonts/rss.xml.js:8-9`, `src/pages/streetart/rss.xml.js:8-9` (kept English per F6) |

`Date.astro`'s ISO `YYYY-MM-DD` is not a dictionary key — it stays as-is per F3.

## 4. Open questions

- **OQ1 — French wording of UI strings** (menu, buttons, aria-labels, about page). Visible on the site, so it belongs to Romu. PROPOSED (needs Romu): I draft the French strings in PR 2/3; Romu reviews the wording in the PR. Alternative: Romu writes them himself.
- **OQ2 — RESOLVED** (Romu — chat claude 2026-12-07): RSS feeds stay English-only for the first iteration (F6); localized feeds may be revisited in a later iteration.
- **OQ4 — RESOLVED** (Romu — chat claude 2026-12-08): language switcher design (placement, label, target, no auto-detection) — see F12.
- **OQ3 — RESOLVED** (Romu — chat claude 2026-12-07): the `/fr/` routing mechanism is the localized folder `src/pages/fr/…` (F8), so PR 1 does not depend on an open question anymore.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected |
|---|---|---|---|---|
| F1 | Astro built-in i18n, `defaultLocale: "en"`, `locales: ["en","fr"]`, `routing: { prefixDefaultLocale: false, redirectToDefaultLocale: false }`: English URLs unchanged at the root, French under `/fr/`. `redirectToDefaultLocale` stays false so `/` never redirects. Config shape verified against Astro i18n docs (docs.astro.build/en/guides/internationalization, 2026-12-07). | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Prefixing English too (`/en/…`) — would break every existing link. Third-party i18n lib — unnecessary dependency. `redirectToDefaultLocale: true` — `/` would redirect, breaking the home URL. |
| F2 | Dictionaries in `src/i18n/ui.ts` (new file, added by PR 1 of this plan) with `useTranslations(locale)`; `fr` typed as `Record<keyof typeof en, string>` so a missing key fails `astro check`. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Silent English fallback (Astro's default pattern) — hides missing translations. |
| F3 | `<html lang>` from current locale in `Page.astro` from PR 1. Hreflang alternates — **absolute** URLs built from `Astro.site`, one per locale plus `x-default`, **including a self-referencing alternate** on each page (Astro routing alone emits no hreflang — verified in Astro docs, 2026-12-07) — are emitted only from PR 3, together with the switcher (F10), so half-English `/fr/` pages are never advertised to search engines. Until then, `/fr/` pages carry `<meta name="robots" content="noindex">`. ISO `YYYY-MM-DD` in `Date.astro` stays byte-identical in both languages (universal format). Long/short dates (`walls.ts:39,44`, `Detail.astro:21`) become locale-aware: `fr-FR` / `en-GB`. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Localizing YYYY-MM-DD — rejected: universal, not language-dependent. Relative hreflang URLs — search engines ignore them. |
| F4 | Every internal link locale-aware from PR 1 via a helper built on `getRelativeLocaleUrl`. The 10 real link-bearing sites (section 3): `Menu.astro:9,12,13,14`, `index.astro:16,17`, `Detail.astro:87`, `` `src/pages/artists/[slug].astro:30` `` (back link), `Gallery.astro:32` (JSON payload base). Excepted: the RSS button `Heading.astro:12` (stays root-based per F6) and the favicon `Page.astro:8` (not locale-specific). Links on `/fr/` must stay under `/fr/`, except the language switcher's link to the other locale (F12, from PR 3). | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Switcher-only localization — leaves French readers bounced back to English. |
| F5 | Photo content (`place`, `tag`, `alt` values, artist `bio`) is data, never machine-translated. Exception: the `alt` *templates* in `Detail.astro` ("Photo taken in …", "Work by …") are UI and get translated; names inside stay as authored. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | Translating place names — they are proper nouns. |
| F6 | RSS feeds keep their current English URLs/content in phase 1, and no `/fr/…/rss.xml` endpoints are generated (the `rss.xml.js` files stay outside the localized folder). Consequently the RSS button `Heading.astro:12` keeps pointing at the root-based feed URL on all locales — it is the one internal link NOT localized (no 404, no contradiction). | Romu — chat claude 2026-12-07 (first iteration) | 2026-12-07 | Localized feeds now — extra scope before the core works. Duplicated English feeds under `/fr/` — confusing and unlinked. Localizing the RSS button — would 404 on `/fr/`. |
| F7 | Browser-script strings (`Gallery.astro:161,216`, `Heading.astro:57`) receive text via a `<script type="application/json" id="i18n-strings">` block rendered by the layout (pattern of the existing `#artist-links` payload). | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | data-* attributes per element — messier; server-side helper only — impossible, scripts can't call it. |
| F8 | With `prefixDefaultLocale: false`, Astro requires file structure to match URLs: non-default locale pages live in a localized folder `src/pages/fr/…` mirroring the routes; the default locale stays at the `src/pages/` root (verified in Astro i18n docs, 2026-12-07). PR 1 implements exactly this; resolves OQ3. | Romu — chat claude 2026-12-07 | 2026-12-07 | `[...lang]` catch-all with manual prefixing — more code for the same URLs. |
| F9 | French pluralisation in `artists/[slug].astro` figures line: singular for 0 and 1 (`0 photo`, `1 photo`), plural otherwise. Code today: "No photos published yet." for 0, "1 photo" for 1 — English rule, wrong for French 0. | Romu — chat mistral-vibe 2026-12-07 (Romu's messages in this conversation: date-format request and the 7-point review) | 2026-12-07 | English plural rule. |
| F10 | Language switcher (EN/FR) and hreflang emission ship only in PR 3 (the last content PR), so `/fr/` is never live half-English *and advertised*: PRs 1-2 mark `/fr/` pages `noindex` (F3), PR 3 removes `noindex` and adds the switcher (design in F12) plus hreflang. | Romu — chat claude 2026-12-07 (`noindex` on `/fr/` until PR 3) | 2026-12-07 | Shipping switcher/hreflang in PR 1 — intermediate deploys would expose and index half-translated pages. Switcher placement alternatives: see F12. |
| F11 | Small PRs, each independently built, tested in PR CI, and not breaking the site (repo convention). | `docs/artist-pages-plan.md` | 2026-12-07 | One big PR — unreviewable, breaks the site on any mistake. |
| F12 | Language switcher design, shipped in PR 3 (F10): (a) placement — own component `src/components/LanguageSwitcher.astro` (new, added by PR 3) rendered in `src/components/Header.astro` outside `#menu`, top-right, visible at every width without opening the hamburger; (b) label — `EN · FR`, both codes shown; the current locale is plain text with `aria-current="true"`, the other is a link carrying `hreflang` and `lang`; the wrapper is a `<nav>` with a localized `aria-label` (new key `switcher.label`); (c) target — the same page in the other locale, built at build time with `getRelativeLocaleUrl`; a small script appends the current `location.search` and `location.hash` at click time so an `?artist=` filter or an open photo survives the switch; without JavaScript the plain link still works; (d) no automatic language detection, no redirect, no stored preference: the visitor chooses. | Romu — chat claude 2026-12-08 | 2026-12-08 | Inside `Menu.astro` — hidden behind the hamburger below 768px (`src/components/Menu.astro:42`). Footer — far from where visitors look on long gallery pages. Flags — they stand for countries, not languages, and read poorly with screen readers. Single other-language link ("Français" / "English") — less compact in the phone header. Landing on the other locale's home, or on the same page without query/hash — the visitor loses their filter or open photo. Remembered choice with client-side redirect — flash of the wrong page, shared links jump language. Browser-language hint banner — extra UI, not requested. |

## 6. Out of scope

- Translating photo content, place names, artist bios, image alt values.
- Localized RSS feeds (OQ2).
- Installing a sitemap integration (none exists today, section 3).
- A `/fr/` sitemap entry beyond what Astro generates natively.
- Automatic language detection, redirects based on the browser language, or a remembered language choice (F12).

## 7. PR breakdown

The per-PR build/test/plan gate already exists in CI: `pr-checks.yml` (merged in #89) runs `npm run build`, `npm run test:scripts` and `check-plan.mjs --changed` on every PR to main.

| PR | Files touched | Check that proves it works | Must not break |
|---|---|---|---|
| PR 1 — i18n foundation + smoke test | `astro.config.mjs`, `src/i18n/ui.ts` (new), `src/lib/i18n.ts` (new helper), `src/layouts/Page.astro` (`<html lang>` + `noindex` on `/fr/`), `src/components/Menu.astro`, `src/components/Heading.astro`, `src/components/Gallery.astro`, `src/components/Detail.astro`, `src/pages/index.astro`, `src/pages/artists/[slug].astro`, `src/pages/fr/…` routes, `scripts/smoke-i18n.mjs` (new, Playwright, serves `dist/` at `/`), `.github/workflows/pr-checks.yml` (new `smoke` job: Playwright browser install + `npm run build` + `node scripts/smoke-i18n.mjs`) | `npm run build` green in pr-checks `build` job; smoke test green in pr-checks `smoke` job asserting from day one: English URLs 200 with unchanged content, `/fr/` routes 200 + `noindex`, links from `/fr/` pages stay under `/fr/`, no 404 in the crawl | All existing English URLs and content |
| PR 2 — page content | `src/pages/index.astro`, `src/pages/about.astro`, `src/pages/fonts.astro`, `src/pages/streetart.astro`, `src/components/Detail.astro` (alt templates) | `npm run build` green; `/fr/` pages show French strings; OQ1 wording reviewed by Romu | English pages unchanged |
| PR 3 — detail, artists, dates, switcher + hreflang | `src/components/Detail.astro`, `src/components/Gallery.astro`, `src/pages/artists/[slug].astro`, `src/lib/walls.ts`, `src/components/LanguageSwitcher.astro` (new, added by PR 3, F12), `src/components/Header.astro` (places the switcher outside `#menu`), `src/i18n/ui.ts` (`switcher.label`), `src/layouts/Page.astro` (hreflang, remove `noindex` on `/fr/`), `scripts/smoke-i18n.mjs` (switcher assertions; narrow the PR 1 check "no page links from `/` into `/fr/`" to exclude the switcher link), `.github/workflows/pr-checks.yml` (Chromium install step in the `smoke` job: the 375px and query/hash checks need a real browser, the PR 1 script only uses Playwright's request API) | `npm run build` green; French detail/artist pages correct incl. F9 pluralisation; smoke job green with the switcher assertions of section 8; hreflang present and absolute | `Date.astro` ISO dates untouched; filter/keyboard nav work in both locales; the hamburger menu still opens and closes on phones |
| PR 4 — tests + docs | `scripts/smoke-i18n.mjs` (extend with the remaining assertions: French strings per page, `lang` attributes, hreflang absolute + self, switcher targets, F9 pluralisation, `noindex` removed on `/fr/`), `src/pages/about.astro` changelog, this plan | Smoke test green in the pr-checks `smoke` job (job and script already exist since PR 1); changelog entry visible on `/about` and `/fr/about` | Existing scripts and workflow jobs otherwise untouched |

## 8. Verification

Exact commands and expected results; CI gates named explicitly (AGENTS.md rule 6).

1. `npm run build` (= `astro check && astro build`) — must pass locally before each PR is opened. ENFORCED BY CI: `pr-checks.yml` `build` job on every `pull_request` to main (verified at `.github/workflows/pr-checks.yml`, merged #89). Expected: exit 0.
2. `npm run check-plans -- docs/french-language-plan.md` — must pass (sections, baseline, decisions format, refs, evidence counts). ENFORCED BY CI: `pr-checks.yml` `plans` job via `check-plan.mjs --changed`. Expected: exit 0.
3. Smoke test (exists from PR 1): `npm run build && node scripts/smoke-i18n.mjs` — serves `dist/` on loopback at `/` (NOT `/galleries/`; see section 3), runs in the pr-checks `smoke` job. Assertions, added incrementally per PR:
   - **from PR 1**: 200 + unchanged English strings on `/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, `/fonts/rss.xml`, `/streetart/rss.xml`; `/fr/` routes 200 with `noindex`; crawl from each locale's home: no 404, and links on `/fr/` pages stay under `/fr/`;
   - **from PR 2**: 200 + French strings on `/fr/`, `/fr/streetart`, `/fr/fonts`, `/fr/about`;
   - **from PR 3**: `<html lang>` is `fr` on `/fr/`, `en` on `/`; hreflang alternates present, absolute, self-referencing; `noindex` gone from `/fr/`; switcher (F12) on every page, current locale marked `aria-current`, its link targets the same page in the other locale; in Chromium at 375px width the switcher is visible without opening the hamburger, and a click from `/streetart/?artist=<slug>` lands on `/fr/streetart/?artist=<slug>` (query and hash kept); F9 pluralisation on an artist page;
   - **from PR 4**: one `/fr/artists/<slug>` French assertions finalized.
4. Manual usability before merge: navigation, tag filter, detail open/next/previous/close, keyboard nav, `?artist=` filter — once in English, once in French.
5. CI gates: `pr-checks.yml` on `pull_request` (build + script tests + plan checks, since #89); `deploy.yml` on push to `main` (`deploy.yml:6,9`).

## 9. Risks

| Risk | How it would show | Rollback |
|---|---|---|
| A `/fr/` route missed in PR 1 | smoke test 404 on `/fr/…` | Fix in the same PR before merge |
| Internal link left non-locale-aware | link crawl finds a `/fr/` page linking to `/` | Fix in PR 1; test asserts the invariant |
| Missing French key slips through | would be silent with fallback — prevented by F2 typing; `astro check` fails in pr-checks | Add the key, rebuild |
| Half-English `/fr/` goes live between PRs | `/fr/` carries `noindex` from PR 1; hreflang + switcher only from PR 3 (F3, F10) — nothing advertises half-translated pages; direct `/fr/` links still reachable but not indexed | Revert the offending PR |
| `noindex` forgotten on `/fr/` in PRs 1-2, or left on after PR 3 | the smoke test (exists from PR 1) asserts `noindex` present on `/fr/` in PRs 1-2 and absent from PR 3; search console shows /fr/ indexed early | Fix meta tag in the same PR |
| Playwright smoke test lacks browsers in CI | `smoke` job red in pr-checks from PR 1 | PR 1 adds the browser-install step in the `smoke` job together with the script |
| Switcher hidden on phones, or switching loses the artist filter / open photo | PR 3 smoke assertions in Chromium at 375px fail (section 8) | Fix in PR 3 before merge |
| `main` moves under the plan | Evidence log counts differ on re-run | Per AGENTS.md rule 5: stop, update plan, say what changed |
| PR 1 misconfigures routing (`prefixDefaultLocale`) and every existing English URL 404s or redirects — biggest blast radius, those URLs are indexed and directly linked | First hits on `/`, `/streetart`, `/fonts`, `/about` return 404/redirect; the PR 1 smoke test (in pr-checks `smoke` job) asserts English URLs unchanged, so the PR is red before merge; build may still pass | Revert PR 1 immediately; fix config before re-merge |

## 10. Evidence log

Commands run on this branch (baseline `dfcbced`, 2026-12-07). Re-run before each implementation PR and diff the counts; update this plan first if they differ. Notes: the `pull_request` count includes 1 comment line plus the actual trigger; the `textContent`/`alert` count includes 1 commented-out line (`Menu.astro:28`, dead code); the 12-hit `base +` link pattern decomposes into 4 comment lines + 8 real link expressions (section 3).

```evidence
rg -n "i18n" astro.config.mjs → 0
rg -n 'lang="en"' src → 1
rg -n "aria-label" src/components → 10
rg -n 'toLocaleDateString|toISOString' src → 4
rg -n 'textContent = |alert\(' src/components → 6
rg -n 'base \+ "|\$\{base\}/' src/pages src/components → 12
rg -n "BASE_URL" src → 13
rg -n '>(Street Art Gallery|Fonts Gallery|About)<' src/components/Menu.astro → 3
rg -n '"playwright"' package.json → 1
rg -n "pull_request" .github/workflows → 2
rg -ln "sitemap" astro.config.mjs package.json → 0
rg -n 'BASE_PATH = ' scripts → 2
rg -n 'visibility: collapse' src/components/Menu.astro → 1
git grep -n "BASE_URL" -- src → 13
git ls-files .github/workflows → 2
```
