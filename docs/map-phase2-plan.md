# Implementation plan — Map of every photo, phase 2 (near me, category toggle, filters)

Revision 1 (2026-12-19): initial plan, from the chat with Romu on 2026-12-19. Phase 1 is `docs/map-plan.md` (done, PR #169).

## 1. Goal

Make the map page (`/map/`, `/fr/map/`) useful on the street. A visitor can locate themselves and see the works around them ("near me"), show only street art or only fonts, and filter street art by text or artist with the same rules and URLs as the street-art gallery. Near me is the first step towards a street-art and font discovery journey (D2); the journey itself is a later phase.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] The map has a "locate me" button. After the visitor allows it, a dot shows their position and follows them while the page is open; pressing the button again stops it (D5).
- [PR 1] After the first position, the map frames the position and the 3 nearest shown pins, and a message gives the distance to the nearest photo, in the page's language (D6, D7). This holds near the pins (Nantes) and far from them (Berlin).
- [PR 1] If the visitor refuses or the position is not available, a message says so and the map stays as it was (D6).
- [PR 1] The position is never sent anywhere: no request carries it, and the About page's privacy paragraph says so in both languages (D4).
- [PR 2] Each legend item can hide or show its category. At least one category stays shown (D8, D9).
- [PR 2] `/map/?show=fonts` and `/map/?show=streetart` open with one category; the URL follows the toggle, and the language switcher keeps it (D10).
- [PR 3] `/map/?artist=<slug>` and `/map/?q=<words>` show only the street-art pins with at least one matching photo, with the gallery's matching rules; a pin's popup lists its matching photos only; fonts are hidden while a filter is on (D11–D13).
- [PR 3] A filter indicator shows the active filter and clears it (D14).
- [PR 4] The street-art gallery offers a link to the map that carries its filters (D14).
- [every PR] Nothing scrolls horizontally at 390, 768, 1200 and 1440 px; `dist/map/index.html` stays under 50 KB gzip (D17); the phase 1 checks still pass.

## 2. Baseline

Verified against main @ 8e3128a on 2026-12-19.

## 3. Current state

- Map page: `src/components/MapPage.astro` builds the page data at build time (`src/components/MapPage.astro:60`) and embeds it as JSON (`src/components/MapPage.astro:115`). MapLibre UI strings are passed as the map's `locale` option (`src/components/MapPage.astro:67`); there is no key for a locate control yet.
- Legend (phase 1 D20): one item per category, shape, name as a link to its gallery, place count (`src/components/MapPage.astro:82`–`src/components/MapPage.astro:93`). The gallery links appear 6 times in the file: legend, fallback and noscript copy (Evidence log).
- Map client: `src/lib/site-map-client.ts`. One clustered GeoJSON source per category (`src/lib/site-map-client.ts:93`, `src/lib/site-map-client.ts:94`), created once and never updated (`setData` count 0, Evidence log). One control, the zoom buttons (`src/lib/site-map-client.ts:348`). Clicks act on the topmost feature among four layers (`src/lib/site-map-client.ts:52`, `src/lib/site-map-client.ts:212`); popups are built by `popupContent` (`src/lib/site-map-client.ts:172`); test attributes by `report` (`src/lib/site-map-client.ts:270`).
- The map page reads no URL parameter (`location.search` / `searchParams` count 0 in the map files, Evidence log), and no code uses `show=` (Evidence log).
- Geolocation: no code in `src` or `scripts` mentions it (`rg -n -i geolocat src scripts` → 0, Evidence log).
- Gallery filters (street art only, search plan D11, `src/components/Gallery.astro:13`): text search matches when every normalised word of the query is a substring of the photo's haystack (`tokenize`, `matches`, `buildHaystack` at `src/lib/gallery-search.mjs:34`, `src/lib/gallery-search.mjs:45`, `src/lib/gallery-search.mjs:71`). The haystack is built once, in `src/components/Gallery.astro:52`. The artist filter reads `?artist=`: an artist page slug first, else the tags whose normalised name equals the parameter (`src/components/Gallery.astro:180`). The URL is rewritten with `replaceState` (`src/components/Gallery.astro:165`).
- Language switcher: carries `artist` and `q` only (`src/components/LanguageSwitcher.astro:42`).
- Privacy paragraph: `about.privacy` in both locales (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:136`), rendered by `src/components/AboutPage.astro:34`. It names the Inter font and the map tiles as the only third-party requests.
- Changelog: one line per change in `about.changelog.2026-12` (`src/i18n/ui.ts:30`).
- Browser check: `scripts/check-map.mjs` tests 390, 768, 1200 and 1440 px (`scripts/check-map.mjs:29`), with the tile host blocked for the fallback (`scripts/check-map.mjs:218`). It does not measure the page size and does not test a position.
- Page size: `dist/map/index.html` is 20,751 bytes gzip (`gzip -9c dist/map/index.html | wc -c` on a build of 4b407c5, which has the same site code as the baseline). The text-search data for the 436 street-art photos (haystack and tag per photo, built with `buildHaystack` by a one-off script, not in the Evidence log) is 22,216 bytes raw, 3,236 bytes gzip.

External facts (checked 2026-12-19 in `node_modules`, not repo evidence):

- maplibre-gl 6.22 ships `GeolocateControl` (class at line 17233 of `maplibre-gl/dist/maplibre-gl.d.ts`) with the options `positionOptions`, `fitBoundsOptions`, `trackUserLocation`, `showAccuracyCircle` and `showUserLocation` (lines 16935–16954), the events `geolocate`, `error`, `trackuserlocationstart` and `trackuserlocationend` (lines 16969–17031), and two UI strings for the `locale` option, `GeolocateControl.FindMyLocation` and `GeolocateControl.LocationNotAvailable` (lines 11888–11889). UNVERIFIED: how its own camera move on the first position interacts with a `fitBounds` made in the `geolocate` handler; verified in PR 1.
- Playwright (the version installed with Chromium here) has `context.grantPermissions(['geolocation'])` and `context.setGeolocation()`, which emulates "position unavailable" with `null` (`playwright-core/types/types.d.ts`, lines 10355–10605).
- The Geolocation API needs a secure context: HTTPS on the live site; `127.0.0.1`, where the checks serve `dist/`, counts as secure. UNVERIFIED in this repo; verified by the PR 1 check.

## 4. Open questions

- Q1 (D3): build near me first (PR 1), then the toggle (PR 2) and filters (PR 3, PR 4)? Proposed: yes, near me opens the journey.
- Q2 (D6): after the first position, frame the position and the 3 nearest shown pins, near or far, with the distance to the nearest photo? Proposed: yes; "nothing within X km" alone is a dead end for discovery.
- Q3 (D5): the dot follows the visitor while the page is open (MapLibre's control with tracking on), and a second press stops it? Proposed: yes.
- Q4 (D4, D7): privacy sentence, EN "The map's "Find my location" button uses your position only in your browser: it is never sent or stored." / FR "Le bouton « Me localiser » de la carte utilise votre position uniquement dans votre navigateur : elle n'est ni envoyée ni enregistrée." Button and message wording in D7.
- Q5 (D8, D9): toggle design. Proposed: the shape and the count become a toggle button (pressed = shown), the name stays a link to the gallery; the last shown category cannot be hidden. A rendered mockup at 390 and 1440 px is shown before PR 2.
- Q6 (D10, D11): filters and toggle in the URL with the gallery's names (`?show=`, `?q=`, `?artist=`)? Proposed: yes.
- Q7 (D12, D13): while a street-art filter is on, fonts are hidden; pins are not regrouped, a pin shows if one of its photos matches? Proposed: yes.
- Q8 (D14): filter UI on the map. Proposed: no search field on the map in phase 2 (it would take height from the map); filters arrive by URL, from a "See on the map" link in the street-art gallery (PR 4), and the map shows a filter indicator with a clear button. Alternative: the gallery's search field above the map.
- Q9 (D15, D16, D17, D18): near me uses the pins currently shown; one changelog line per feature PR; a page-size check in `check-map.mjs`; home page button and keyboard navigation between pins stay out. Proposed: yes to all.

No PR starts before its questions are answered (AGENTS.md rule 2): PR 1 needs Q1–Q4 and Q9; PR 2 needs Q5, Q6; PR 3 and PR 4 need Q6–Q8.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Phase 2 has three features: near me, a category toggle, filters | Romu — chat Claude 2026-12-19 ("I vote for the 3 ideas") | 2026-12-19 | A subset (near me and toggle first, filters later, as Claude suggested): Romu chose all three |
| 2 | Near me is the first step of a discovery journey: from where I stand, the site suggests the works around me. The journey itself (a list of nearby works, a walking tour) is a later phase | Romu — chat Claude 2026-12-19 ("your guess is correct", "ok for the journey in a later phase") | 2026-12-19 | Journey in phase 2: Romu put it in a later phase |
| 3 | PR order: near me, toggle, filters, gallery link | PROPOSED (needs Romu) | 2026-12-19 | Toggle first (smallest): near me matters most for the journey (D2) |
| 4 | The position stays in the browser: no request carries it, nothing stores it. The About privacy paragraph gets one sentence (Q4) | PROPOSED (needs Romu) | 2026-12-19 | No sentence: the paragraph lists what the site does with visitor data, and near me is the first feature that asks for any |
| 5 | Near me uses MapLibre's `GeolocateControl` with `trackUserLocation: true`: a button in the control group, a dot that follows the visitor, an accuracy circle, a second press stops tracking. Its two UI strings are translated through the map's `locale` | PROPOSED (needs Romu) | 2026-12-19 | A single position: less useful for walking between works. Own button and dot layer: more code for what the control already does, including the permission states |
| 6 | After the first position, the map frames the position and the 3 nearest pins among those shown, whatever the distance. On refusal or no position: a message, the map does not move | PROPOSED (needs Romu) | 2026-12-19 | Centre on the position only: far from the pins the map is empty. "Nothing within X km": a dead end for discovery |
| 7 | Wording: button "Find my location" / « Me localiser »; message "Nearest photo: 350 m" / « Photo la plus proche : 350 m » (metres under 1 km, km with one decimal above, the locale's number format); refusal "Location not available" / « Position indisponible ». Messages in a polite live region | PROPOSED (needs Romu) | 2026-12-19 | MapLibre's English default strings: not translated |
| 8 | Toggle: in each legend item, the shape and the count become a toggle button (`aria-pressed`, label "Show street art" / « Afficher le street art »); the name stays a link to its gallery (phase 1 D20 keyboard path) | PROPOSED (needs Romu) | 2026-12-19 | The whole item as a toggle: the gallery links would go. Separate checkboxes above the legend: one more row of height on phones |
| 9 | At least one category stays shown: the toggle of the last shown category is disabled | PROPOSED (needs Romu) | 2026-12-19 | Allow an empty map: nothing to see, and near me has no pin to frame |
| 10 | `?show=streetart` or `?show=fonts` when one category is hidden, no parameter when both are shown; written with `replaceState`; the language switcher carries `show` | PROPOSED (needs Romu) | 2026-12-19 | Toggle not in the URL: a link cannot open the fonts-only map |
| 11 | Filters `?q=` and `?artist=` on the map, with the gallery's rules: the same `tokenize`, `matches` and `buildHaystack`, the same artist resolution (slug first, then normalised tag). Street art only, as in the gallery (search plan D11). The haystack and tag of each street-art photo are added to the page data (about 3.2 KB gzip) | PROPOSED (needs Romu) | 2026-12-19 | Rules of its own on the map: a link from the gallery would show different photos |
| 12 | While a filter is on, fonts are hidden and the fonts toggle is disabled; clearing the filter restores the previous toggle state | PROPOSED (needs Romu) | 2026-12-19 | Keep fonts shown: they do not match "Ador" or "2023" by the gallery's rules, so they would look like results |
| 13 | Pins are not regrouped: a pin is shown when at least one of its photos matches; its popup and its count list only matching photos; bubbles count shown pins | PROPOSED (needs Romu) | 2026-12-19 | Regroup the matching photos at run time: `buildPins` would run in the browser for little gain, since pins are 15 m groups |
| 14 | No search field on the map in phase 2. Filters arrive by URL; the street-art gallery gets a "See on the map" link that carries its `q` and `artist`; the map shows the gallery's filter indicator with a clear button | PROPOSED (needs Romu) | 2026-12-19 | Search field above the map: takes height from the map (phase 1 D14). Filters only by hand-written URL: nobody would find them |
| 15 | Near me frames and measures among the pins currently shown (toggle and filters applied) | PROPOSED (needs Romu) | 2026-12-19 | All pins: "nearest photo" would point at a hidden category |
| 16 | One changelog line per feature PR (PR 1, PR 2, PR 3) | PROPOSED (needs Romu) | 2026-12-19 | One line at the end: the site would change for weeks without a line |
| 17 | `check-map.mjs` fails when `dist/map/index.html` or `dist/fr/map/index.html` exceeds 50 KB gzip (phase 1 Risks limit; `map-plan` review finding 10). Added in PR 1 | PROPOSED (needs Romu) | 2026-12-19 | Checked by hand: every ingest adds rows, and PR 3 adds 3.2 KB |
| 18 | Out of phase 2: the discovery journey (D2), a home page map button, keyboard navigation between pins, a search field on the map (D14) | PROPOSED (needs Romu) | 2026-12-19 | Each is a later topic of its own |

## 6. Out of scope

- The discovery journey: list of nearby works, walking tour (D2, D18).
- Home page map button; keyboard navigation between pins; search field on the map (D14, D18).
- Filters for fonts (the font gallery has none in the URL).
- Phase 1 review notes on short screens and the font-swap shift (`docs/map-plan.md`, Risks).

## 7. PR breakdown

**PR 1 — Near me.**
Files: `src/lib/site-map-client.ts` (control, framing on the 3 nearest shown pins, distance message, refusal message), `src/components/MapPage.astro` (live region, the two MapLibre locale strings, strings for the messages), `src/i18n/ui.ts` (EN + FR: messages, privacy sentence, changelog line), `scripts/check-map.mjs`, `scripts/smoke-i18n.mjs` (About marker for the privacy sentence).
Check: `check-map.mjs`, in a context with the geolocation permission granted: position in Nantes → after the click, `data-zoom` is higher than the opening zoom, the message names a distance under 1 km, and the 3 nearest pins are inside the view; position in Berlin → the message names a distance in km and the 3 nearest pins are inside the view; permission refused and position unavailable (`setGeolocation(null)`) → the refusal message, zoom and centre unchanged; no request URL contains the position's coordinates. Page-size assertion (D17).
Must not break: every phase 1 assertion of `check-map.mjs`, `check-artist-map.mjs` (shared loader).

**PR 2 — Category toggle.**
Files: `src/components/MapPage.astro` (legend buttons), `src/lib/site-map-client.ts` (layer visibility, `?show=`, near me on shown pins), `src/components/LanguageSwitcher.astro` (carry `show`), `src/i18n/ui.ts` (labels, changelog line), `scripts/check-map.mjs`.
Check: a click on the fonts toggle hides the fonts layers (`data-rendered-fonts` 0, `aria-pressed="false"`, URL `?show=streetart`); the street-art toggle is then disabled; `/map/?show=fonts` opens with street art hidden; the language switcher link of `/map/?show=fonts` ends with `?show=fonts`; both toggles work with the keyboard.
Must not break: rendered totals equal data when both are shown; gallery links in the legend.

**PR 3 — Filters on the map.**
Files: `src/components/MapPage.astro` (haystack and tag per street-art photo in the data, filter indicator), `src/lib/site-map.mjs` + `.d.mts` (pure `filterPins(pins, matchingPhotoIds)` keeping pins with a match and their matching photos), `src/lib/site-map-client.ts` (read `?q=` and `?artist=`, `setData` on the street-art source, hide fonts, popups of matching photos), `src/i18n/ui.ts` (changelog line), `scripts/site-map.test.mjs`, `scripts/check-map.mjs`.
Check: unit tests of `filterPins` (no match, partial pin, whole pin); in the browser, `/map/?artist=<slug of an artist with a page>` renders as many street-art pins as there are pins holding one of that artist's photos, computed from the page data, and 0 fonts; `/map/?q=<a city>` likewise; the popup of a partial pin lists only matching photos; clearing restores the full counts; the page stays under 50 KB gzip.
Must not break: `gallery-search.test.mjs` (shared functions unchanged), `check-search.mjs`.

**PR 4 — Link from the gallery.**
Files: `src/components/Gallery.astro` or `src/components/SearchBar.astro` (a "See on the map" link updated with the filter state), `src/i18n/ui.ts`, `scripts/check-search.mjs`.
Check: after typing a query or picking an artist in the street-art gallery, the link's href is the map URL with the same `q` and `artist`, in the page's locale; following it renders the same photos' pins (same count as the PR 3 check).
Must not break: `check-search.mjs`, `smoke-i18n.mjs`.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job); PR 3 adds `filterPins` tests.
3. `node scripts/check-map.mjs` → OK, both locales, the four widths, the near-me cases from PR 1, the toggle from PR 2, the filters from PR 3, the size limit (CI: smoke job).
4. `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-map.mjs`, `node scripts/check-search.mjs` → pass (CI: smoke job).
5. `npm run check-plans -- docs/map-phase2-plan.md` → 0 errors (CI on PRs that change the plan).

Not enforced by CI: the walk test on a phone with a real position (Romu), the toggle mockup review before PR 2, screenshots in each PR.

## 9. Risks

- **The control's camera move fights the framing** (D5, D6): MapLibre's control moves the camera on the first position, and so does the framing. Shows as the map jumping twice or ending on the control's view. Mechanism: the PR 1 check asserts that the 3 nearest pins are inside the final view; if the two moves cannot be ordered, PR 1 sets the control's own move to the current view or replaces the control with a button and a dot layer (D5 alternative, needs Romu).
- **Permission prompt fatigue**: the browser asks once per site; a refusal is remembered. Shows as the refusal message on every press. Mechanism: the message says how to allow it again in the browser settings (D7 wording, PR 1).
- **Position sent by mistake**: a future change logs or shares coordinates. Mechanism: the PR 1 check fails if any request URL contains the emulated coordinates; the position lives only in the client.
- **Filter results differ from the gallery**: the map uses the same functions (D11), but the artist resolution is copied from `Gallery.astro`. Shows as a different photo count for the same URL. Mechanism: PR 4's check compares the gallery link's target with the PR 3 count; a shared module for the artist resolution if the copy grows.
- **Page size**: PR 3 adds about 3.2 KB gzip; every ingest adds rows. Mechanism: the size assertion (D17), from PR 1.
- **Tile provider down during CI** (phase 1 risk): the new checks need the live tiles too. Mechanism: none in CI; re-run once the style URL answers.
- **Toggle and legend crowding on phones** (D8): two more buttons in a row that already wraps at 390 px. Mechanism: mockup before PR 2; no-horizontal-scroll check at 390 px.

## 10. Evidence log

```evidence
rg -n -i geolocat src scripts → 0
rg -n GeolocateControl src → 0
rg -n 'location\.search|searchParams' src/lib/site-map-client.ts src/components/MapPage.astro → 0
rg -n 'show=' src scripts → 0
rg -n 'setData\(' src/lib/site-map-client.ts → 0
rg -n 'addControl\(' src/lib/site-map-client.ts → 1
rg -n 'buildHaystack\(' src → 3
rg -n 'tokenize\(|matches\(' src/components → 3
rg -n 'href=\{(streetartUrl|fontsUrl)\}' src/components/MapPage.astro → 6
rg -n 'about\.privacy' src → 3
rg -n '"map\.' src/i18n/ui.ts → 12
rg -l 'artist=' src → 7
rg --files --glob '*.json' src/content/streetarts → 436
rg --files --glob '*.md' src/content/fonts → 118
```

Excerpts and notes:

- `rg -n 'buildHaystack\(' src`: the definition (`src/lib/gallery-search.mjs:71`), its type (`src/lib/gallery-search.d.mts:4`) and the one caller (`src/components/Gallery.astro:52`).
- `rg -n 'about\.privacy' src`: the two strings (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:136`) and the About page (`src/components/AboutPage.astro:35`).
- `rg -n '"map\.' src/i18n/ui.ts`: the 6 map keys of phase 1 in each locale; none for near me, the toggle or filters.
- `rg -l 'artist=' src`: the artist pages, the gallery, the street-art page, the artist map, the language switcher and `src/lib/artists.ts`; none in the map page files.
