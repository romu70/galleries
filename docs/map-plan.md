# Implementation plan — Map of every photo (phase 1)

Status: done (PR #169)

Revision 6 (2026-12-19): answers to the `plan-review` findings (AGENTS.md rule 7), after PR 4 was merged. Re-baselined on main @ 4b407c5, the code as built: every line reference was re-checked there, and the loading code is described in `src/lib/map-loader.ts`, where PR 2 moved it. Acceptance criterion and D8 text now match D20 (visible legend instead of a screen-reader-only summary); place names removed from Out of scope (D7 shows them); Risks updated with the measured page size and the CI dependency on OpenFreeMap. Risks also record two departures from D14 measured by the review (short screens, font swap). No decision changes. Each finding is answered in the PR of this revision (AGENTS.md rule 7).
Revision 5 (2026-12-18, PR 4): PR 3 implemented and merged with the changelog line in PR #168 (two commits in one PR: the map commit was pushed to the branch before #168 was merged). Re-baselined on main @ d80a578. Inventories now describe main with PR 3: two map routes, two `/map` references (menu, smoke test), the menu's five locale links and six `<a href=`, eight `nav.` labels; the clustering and map-library inventories skip the files this plan adds, so they still show the code outside it. Line references describe main @ d80a578. Romu confirmed D20, D21 and D22 in chat (2026-12-18). Measured in PR 4: `dist/map/index.html` with the popup data is 143 KB, 20.7 KB gzip, under the 50 KB limit of section 9; the check clicks a lone pin of each category at 1440 px (on a 390 px phone, every font pin can be inside a bubble at the opening view).
Revision 4 (2026-12-18, PR 3): PR 2 implemented (PR #166). Romu answered Q1–Q7 in chat after seeing rendered previews: fonts in lilac `#c39bf5` (D5), place name shown in the popup (D7), D14–D17 accepted, changelog line accepted after a line on the design system rework (PR #168, D19). D18 accepted (stated as the default, no objection). Re-baselined on main @ ab311e9: PR #167 added 4 street-art photos, 436 entries, 435 located, 226 street-art pins (fonts unchanged, 107). New D20 (visible legend), D21 (About privacy paragraph) and D22 (bubbles of the two categories drawn apart), PROPOSED and shown in the PR 3 screenshots. Line references describe main before PR 3.
Revision 3 (2026-12-18, PR 2): PR 1 implemented (PR #165). Re-baselined on main @ 0ee1755 (AGENTS.md rule 5). The map-library and `buildPins` inventories skip the files this plan adds (`src/lib/site-map*`, `src/lib/map-loader.ts`), so they still describe the code before it; `src/lib/site-map.mjs` is the third caller of `buildPins`. Line references describe main before PR 2, which moves the loading code of `src/lib/artist-map-client.ts` into `src/lib/map-loader.ts`. No decision changes.
Revision 2 (2026-12-18, PR 1): re-baselined on main @ f8fc19c (AGENTS.md rule 5). PR #163 added one street-art photo (`2026-07-24-14`, Sète): 432 entries, 431 located. It joins the pin of `2026-07-24-13`, so the pin counts are unchanged (225 street art, 18 walls; 107 fonts). No code line moved, no decision changes. PR 1 change: the real-content test asserts invariants instead of fixed counts (a fixed count would fail the next ingest PR that adds a pin); the counts come from `node scripts/site-map-counts.mjs`.
Revision 1 (2026-12-18): initial plan, from the chat with Romu on 2026-12-17 and 2026-12-18.

## 1. Goal

A new page, `/map/` (and `/fr/map/`), shows every located photo of the site on one map, for street-art hunters and for people browsing. Street art and fonts are told apart by colour and by shape: street art is a circle, fonts a diamond. A street-art wall is one pin; photos without a wall are grouped by place, with the 15 m rule the artist map already uses. Pins of one category that overlap at low zoom are grouped into a bubble of the same shape and colour, with a count. Tapping a pin lists its photos, each a link to the photo's own page.

Acceptance criteria (checked on `dist/` in Chromium, both locales; the PR that makes each one testable is in brackets):

- [PR 1] For the content at the baseline, `node scripts/site-map-counts.mjs` gives 226 street-art pins (18 of them walls) and 107 font pins. A font and a street-art photo never share a pin, whatever the distance (D3).
- [PR 2] The artist map is unchanged: `scripts/check-artist-map.mjs` passes without edits.
- [PR 3] The menu of each page has a "Map" link ("Carte" in French) to the map page of the same locale (D17).
- [PR 3] `/map/` and `/fr/map/` show the map, framed on the pins of both categories (D15). Street-art pins are circles in `#f5c24c`, font pins diamonds in lilac `#c39bf5` (D4, D5). A visible legend names both, with their number of places, each name a link to its gallery (D20).
- [PR 3] At the opening view, for each category, the unclustered pins plus the counts of its bubbles equal the number of pins of that category in the page data: no pin is lost (D6).
- [PR 3] Clicking or tapping a bubble zooms in on it; a bubble never mixes the two categories (D6).
- [PR 3] The page has an accessible name, and the visible legend (D20) gives the number of places per category and links to the two galleries, the keyboard path (D8).
- [PR 3] Nothing scrolls horizontally at 390, 768, 1200 and 1440 px.
- [PR 3] If the map cannot start (style unreachable, no WebGL), the page shows a message and links to the two galleries instead of an empty box (D16).
- [PR 4] Clicking or tapping a pin opens a popup listing the pin's photos, newest first: thumbnail and date, each a link to `/streetart/<id>/` or `/fonts/<id>/` in the page's locale, and every linked page exists in `dist/` (D7). Escape closes the popup.

## 2. Baseline

Verified against main @ 4b407c5 on 2026-12-19.

## 3. Current state

- Map page: added by PR 3, `src/pages/map.astro` and `src/pages/fr/map.astro` (`rg --files src/pages --glob '*map*'` → 2); `/map` is referenced by the menu (`src/components/Menu.astro:16`) and the smoke test (`scripts/smoke-i18n.mjs:87`, `scripts/smoke-i18n.mjs:109` for `/fr/map`, which the Evidence log pattern does not match) (Evidence log). The browser check uses `${prefix}map/` (`scripts/check-map.mjs:97`), also outside the pattern. Before PR 3 both counts were 0.
- Photo position: `geo` is a string (`src/content.config.ts:12`), an OpenStreetMap fragment such as `mlat=47.20491&mlon=-1.55254#map=…`. 435 of 436 street-art entries contain `mlat=`; the one without is `src/content/streetarts/2023-02-19-01.json` (`"geo": "#"`). 118 of 118 font entries contain `mlat=` (Evidence log).
- Walls: street art has an optional `wall` reference (`src/content.config.ts:30`); walls have optional `lat`/`lon` (`src/content.config.ts:49`, `src/content.config.ts:50`). 18 wall files, 18 with `"lon":`, 67 street-art entries reference a wall (Evidence log). Fonts have no wall field (`src/content.config.ts:34`–`src/content.config.ts:37` use the base schema only).
- Pin model: `buildPins(works, walls, { radiusM = 15 })` (`src/lib/artist-map.mjs:79`, radius at `src/lib/artist-map.mjs:5`) puts walled photos on their wall's pin, then groups the other located photos around anchors within 15 m, wall pins first (artist-map plan D1, D18). `parseGeo` reads the `geo` string (`src/lib/artist-map.mjs:15`), `bounds` frames pins (`src/lib/artist-map.mjs:136`). Its callers in `src/` before this plan (`scripts/` also calls it, in tests and count scripts): `src/components/ArtistPage.astro:41` and `hasPins` (`src/lib/artist-map.mjs:127`) (Evidence log); PR 1 added `buildSiteMapPins` (`src/lib/site-map.mjs:15`), which calls it for each category.
- Pin counts for the whole site, computed by running `buildPins` from `src/lib/artist-map.mjs` with Node on the content files (one-off script, not in the Evidence log; PR 1 adds `scripts/site-map-counts.mjs`, which gives the same figures): street art 226 pins, 18 of them on a wall, at most 16 photos on one pin; fonts (no walls) 107 pins, 10 with more than one photo, at most 3. The pins span latitude 40.75 to 48.89 and longitude −2.76 to 14.50 (Napoli to Paris, Brittany to Italy).
- Map stack: `maplibre-gl` 6.22 (`package.json:22`), used by the artist map and by the files this plan adds (Evidence log: 4 files outside them: `package.json`, `src/lib/artist-map-client.ts`, `src/components/ArtistMap.astro`, and a comment in `src/lib/artist-map.mjs`). Since PR 2, `loadMapLibre` (`src/lib/map-loader.ts:39`) loads the library, its worker, its CSS and the OpenFreeMap `dark` style on demand (`src/lib/map-loader.ts:41`–`src/lib/map-loader.ts:49`, style URL at `src/lib/map-loader.ts:20`) and recolours the background layer to `#303030` (`src/lib/map-loader.ts:55`); the artist map and the map page both call it (`src/lib/artist-map-client.ts:48`, `src/lib/site-map-client.ts:320`). The artist map uses `cooperativeGestures` (`src/lib/artist-map-client.ts:62`) and one DOM marker per pin in `#f5c24c` (`src/lib/artist-map-client.ts:76`).
- No clustering code outside the files this plan adds: `rg -n -i 'cluster' src --glob '!src/lib/site-map-client.ts'` → 0 (Evidence log).
- Artist-map popup thumbnails: `getImage` at 160 px, WebP (`src/components/ArtistMap.astro:62`). Build-time data reaches the page script as `<script type="application/json">` (`src/components/ArtistMap.astro:80`, `src/components/Gallery.astro:46`).
- Photo pages: one page per photo, routes from `getPhotoStaticPaths` (`src/lib/photos.ts:27`), files `src/pages/streetart/[id].astro`, `src/pages/fonts/[id].astro` and their `src/pages/fr/` copies.
- Menu: home icon, Street Art, Fonts, Map (added by PR 3), About, GitHub (`src/components/Menu.astro:11`–`src/components/Menu.astro:20`); four locale links with `getRelativeLocaleUrl` before PR 3, five with the map link (Evidence log). Labels in `src/i18n/ui.ts:5`–`src/i18n/ui.ts:8` and `src/i18n/ui.ts:115`–`src/i18n/ui.ts:118`. Between 768 and 1023 px the menu keeps room for the language switcher (`src/components/Menu.astro:89`–`src/components/Menu.astro:95`).
- Smoke test routes include `/about` and `/fr/` with expected strings (`scripts/smoke-i18n.mjs:85`, `scripts/smoke-i18n.mjs:97`).
- CI: build (`.github/workflows/pr-checks.yml:34`), `test:scripts` (`.github/workflows/pr-checks.yml:50`), Chromium checks incl. `check-artist-map.mjs`, `check-map.mjs` (added by PR 3) and `check-photo-pages.mjs` (`.github/workflows/pr-checks.yml:78`, `.github/workflows/pr-checks.yml:81`, `.github/workflows/pr-checks.yml:85`).

External facts (checked 2026-12-18, not repo evidence):

- maplibre-gl 6.22.0 (`node_modules/maplibre-gl/dist/maplibre-gl.d.ts` after `npm ci`): GeoJSON sources accept `cluster`, `clusterRadius`, `clusterMaxZoom` and `clusterProperties`; the source has `getClusterExpansionZoom(clusterId)` and `getClusterLeaves()`; the map has `addImage(id, image)` for runtime icons.
- The OpenFreeMap `dark` style (https://tiles.openfreemap.org/styles/dark) declares glyphs at `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf`; its only text font is `Noto Sans Regular`.
- Contrast against the page colour `#303030`, computed with the WCAG relative-luminance formula: `#f5c24c` 7.98:1, `#c39bf5` 5.86:1 (`#5ec8f2` 6.93:1 and `#6fe3a5` 8.30:1 were the other options shown to Romu).

## 4. Open questions

None. Q1 → D5, Q2 → D15, Q3 → D14, Q4 → D17, Q5 → D7, Q6 → D16, Q7 → D19 (answered by Romu, chat 2026-12-18). D20 and D21, proposed with PR 3, and D22 confirmed by Romu (chat 2026-12-18).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | One map for the whole site, both categories, on a page of its own: `/map/` and `/fr/map/`, linked from the menu. For street-art hunters and people browsing | Romu — chat Claude 2026-12-18 | 2026-12-18 | Map view inside each gallery, following its filters: Romu chose one map with both categories. Two map pages: same reason |
| 2 | Street-art pins: `buildPins` as on the artist map: one pin per wall, at the wall's coordinates; photos without a wall join a wall within 15 m, else group around anchors within 15 m (artist-map plan D1, D18) | Romu — chat Claude 2026-12-18 | 2026-12-18 | One pin per photo without a wall: 381 street-art pins instead of 225, many stacked on the same spot |
| 3 | Fonts: the same 15 m rule, with no walls. Fonts and street art are grouped separately and never share a pin | Romu — chat Claude 2026-12-18 | 2026-12-18 | One pin per font photo: 118 instead of 107, stacked. Mixed pins: a pin could no longer have one colour and one shape |
| 4 | Each category has its own colour and its own shape: street art a circle in `#f5c24c` (the artist map's colour), fonts a diamond | Romu — chat Claude 2026-12-18 | 2026-12-18 | Colour alone: harder for colour-blind visitors |
| 5 | Fonts colour lilac `#c39bf5`, both shapes with a dark outline `#111111` | Romu — chat Claude 2026-12-18 (chose B among three rendered options) | 2026-12-18 | Light blue `#5ec8f2`, mint `#6fe3a5`: shown on the real map, not chosen |
| 6 | Pins are grouped into bubbles at low zoom, one clustered source per category, so a bubble keeps its category's shape and colour and shows a count. Clicking a bubble zooms to its expansion zoom | Romu — chat Claude 2026-12-18 | 2026-12-18 | No grouping (artist-map D17): about 330 pins, half in Nantes, unreadable at city zoom. One mixed source: a bubble mixing both categories has no shape or colour |
| 7 | Popup: the pin's photos newest first, thumbnail and date, each a link to its photo page in the page's locale; title "3 photos", then the place name (the newest photo's `place`) | Romu — chat Claude 2026-12-18 | 2026-12-18 | No place name (artist-map D12): Romu chose to show it after seeing both versions. Link to the gallery filtered on an artist (artist map): fonts have no artist, and photo pages exist now |
| 8 | Pins are drawn by the map (WebGL layers), not as DOM markers, so they are not keyboard-focusable. The galleries stay the keyboard path; the page links to both galleries (as written on 2026-12-18: a screen-reader-only summary; amended by D20: the visible legend carries the links) | Romu — chat Claude 2026-12-18 | 2026-12-18 | One focusable DOM marker per pin: about 330 tab stops, and DOM markers cannot form bubbles without extra code |
| 9 | Exact positions, no blurring of any area | Romu — chat Claude 2026-12-18 | 2026-12-18 | Rounded positions for some areas or for fonts: Romu has no privacy concern |
| 10 | Phase 1 is only this: no "near me", no category toggle, no filters | Romu — chat Claude 2026-12-18 | 2026-12-18 | Geolocation: asks for the visitor's position. Filters: later phase |
| 11 | Same map stack as the artist map: maplibre-gl, OpenFreeMap `dark` style recoloured to `#303030`, library and worker loaded with dynamic `import()` | Repo convention — `docs/artist-map-plan.md` decisions 2 and 8 | 2026-12-18 | Second map library: two stacks to maintain |
| 12 | Pins and their photos computed at build time and embedded in the page as `<script type="application/json">` | Repo convention — `src/components/ArtistMap.astro` | 2026-12-18 | Separate GeoJSON file fetched at load: one more request for data the page always needs |
| 13 | Data shaping (pins per category, GeoJSON features, bounds) in a pure module, `src/lib/site-map.mjs`, tested in `test:scripts` | Repo convention — `src/lib/artist-map.mjs` | 2026-12-18 | Logic in the page script: untestable without a browser |
| 14 | The map fills the viewport below the header; the page does not scroll, so `cooperativeGestures` is off. Height in CSS, so nothing moves when the map loads | Romu — chat Claude 2026-12-18 | 2026-12-18 | Fixed-height box in a scrolling page: two-finger gestures needed on phone, less map on screen |
| 15 | Opening view framed on the pins of both categories, with padding | Romu — chat Claude 2026-12-18 | 2026-12-18 | Open on Nantes: hides that the site covers other cities; a visitor from Napoli starts far away |
| 16 | If the style cannot load or the map cannot start (no WebGL), the map area is replaced by a short message and links to the two galleries. Single tile errors are ignored (artist-map D15) | Romu — chat Claude 2026-12-18 | 2026-12-18 | Hide the area (artist map): on this page that leaves an empty page |
| 17 | Menu link "Map" / "Carte", after Fonts, before About | Romu — chat Claude 2026-12-18 | 2026-12-18 | Home page button: Romu asked for the menu; can come later |
| 18 | For the CI check, the map area writes on each `idle` event: per category the number of rendered pins plus the sum of bubble counts, the current zoom, the screen position of one bubble (PR 3) and of one unclustered pin per category (PR 4), as `data-` attributes | Romu — chat Claude 2026-12-18 (stated as the default, no objection) | 2026-12-18 | A global `window` handle to the map: exposes the whole map API on the live site. Pixel probing of the canvas: fragile |
| 19 | One line in the About page changelog: "Added a map of all photos" / its French text | Romu — chat Claude 2026-12-18 | 2026-12-18 | No mention: the changelog lists the earlier features |
| 20 | A legend row above the map: a circle "Street art · 226 places" and a diamond "Fonts · 107 places", each name a link to its gallery. It is the visible form of the D8 summary, so its links can take keyboard focus | Romu — chat Claude 2026-12-18 ("perfect") | 2026-12-18 | Screen-reader-only summary with links (D8 as written): a keyboard user would tab onto invisible links. No legend: nothing tells a visitor what the circle and the diamond mean |
| 21 | The About page's privacy paragraph names the map page as a second place that loads OpenFreeMap tiles | Romu — chat Claude 2026-12-18 | 2026-12-18 | Leave it: the paragraph would say tiles load only on artist pages, which becomes false |
| 22 | Below zoom 16 (while bubbles exist), bubbles and pins are drawn 18 px apart, street art to the left and fonts to the right, and street-art counts are drawn above every other layer. From zoom 16, pins are at their exact position | Romu — chat Claude 2026-12-18 | 2026-12-18 | Same position for both: in towns with both categories (Nantes, Paris, Marseille, Napoli) the fonts bubble hid the street-art count (seen on the PR 3 screenshots). Offsetting pins too: positions off by a few metres at street zoom |

## 6. Out of scope

- "Near me" / geolocation, a category toggle, search or artist filters on the map (D10).
- Map view inside the galleries; home page button (D17).
- Keyboard navigation between pins (D8).
- Artist names or the wall timeline in the popup (the photo page shows them). The place name is shown (D7).
- Fixing the street-art photo without position (`2023-02-19-01`), and grouping photos onto walls (gallery-walls skill).
- Changes to the artist map, other than moving its loading code into a shared module (PR 2).

## 7. PR breakdown

**PR 1 — Map data model (no visible change).**
Files: new `src/lib/site-map.mjs`, `src/lib/site-map.d.mts` and `scripts/site-map-counts.mjs` (as `src/lib/artist-map.d.mts`): `buildSiteMapPins({ streetarts, fonts, walls })` → `{ streetart: Pin[], fonts: Pin[] }`, street art through `buildPins(streetarts, walls)`, fonts through `buildPins(fonts, [])` (D2, D3); `toFeatureCollection(pins)` → GeoJSON points in `[lon, lat]` order, `properties: { pin: <index>, photos: <count> }`; `siteBounds(pins…)` over both categories. New `scripts/site-map.test.mjs`, added to `test:scripts` in `package.json`.
Check: `npm run test:scripts` green. Tests: a font photo 5 m from a street-art photo stays on a font pin (D3); a font photo 5 m from a wall is not put on the wall (D3); street-art output equals `buildPins` output; unlocated photos left out; one feature per pin, coordinates `[lon, lat]`; bounds cover both categories; empty input → no pins, bounds `null`. Two tests read the real content files and assert invariants: each located photo is on exactly one pin of its category, and there is one street-art pin per wall with coordinates that has photos, none for fonts. The figures of section 3 come from the new `scripts/site-map-counts.mjs`, not from a test, so an ingest that adds photos does not fail CI.
Must not break: build, `scripts/artist-map.test.mjs`.

**PR 2 — Shared map loader (no visible change).**
Files: new `src/lib/map-loader.ts`, with the code now in `src/lib/artist-map-client.ts` that loads maplibre-gl, its worker (`?worker&url`), its CSS (`?url` then `<link>`), fetches the style and recolours the background (D11); `panToFit` moves there too. `src/lib/artist-map-client.ts` uses it.
Check: `npm run build`; `node scripts/check-artist-map.mjs` passes unchanged (D11).
Must not break: artist map lazy loading (no request before scroll), keyboard popups.

**PR 3 — Map page with pins and bubbles.**
Files: new `src/pages/map.astro`, `src/pages/fr/map.astro`, `src/components/MapPage.astro`, `src/lib/site-map-client.ts`; About privacy paragraph (D21); `src/components/Menu.astro` (link, D17); `src/i18n/ui.ts` (en + fr: menu label, page title, map accessible name, summary per category with plural forms, fallback message, changelog line); About page changelog (D19); `scripts/smoke-i18n.mjs` (`/map` and `/fr/map` entries).
Build time: `buildSiteMapPins`, thumbnails with `getImage` at 160 px WebP as the artist map, photo page URLs with `getRelativeLocaleUrl`, embedded as JSON (D12).
Client: map fills the area below the header (D14), framed with `siteBounds` (D15). Two GeoJSON sources with `cluster: true`. Street art: circle layer for pins, larger circle plus count for bubbles. Fonts: a diamond drawn on a canvas and added with `addImage`, used by a symbol layer for pins and, larger with a count, for bubbles; counts in `Noto Sans Regular`. Click on a bubble → `getClusterExpansionZoom` then `easeTo` (duration 0 under `prefers-reduced-motion`). Pointer cursor over pins and bubbles. Fallback per D16. Test attributes per D18.
Check: new `scripts/check-map.mjs` (Playwright on `dist/`, both locales, added to `pr-checks.yml` after `check-artist-map.mjs`): menu link to the map page on the home page, a gallery, the About page and a photo page; tile requests made; at the opening view, per category, rendered pins plus bubble counts equal the pin count in the page data (D6); a bubble click increases the zoom; no horizontal scroll at 390, 768, 1200, 1440 px; with the style URL blocked, the fallback message and both gallery links are shown (D16). In the PR: screenshots at 390 and 1440 px (pins, bubbles, menu at 768–1023 px next to the language switcher), build time and `dist/` size before and after, page weight.
Must not break: `smoke-i18n.mjs`, `check-artist-pages.mjs`, `check-artist-map.mjs`, `check-photo-pages.mjs`.

**PR 4 — Popups.**
Files: `src/lib/site-map-client.ts`, `src/components/MapPage.astro` (popup styles, as the artist map's).
Click or tap on a pin → popup: title "n photos", rows newest first with thumbnail and date, each row a link to the photo page (D7). Escape closes it; a popup near the edge pans the map (`panToFit`). Focus moves into the popup when it opens.
Check: `check-map.mjs` clicks the pin position given by D18 for each category, asserts the popup's photo count, that each link starts with `/streetart/` or `/fonts/` (with `/fr/` on the French page) and that each target page exists in `dist/`, and that Escape closes the popup.

## 8. Verification

- `npm run build` → passes (CI: `build` job).
- `npm run test:scripts` → passes, including `scripts/site-map.test.mjs` from PR 1 (CI: `plans` job).
- `node scripts/check-artist-map.mjs` → passes on `dist/` (CI: `smoke` job, from before this plan).
- `node scripts/check-map.mjs` → passes on `dist/` (CI: `smoke` job, from PR 3).
- `node scripts/smoke-i18n.mjs` → passes with the `/map` entries (CI: `smoke` job).
- `npm run check-plans -- docs/map-plan.md` → no errors (CI on plan PRs).
- Not enforced by CI: the no-WebGL fallback (CI blocks the style host only; checked by hand with Chromium `--disable-webgl`), screenshot review by Romu (colours, shapes, menu), phone test, build time and page weight figures written in the PR 3 description.

## 9. Risks

- **Tile provider down or changed** (OpenFreeMap, free and as-is). Shows as a style load failure. Mechanism: fallback message and gallery links (D16), from PR 3. Rollback: remove the menu link (one line in `src/components/Menu.astro`).
- **Tile provider down during CI**: `check-map.mjs` (and `check-artist-map.mjs` before it) needs the live style and tiles, and runs on every PR, photo ingests included. Shows as both checks failing on a PR that does not touch the maps, with the state `failed` or no tile request. Mechanism: none in CI; tell an outage from a regression by opening the style URL (`src/lib/map-loader.ts:20`) and re-running the job once it answers. Not mitigated in phase 1.
- **Glyphs unreachable**: bubble counts need the style's glyph server. Shows as bubbles without numbers; pins and bubbles still render. Mechanism: `check-map.mjs` totals come from the source data, not from the text; screenshot review in PR 3.
- **Build time and output size**: about 550 thumbnails at 160 px. Measured after PR 4: the build log shows `reused cache entry` for the 160 px WebP transforms, which the artist map already made.
- **Page data size**: about 330 pins and 548 photo rows inline. Measured after PR 4: `dist/map/index.html` 143 KB, 20.7 KB gzip (`dist/fr/map/index.html` 20.9 KB gzip). It grows with every ingest and no CI step measures it: checked by hand. If it exceeds 50 KB gzip, move the data to a JSON file fetched at load (reverses D12, needs Romu).
- **Overlapping pins of the two categories** at the same spot: one can hide the other at street zoom. Mechanism: font diamonds drawn above street-art circles, street-art counts above everything (D22); screenshot review in PR 3. From zoom 16, a street-art pin under a font pin at the same spot can be neither seen nor clicked (a click acts on the topmost feature). Accepted for phase 1.
- **Menu crowding** between 768 and 1023 px with a fourth text link next to the language switcher (`src/components/Menu.astro:89`). Mechanism: screenshots at 768 px in PR 3; the `smoke-i18n.mjs` check that the switcher overlaps nothing at 768 and 900 px, and the `check-map.mjs` horizontal-scroll check at 768 px.
- **Keyboard and screen-reader users cannot reach pins** (D8, accepted). Mechanism: the legend's gallery links (D20), from PR 3.
- **Shared loader regression** on the artist map (PR 2). Mechanism: `check-artist-map.mjs` in CI, unchanged.
- **Test attributes on the live page** (D18): visible in the page source only, no behaviour.
- **Short screens and font swap** (departures from D14, measured after PR 4): with the map's `min-height: 18rem`, a landscape phone (844 × 390 px) scrolls the page by 38 px; at 390 px wide, the legend wraps when the web font arrives and moves the map down by 48 px. `check-map.mjs` tests a height of 800 px only. Not fixed in phase 1.

## 10. Evidence log

```evidence
rg --files --glob '*.json' src/content/streetarts → 436
rg -l 'mlat=' src/content/streetarts → 435
rg --files --glob '*.md' src/content/fonts → 118
rg -l 'mlat=' src/content/fonts → 118
rg -l '"wall": "' src/content/streetarts → 67
rg --files src/content/walls → 18
rg -l '"lon":' src/content/walls → 18
rg --files src/pages --glob '*map*' → 2
rg -n '"/map' src scripts → 2
rg -n -i 'cluster' src --glob '!src/lib/site-map-client.ts' → 0
rg -il 'leaflet|maplibre' src package.json --glob '!src/lib/site-map*' --glob '!src/lib/map-loader.ts' --glob '!src/components/MapPage.astro' → 4
rg -n 'new maplibregl.Marker' src → 1
rg -n 'buildPins\(' src --glob '!src/lib/site-map*' → 3
rg -n 'getRelativeLocaleUrl\(locale, "/' src/components/Menu.astro → 5
rg -n '<a href=' src/components/Menu.astro → 6
rg -n 'nav\.' src/i18n/ui.ts → 8
```

Excerpts and notes:

- `rg -n 'buildPins\(' src --glob '!src/lib/site-map*'`: the definition (`src/lib/artist-map.mjs:79`), `hasPins` (`src/lib/artist-map.mjs:127`) and the artist page (`src/components/ArtistPage.astro:41`). 2 real callers.
- Menu, two patterns: by syntax (`getRelativeLocaleUrl(locale, "/`) 5 hits, by intent (`<a href=`) 6 hits. The extra hit is the GitHub link (`src/components/Menu.astro:18`), an external URL.
- `rg -l 'mlat=' src/content/fonts` → 118, equal to the 118 font entries: every font photo is located.
- `rg -n 'nav\.' src/i18n/ui.ts`: 4 English and 4 French labels, `nav.map` included (added by PR 3).
