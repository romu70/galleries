# Implementation plan — Map of every photo, phase 2 (near me, category toggle, filters)

Revision 6 (2026-12-19): PR 1 (near me) merged as PR #174; re-baselined at 92fed17 (AGENTS.md rule 5). Current state now describes near me; six Evidence log counts moved, all from PR 1 (notes under the log); `file:line` references updated. One external fact corrected: Chromium with `setGeolocation(null)` calls no callback, the client's 20 s timeout gives the message. No decision changed.
Revision 5 (2026-12-19): Romu approved every visible string (D21, Q1): no open question left.
Revision 4 (2026-12-19): Romu chose, on a rendered comparison of three placements, to keep one line on the map and put the longer texts in a section below the map, reached by a link: the accordion goes, and the page scrolls below the map (D7, new D22, an exception to phase 1 D14). D21 adds the section's strings.
Revision 3 (2026-12-19): answers to the `plan-review` findings (AGENTS.md rule 7). The review showed with a MapLibre probe that `GeolocateControl` re-centres the map on every position and disables its button after a refusal: Romu chose, on a rendered mockup, a map that stays put while the dot moves (D5, D6), the longer texts behind an "About your position" accordion (D7), and the gallery's white filter chip in the legend row (D14). D4's privacy sentence corrected (the map server sees the displayed area). New D19 (framing on filtered pins), D20 (edge cases), D21 (every visible string, PROPOSED, Q1). Filter data estimate updated (about 7 KB gzip). Each finding is answered in PR #173.
Revision 2 (2026-12-19): Romu accepted the proposals of Q1–Q9 (chat); D3–D18 decided, no open question left.
Revision 1 (2026-12-19): initial plan, from the chat with Romu on 2026-12-19. Phase 1 is `docs/map-plan.md` (done, PR #169).

## 1. Goal

Make the map page (`/map/`, `/fr/map/`) useful on the street. A visitor can locate themselves and see the works around them ("near me"), show only street art or only fonts, and filter street art by text or artist with the same rules and URLs as the street-art gallery. Near me is the first step towards a street-art and font discovery journey (D2); the journey itself is a later phase.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] The map has a "Find my location" button. After the visitor allows it, a dot shows their position and moves as they walk, while the map stays where it is; pressing the button again removes the dot and stops (D5).
- [PR 1] After the first position, the map frames once the position and the 3 nearest shown pins, and a one-line message gives the distance to the nearest photo, in the page's language (D6, D7). This holds near the pins (Nantes) and far from them (Berlin). Later positions move the dot only.
- [PR 1] If the visitor refuses, or the position is not available before a first position, the message says so, the map does not move and the button stays active. The message's link "About your position ↓" scrolls to a section below the map that holds how to allow location again and the privacy sentence (D7, D22). After a first position, a failed update leaves the last dot and shows no message.
- [PR 1] The site never sends or stores the coordinates: no request URL contains them, and the About page's privacy paragraph says so, and that the map server sees which area is displayed, in both languages (D4).
- [PR 2] Each legend item can hide or show its category. At least one category stays shown (D8, D9). Near me then measures among the shown category only (D15).
- [PR 2] `/map/?show=fonts` and `/map/?show=streetart` open with one category; the URL follows the toggle, and the language switcher keeps it (D10).
- [PR 3] `/map/?artist=<slug>` and `/map/?q=<words>` show only the street-art pins with at least one matching photo, with the gallery's matching rules, framed on them; a pin's popup lists its matching photos only; fonts are hidden while a filter is on (D11–D13, D19).
- [PR 3] Each active filter shows as the gallery's white filter chip in the legend row, and its ✕ clears it; no match shows the gallery's "No photos match." with a clear button (D14, D20).
- [PR 4] The street-art gallery offers a "See on the map" link that carries its filters; the map shows the same photos as the gallery's visible items (D14).
- [every PR] Nothing scrolls horizontally at 390, 768, 1200 and 1440 px. The map still fills the first screen (its bottom 1rem above the viewport's bottom, phase 1 D14); the page scrolls only to the "About your position" section below it (D22). `dist/map/index.html` stays under 50 KB gzip (D17); the phase 1 checks still pass.

## 2. Baseline

Verified against main @ 92fed17 on 2026-12-19.

## 3. Current state

- Map page: `src/components/MapPage.astro` builds the page data at build time (`src/components/MapPage.astro:60`) and embeds it as JSON (`src/components/MapPage.astro:135`). MapLibre UI strings are passed as the map's `locale` option (`src/components/MapPage.astro:67`); the near-me strings travel in the page data (`locate`, PR 1).
- Legend (phase 1 D20): one item per category, shape, name as a link to its gallery, place count (`src/components/MapPage.astro:89`–`src/components/MapPage.astro:100`). The gallery links appear 6 times in the file: legend, fallback and noscript copy (Evidence log).
- Map client: `src/lib/site-map-client.ts`. One clustered GeoJSON source per category (`src/lib/site-map-client.ts:96`, `src/lib/site-map-client.ts:97`), created once and never updated: the two `setData` calls are on the position source of near me (Evidence log). Two controls: the zoom buttons (`src/lib/site-map-client.ts:513`) and the near-me button, added by `addNearMe` (`src/lib/site-map-client.ts:348`). Clicks act on the topmost feature among four layers (`src/lib/site-map-client.ts:54`, `src/lib/site-map-client.ts:215`); popups are built by `popupContent` (`src/lib/site-map-client.ts:175`); test attributes by `report` (`src/lib/site-map-client.ts:273`).
- The map page reads no URL parameter (`location.search` / `searchParams` count 0 in the map files, Evidence log), and no code uses `show=` (Evidence log).
- Near me (PR 1, #174): `addNearMe` (`src/lib/site-map-client.ts:348`) watches the position with `navigator.geolocation.watchPosition` (`src/lib/site-map-client.ts:462`), frames once on the 3 nearest pins of both categories (`shownPins`, D15), writes the message, and sets `data-locate` and `data-dot` on the map section for the checks. The "About your position" section follows the map in `src/components/MapPage.astro`.
- Gallery filter chip: `src/components/FilterIndicator.astro`, a white chip (`--main-color`, dark text, 4 px corners) whose ✕ is the `#close` symbol of `src/components/Symbols.astro:6`; filled by the gallery's script, which shows it only for the artist filter (`src/components/Gallery.astro:251`). The search text has its own field with a clear button (`src/components/SearchBar.astro`). The map page has no `#close` symbol. Gallery strings: "No photos match." / « Aucune photo ne correspond. » and "Clear filters" / « Effacer les filtres » (`src/i18n/ui.ts:47`, `src/i18n/ui.ts:48`, `src/i18n/ui.ts:165`, `src/i18n/ui.ts:166`).
- Popup titles are pluralised at build time with `artistMap.pin.one` / `artistMap.pin.other` (`src/i18n/ui.ts:95`, `src/i18n/ui.ts:96`, used at `src/components/MapPage.astro:46`).
- The map's height is computed from the legend and header sizes (`src/components/MapPage.astro:154`): anything added in the legend row keeps the page from scrolling; anything added elsewhere above the map makes it scroll.
- Gallery filters (street art only, search plan D11, `src/components/Gallery.astro:13`): text search matches when every normalised word of the query is a substring of the photo's haystack (`tokenize`, `matches`, `buildHaystack` at `src/lib/gallery-search.mjs:34`, `src/lib/gallery-search.mjs:45`, `src/lib/gallery-search.mjs:71`). The haystack is built once, in `src/components/Gallery.astro:52`. The artist filter reads `?artist=`: an artist page slug first, else the tags whose normalised name equals the parameter (`src/components/Gallery.astro:180`). The URL is rewritten with `replaceState` (`src/components/Gallery.astro:165`).
- Language switcher: carries `artist` and `q` only (`src/components/LanguageSwitcher.astro:42`).
- Privacy paragraph: `about.privacy` in both locales (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:144`), rendered by `src/components/AboutPage.astro:34`. It names the Inter font and the map tiles as the only third-party requests, and holds the near-me sentence of D21 since PR 1.
- Changelog: one line per change in `about.changelog.2026-12` (`src/i18n/ui.ts:30`).
- Browser check: `scripts/check-map.mjs` tests 390, 768, 1200 and 1440 px (`scripts/check-map.mjs:40`), with the tile host blocked for the fallback (`scripts/check-map.mjs:456`). Since PR 1 it also tests near me (Nantes, a 100 m move, Berlin, refusal, no position) at 390 × 800 and 1440 × 900, the map's bottom 1rem above the viewport with only the section below, and the 50 KB gzip limit.
- Page size: `dist/map/index.html` is 21,335 bytes gzip and `dist/fr/map/index.html` 21,540 (printed by `check-map.mjs` on the PR 1 build, 3590350, same site code as the baseline); 20,751 before PR 1. Filter data measured by the reviewer with one-off scripts (not in the Evidence log): haystack and tag of the 436 street-art photos 3,292 bytes gzip as `{h, t}` objects (3,236 as `[h, t]` arrays); with photo ids 4,618 bytes gzip; the tag → artist slug map (`getArtistLinksByTag`, `src/components/Gallery.astro:22`) 2,470 bytes gzip. About 7 KB gzip in all.

External facts (checked 2026-12-19, not repo evidence):

- maplibre-gl 6.22 ships `GeolocateControl`. The review's probe (MapLibre 6.22, Playwright, 127.0.0.1) showed that with `trackUserLocation: true` it re-centres the map at zoom 15 on every position update (`zoomToUserAccuracy` defaults to true), so a framing made after the first position is lost on the next update; that a drag moves it to a background state where the second press re-centres and only the third stops; that a refusal disables its button with the label "Location not available"; and that with a refusal remembered by the browser the button is disabled from load with no event. Hence D5: an own button and dot layer.
- The DOM Geolocation API: `navigator.geolocation.watchPosition()` and `clearWatch()` (TypeScript `lib.dom.d.ts`, `clearWatch` at line 12488). In Chromium emulation, each change of position while watching first emits an error with code 2 (review probe).
- Playwright 1.65 has `context.grantPermissions(['geolocation'])` (line 10369 of `playwright-core/types/types.d.ts`) and `context.setGeolocation()` (line 10619). With `null`, Chromium calls neither callback of `watchPosition`: the "no position" message comes from the client's 20 s timeout (measured in the PR 1 check: 20.1 s).
- `127.0.0.1`, where the checks serve `dist/`, is a secure context: `isSecureContext` is true and positions arrive once the permission is granted (review probe). The live site is served over HTTPS.
- The map tiles are requested per area (`https://tiles.openfreemap.org/planet/…/{z}/{x}/{y}.pbf`): once the map shows the visitor's surroundings, the tile server sees that area.

## 4. Open questions

None. Q1 (D21, every visible string) answered by Romu in chat on 2026-12-19 ("yes, go").

Answered: Q1–Q9 of revision 1 (Romu, chat 2026-12-19, see revision 2). After the review, Romu chose on a rendered mockup (chat 2026-12-19, "go"): the map stays put while the dot moves, the gallery's white chip for filters (D5, D6, D14, D19). Then, on a comparison of three placements, one line on the map and the longer texts in a section below the map (chat 2026-12-19, "agree with 2"; D7, D22). A rendered mockup of the toggle is approved by Romu before PR 2 starts (D8).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Phase 2 has three features: near me, a category toggle, filters | Romu — chat Claude 2026-12-19 ("I vote for the 3 ideas") | 2026-12-19 | A subset (near me and toggle first, filters later, as Claude suggested): Romu chose all three |
| 2 | Near me is the first step of a discovery journey: from where I stand, the site suggests the works around me. The journey itself (a list of nearby works, a walking tour) is a later phase | Romu — chat Claude 2026-12-19 ("your guess is correct", "ok for the journey in a later phase") | 2026-12-19 | Journey in phase 2: Romu put it in a later phase |
| 3 | PR order: near me, toggle, filters, gallery link | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Toggle first (smallest): near me matters most for the journey (D2) |
| 4 | The site never sends or stores the coordinates; they stay in the browser. The map server sees which area is displayed, as with any map. The About privacy paragraph gets the sentence of D21 | Romu — chat Claude 2026-12-19 (Q4 "perfect"; corrected wording after the review, then "go") | 2026-12-19 | "The position is never sent anywhere" (revision 1): wrong, the tile requests reveal the displayed area. No sentence: near me is the first feature that asks for visitor data |
| 5 | Near me is an own button in the map's control group (a target icon, under the zoom buttons) and an own dot layer (blue dot, white outline, accuracy halo), fed by `navigator.geolocation.watchPosition`. The dot moves with every position; the map does not move after the first framing (D6). A second press clears the watch and the dot. The button stays active in every state | Romu — chat Claude 2026-12-19 ("go", after the rendered mockup) (option 2a of the mockup) | 2026-12-19 | MapLibre's `GeolocateControl` (revision 2): re-centres on every update, needs a third press after a drag, disables its button after a refusal (review probe). The map following the visitor like a GPS (option 2b): the photos around them leave the screen |
| 6 | After the first position, the map frames once the position and the 3 nearest pins among those shown, whatever the distance (padding keeps them clear of the controls and the message). On refusal or no position before a first position: a message, the map does not move. After a first position, errors (code 2, 3) are ignored: the last dot stays | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Centre on the position only: far from the pins the map is empty. "Nothing within X km": a dead end for discovery |
| 7 | One-line message over the bottom of the map, above the attribution, in a polite live region: the distance to the nearest photo (metres under 1 km, km with one decimal above, the locale's number format), "Location not available" or "No photo shown on the map", with a link "About your position ↓" to the section of D22. No accordion. Wording in D21 | Romu — chat Claude 2026-12-19 ("agree with 2", option 2 of the rendered comparison) | 2026-12-19 | Accordion on the map (revision 3): opened, the text covers the bottom of the map and the dot. Everything below the map: the map loses about 60 px on the first press, and about 170 px with the text open |
| 8 | Toggle: in each legend item, the shape and the count become a toggle button (`aria-pressed`, label "Show street art" / « Afficher le street art »); the name stays a link to its gallery (phase 1 D20 keyboard path) | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | The whole item as a toggle: the gallery links would go. Separate checkboxes above the legend: one more row of height on phones |
| 9 | At least one category stays shown: the toggle of the last shown category is disabled | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Allow an empty map: nothing to see, and near me has no pin to frame |
| 10 | `?show=streetart` or `?show=fonts` when one category is hidden, no parameter when both are shown; written with `replaceState`; the language switcher carries `show` | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Toggle not in the URL: a link cannot open the fonts-only map |
| 11 | Filters `?q=` and `?artist=` on the map, with the gallery's rules: the same `tokenize`, `matches` and `buildHaystack`, the same artist resolution (slug first, then normalised tag). Street art only, as in the gallery (search plan D11). The haystack and tag of each street-art photo are added to the page data (about 7 KB gzip with photo ids and the tag → slug map, Current state) | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Rules of its own on the map: a link from the gallery would show different photos |
| 12 | While a filter is on, fonts are hidden and the fonts toggle is disabled; clearing the filter restores the previous toggle state | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Keep fonts shown: they do not match "Ador" or "2023" by the gallery's rules, so they would look like results |
| 13 | Pins are not regrouped: a pin is shown when at least one of its photos matches; its popup and its count list only matching photos; bubbles count shown pins | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Regroup the matching photos at run time: `buildPins` would run in the browser for little gain, since pins are 15 m groups |
| 14 | No search field on the map in phase 2. Filters arrive by URL; the street-art gallery gets a "See on the map" link that carries its `q` and `artist`; the active filters show in the legend row as the gallery's white filter chip, one chip per filter ("Artist: Ador", "Search: nantes 2023"), each ✕ clearing its own filter; no "About <name> →" link on the map. The chip's style and the `#close` symbol are shared with the gallery, not copied | Romu — chat Claude 2026-12-19 (Q8 "ok"; white chip after the mockup, "go") | 2026-12-19 | Search field above the map: takes height from the map (phase 1 D14). Filters only by hand-written URL: nobody would find them. A yellow chip (first mockup): the site's chips are white |
| 15 | Near me frames and measures among the pins currently shown (toggle and filters applied) | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | All pins: "nearest photo" would point at a hidden category |
| 16 | One changelog line per feature PR (PR 1, PR 2, PR 3) | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | One line at the end: the site would change for weeks without a line |
| 17 | `check-map.mjs` fails when `dist/map/index.html` or `dist/fr/map/index.html` exceeds 50 KB gzip (phase 1 limit, `docs/map-plan.md:134`). Added in PR 1 | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Checked by hand: every ingest adds rows, and PR 3 adds about 7 KB |
| 18 | Out of phase 2: the discovery journey (D2), a home page map button, keyboard navigation between pins, a search field on the map (D14) | Romu — chat Claude 2026-12-19 (answer to Q1–Q9: "ok" to each, "perfect" for Q4) | 2026-12-19 | Each is a later topic of its own |
| 19 | A filtered map opens framed on the matching pins (same padding as the opening view, at most zoom 15) | Romu — chat Claude 2026-12-19 ("go", after the rendered mockup) (mockup row 3) | 2026-12-19 | Keep the whole-site frame: 11 Ador places in Nantes would be one bubble |
| 20 | Edge cases: a filter with no match shows "No photos match." and a "Clear filters" button over the map (the gallery's strings); an unknown `?artist=` is ignored, as in the gallery; while a filter is on, `?show=` is ignored and kept in the URL; near me with no shown pin shows "No photo shown on the map" | Romu — chat Claude 2026-12-19 ("go", after the rendered mockup) (mockup row 3, no-match panel) | 2026-12-19 | An empty map with no message: looks broken |
| 21 | Visible strings (EN / FR): button label "Find my location" / « Me localiser »; "Nearest photo: {distance}" / « Photo la plus proche : {distance} »; "Location not available" / « Position indisponible »; "No photo shown on the map" / « Aucune photo affichée sur la carte »; link "About your position ↓" / « À propos de votre position ↓ » and section heading "About your position" / « À propos de votre position »; how-to "If you refused location: to use it, allow location for this site in your browser settings, then press the button again." / « Si vous avez refusé la localisation : pour l'utiliser, autorisez-la pour ce site dans les réglages du navigateur, puis appuyez de nouveau sur le bouton. »; privacy "The map's "Find my location" button uses your position only in your browser: the site never sends or stores it. The map server sees which area is displayed, as with any map." / « Le bouton « Me localiser » de la carte utilise votre position uniquement dans votre navigateur : le site ne l'envoie ni ne l'enregistre. Le serveur de cartes voit quelle zone est affichée, comme pour toute carte. »; toggles "Show street art" / « Afficher le street art », "Show fonts" / « Afficher la typo »; chips "Artist: {name}" / « Artiste : {name} », "Search: {text}" / « Recherche : {text} »; link "See on the map" / « Voir sur la carte »; changelog "Added "Find my location" on the map" / « Ajout de « Me localiser » sur la carte », "Added street art and fonts toggles on the map" / « Ajout du choix street art / typo sur la carte », "Added filters on the map, from the street art gallery" / « Ajout des filtres sur la carte, depuis la galerie street art » | Romu — chat Claude 2026-12-19 ("yes, go", on the full EN/FR table and its revision 4 changes) | 2026-12-19 | MapLibre's built-in English strings: not translated |
| 22 | An "About your position" section below the map, rendered at build time (no JavaScript needed): a heading, the how-to sentence for a refused location, the privacy sentence. The map keeps the full first screen; the page scrolls below it to this section, by exception to phase 1 D14 ("the page does not scroll"). On a phone, the visitor goes back up by swiping on the section or the legend (a finger on the map moves the map) | Romu — chat Claude 2026-12-19 ("agree with 2") | 2026-12-19 | Keep the page from scrolling (phase 1 D14): the texts would cover the map or shrink it |

## 6. Out of scope

- The discovery journey: list of nearby works, walking tour (D2, D18).
- Home page map button; keyboard navigation between pins; search field on the map (D14, D18).
- Filters for fonts (the font gallery has none in the URL).
- Phase 1 review notes on short screens and the font-swap shift (`docs/map-plan.md`, Risks).

## 7. PR breakdown

**PR 1 — Near me.** Done: PR #174.
Files: `src/lib/site-map-client.ts` (button in the control group, `watchPosition`, dot and halo layers, framing once on the 3 nearest shown pins, message, error handling per D6), `src/components/MapPage.astro` (message over the map, the "About your position" section below it, strings passed to the client), `src/i18n/ui.ts` (EN + FR: D21 near-me strings, privacy sentence, changelog line), `scripts/check-map.mjs`, `scripts/smoke-i18n.mjs` (About marker for the privacy sentence).
Check (`check-map.mjs`, permission granted, 390 and 1440 px): position in Nantes → after the click, the 3 nearest pins (computed from the page data) are inside the view and the message names a distance under 1 km; then `setGeolocation` 100 m away → the dot moves, zoom and centre unchanged, the 3 pins still in view, no message change to an error; position in Berlin → distance in km, the 3 nearest pins in view; a second press removes the dot. Permission not granted, and `setGeolocation(null)` before a first position → "Location not available", zoom and centre unchanged, button enabled; a click on "About your position ↓" scrolls the section into view. No request URL contains the emulated coordinates. At 390 × 800 and 1440 × 900 the map's bottom is 1rem above the viewport's bottom before any scroll, and the only content below it is the section (D22); the phase 1 "no vertical scroll" assertion becomes this one. Page-size assertion (D17).
Must not break: every phase 1 assertion of `check-map.mjs`, `check-artist-map.mjs` (shared loader).

**PR 2 — Category toggle.** Starts when Romu has approved a rendered mockup of the toggle (D8).
Files: `src/components/MapPage.astro` (legend buttons), `src/lib/site-map-client.ts` (layer visibility, `?show=`, near me on shown pins), `src/components/LanguageSwitcher.astro` (carry `show`), `src/i18n/ui.ts` (labels, changelog line), `scripts/check-map.mjs`.
Check: a click on the fonts toggle hides the fonts layers (`data-rendered-fonts` 0, `aria-pressed="false"`, URL `?show=streetart`); the street-art toggle is then disabled; `/map/?show=fonts` opens with street art hidden; the language switcher link of `/map/?show=fonts` ends with `?show=fonts`; both toggles work with the keyboard; with fonts hidden and a position in Nantes, near me frames the 3 nearest street-art pins (D15).
Must not break: rendered totals equal data when both are shown; gallery links in the legend; PR 1 checks.

**PR 3 — Filters on the map.**
Files: `src/components/MapPage.astro` (per street-art popup, a parallel array of each photo's haystack and tag, so no ids are needed; the tag → slug map; the plural templates `artistMap.pin.one` / `.other` for the client; the chips in the legend row; the `#close` symbol), `src/components/FilterIndicator.astro` (its chip style made shareable, e.g. a global class), `src/lib/site-map.mjs` + `.d.mts` (pure `filterPins(pins, matchesPhoto)` keeping pins with a match and their matching photos), `src/lib/site-map-client.ts` (read `?q=` and `?artist=`, `setData` on the street-art source, hide fonts, framing per D19, popups of matching photos, D20 cases), `src/i18n/ui.ts` (D21 chip strings, changelog line), `scripts/site-map.test.mjs`, `scripts/check-map.mjs`.
Check: unit tests of `filterPins` (no match, partial pin, whole pin); in the browser, `/map/?artist=<slug of an artist with a page>` renders as many street-art pins as there are pins holding one of that artist's photos, and 0 fonts, with the chip "Artist: <name>"; `/map/?q=<a city>` likewise with "Search: <text>"; the popup of a partial pin lists only matching photos and its title counts them; each chip's ✕ removes its parameter and restores the counts; `?q=zzz` shows "No photos match." and the clear button; `?artist=nobody` shows the full map; the map still fills the first screen at 800 px high; the page stays under 50 KB gzip.
Must not break: `gallery-search.test.mjs` (shared functions unchanged), `check-search.mjs`, the gallery's filter chip.

**PR 4 — Link from the gallery.**
Files: `src/components/Gallery.astro` or `src/components/SearchBar.astro` (the link, updated with the filter state), `src/i18n/ui.ts`, `scripts/check-search.mjs`.
Check: after typing a query or picking an artist in the street-art gallery, the link's href is the map URL with the same `q` and `artist`, in the page's locale; `check-search.mjs` collects the ids of the visible gallery items for that state, opens the link, and asserts that the map's matched photos (from its test attributes) are the same set.
Must not break: `check-search.mjs`, `smoke-i18n.mjs`.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job); PR 3 adds `filterPins` tests.
3. `node scripts/check-map.mjs` → OK, both locales, the four widths, the near-me cases from PR 1, the toggle from PR 2, the filters from PR 3, the size limit (CI: smoke job).
4. `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-map.mjs`, `node scripts/check-search.mjs` → pass (CI: smoke job).
5. `npm run check-plans -- docs/map-phase2-plan.md` → 0 errors (CI on PRs that change the plan).

Not enforced by CI: the walk test on a phone with a real position (Romu), going back up from the section below the map on a phone (D22), the toggle mockup review before PR 2, screenshots in each PR, the remembered-refusal case (Chromium emulation cannot persist a denial between visits; PR 1 covers a refusal within the visit).

## 9. Risks

- **Framing lost or fought** (D5, D6): with an own button, nothing moves the camera after the first framing. Shows as the 3 nearest pins leaving the view after a position update. Mechanism: the PR 1 check moves the emulated position after the framing and asserts zoom, centre and the 3 pins unchanged.
- **Transient errors flash a message** (D6): Chromium emits an error before each emulated move, and phones can time out mid-walk. Mechanism: errors after a first position are ignored (D6); the PR 1 check asserts no error message after the move.
- **Refusal remembered by the browser**: the browser asks once per site. Shows as "Location not available" on every press. Mechanism: the button stays active and the section below the map explains how to allow it again (D5, D7, D22), from PR 1. Not covered by CI (Section 8).
- **Area revealed to the tile server**: once the map shows the visitor's surroundings, OpenFreeMap receives tile requests for that area, with the visitor's IP. Mechanism: stated in the privacy sentence (D4); the coordinates themselves are never in a request (PR 1 check). The browser may use a network location service of its own, outside the site's control.
- **Position sent by mistake**: a future change logs or shares coordinates. Mechanism: the PR 1 check fails if any request URL contains the emulated coordinates.
- **Filter results differ from the gallery**: the map reuses `tokenize`, `matches` and `buildHaystack` (D11), but the artist resolution is reimplemented on the map. Shows as different photos for the same URL. Mechanism: PR 4's check compares the map's matched photos with the gallery's visible items for the same state; move the artist resolution into a shared module if they differ.
- **Page size**: PR 3 adds about 7 KB gzip; every ingest adds rows. Mechanism: the size assertion (D17), from PR 1.
- **New UI pushes the map down**: the message and chips must not shorten the map. Mechanism: message over the map, chips in the legend row whose height is measured (`src/components/MapPage.astro:154`), the section below the map; `check-map.mjs` asserts the map's bottom position on the first screen.
- **Visitor stuck below the map on a phone** (D22): after the link, a finger on the map moves the map, not the page. Mechanism: the section and the legend are swipeable; the section is short. Checked by Romu on a phone (Section 8).
- **Tile provider down during CI** (phase 1 risk): the new checks need the live tiles too. Mechanism: none in CI; re-run once the style URL answers.
- **Toggle and legend crowding on phones** (D8): two more buttons, and filter chips, in a row that already wraps at 390 px. Mechanism: mockup approved before PR 2; no-scroll checks at 390 px.

## 10. Evidence log

```evidence
rg -n -i geolocat src scripts → 10
rg -n GeolocateControl src → 1
rg -n 'watchPosition|getCurrentPosition|navigator\.permissions' src scripts → 1
rg -n 'id="close"' src/components → 1
rg -n 'location\.search|searchParams' src/lib/site-map-client.ts src/components/MapPage.astro → 0
rg -n 'show=' src scripts → 0
rg -n 'setData\(' src/lib/site-map-client.ts → 2
rg -n 'addControl\(' src/lib/site-map-client.ts → 2
rg -n 'buildHaystack\(' src → 3
rg -n 'tokenize\(|matches\(' src/components → 3
rg -n 'href=\{(streetartUrl|fontsUrl)\}' src/components/MapPage.astro → 6
rg -n 'about\.privacy' src → 3
rg -n '"map\.' src/i18n/ui.ts → 28
rg -l 'artist=' src → 7
rg --files --glob '*.json' src/content/streetarts → 436
rg --files --glob '*.md' src/content/fonts → 118
```

Excerpts and notes:

- `rg -n 'buildHaystack\(' src`: the definition (`src/lib/gallery-search.mjs:71`), its type (`src/lib/gallery-search.d.mts:4`) and the one caller (`src/components/Gallery.astro:52`).
- `rg -n 'about\.privacy' src`: the two strings (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:144`) and the About page (`src/components/AboutPage.astro:35`).
- `rg -n '"map\.' src/i18n/ui.ts`: the 6 map keys of phase 1 and the 8 `map.locate*` keys of PR 1, in each locale; none for the toggle or filters.
- Near me (PR 1): `rg -n -i geolocat src scripts` → 10: 5 in `scripts/check-map.mjs` (permission and emulated positions), 5 in `src/lib/site-map-client.ts` (the D5 comment naming `GeolocateControl`, `clearWatch`, the `GeolocationPosition` type, the feature test, `watchPosition`). `rg -n GeolocateControl src` → 1: that comment, no use. `watchPosition` → 1 (`src/lib/site-map-client.ts:462`). `setData(` → 2, both on the position source. `addControl(` → 2: the near-me button and the zoom buttons.
- `rg -l 'artist=' src`: the artist pages, the gallery, the street-art page, the artist map, the language switcher and `src/lib/artists.ts`; none in the map page files.
