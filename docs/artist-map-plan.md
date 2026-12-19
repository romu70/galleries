# Implementation plan — Map of an artist's works (artist pages, phase 2)

Status: done (PR #116)

Revision 9 (2026-12-12): PRs 1–3 implemented by PR #116, merged. Revisions 7 and 8 were written during that work and are recorded here, re-baselined on main @ 249a3da (AGENTS.md rule 5): the map-library count is now 4, the artist page and CI line numbers moved, and Current state describes the implemented map. No decision changes.
Revision 8 (2026-12-12, PRs 2 and 3): the two UNVERIFIED external facts checked against maplibre-gl 6.22.0 (section 3). Implementation notes, no decision changes: the lazy-load margin is 100 px and the check runs at 390 × 700 px; the worker ships as `.js` and the CSS is loaded by URL (section 9); markers are added before their popup is set (maplibre-gl bug, section 9); a popup opened near the edge pans the map so it fits; the "See in the gallery" string is added in PR 3, where it is used. Visual values for Romu's review: section height 480 px (400 px below 768 px), marker colour `#f5c24c`.
Revision 7 (2026-12-12, PR 1): Ador's place count recomputed with `buildPins` (D11): 17 pins, not ~18. The "18 places" examples become "17 places". Per-artist figures and the 13 wall/photo disagreements now come from the committed `scripts/artist-map-counts.mjs`. No decision changes.
Revision 6 (2026-12-12): Romu accepted the Q7 proposal: an unwalled photo within 15 m of a wall joins the wall's pin (D18). No open question left.
Revision 5 (2026-12-12): review by Claude, answers by Romu. Grouping defined as anchor-based, no chaining (D1). Pin count and summary come from `buildPins` only (D11). No place names anywhere on the map (D12). Map stays at the bottom of the page, after the bio and link buttons (D13); the "no request before scrolling" check moves to a phone viewport on a long page. Fixed section height, and only style or WebGL failure hides the section (D14, D15). PR 2 may ship pins without popups for a short time (D16). Walls without `lon` fall back to photo GPS. Unit test replaces the "no located photo" fixture. Gesture help texts to be checked per platform. Overlapping pins at low zoom accepted (D17). One new open question: Q7.
Revision 4 (2026-12-12): re-baselined on main @ 15e1aab. PR #114 added positions to 7 early photos: 430 of 431 street-art photos are now located (was 423), Ador 29 of 29 (was 27). No decision changes.
Revision 3 (2026-12-12): Romu answered Q4 (no line) and Q6 (no title) and accepted D4, D5, D6, D8. No open question left. Text summary made screen-reader-only (follows from Q6); the error fallback hides the whole section.
Revision 2 (2026-12-12): Romu accepted the proposals for pins (D1), map stack (D2) and popup link (D3). Q5 closed by D1. Dark style checked (D8).
Revision 1 (2026-12-12): initial plan.

## 1. Goal

At the bottom of each artist page (`/artists/<slug>/`, `/fr/artists/<slug>/`), after the bio and link buttons, a map shows one pin per place where that artist has a photo on the site. Tapping a pin shows what is there. No new content field: positions come from data the site already has (wall coordinates, else the photo's GPS).

Acceptance criteria (checked on `dist/` in Chromium, both locales):

- After the artist header (which holds the bio and link buttons), a map section without title is rendered when the artist has at least one located photo; otherwise no section and no map request (D10, D13).
- The section has a fixed height set in CSS, so the map does not move the page when it loads (D14).
- The map opens framed on the artist's pins (fit bounds, maximum zoom 16 so a single pin is not shown at street level).
- One pin per place (D1, D18). A pin's popup lists the photos taken there, newest first: thumbnail, date and a "See in the gallery" link to `/streetart/?artist=<slug>` (D3). No place name (D12).
- Photos without position are left off the map, with no mention (D9).
- No map library, style or tile request is made before the section is near the viewport (D6). Checked on `/artists/ador/` at 390 px wide, where the section starts below the first screen (D13).
- The page does not trap scrolling: one finger on phone and the plain mouse wheel scroll the page; two fingers / modifier+wheel move the map (D5). Help texts shown in the page's language on Windows/Linux, Mac and touch.
- Pins are reachable with the keyboard; the popup is readable by a screen reader; the map region has an accessible name and a screen-reader-only summary ("17 places" on Ador, no city names — D12). The count is the number of pins from `buildPins` (D11).
- OpenStreetMap / OpenFreeMap attribution visible on the map.
- Lighthouse performance of `/artists/ador/` does not drop by more than 5 points versus main (measured, written in the PR).

## 2. Baseline

Verified against main @ 249a3da5b21f9249366d595fe5fad517f3c1bf4a on 2026-12-12.

## 3. Current state

- Implemented: PRs 1, 2 and 3 of section 7 are on main (PR #116). The lines below describe main after that PR.
- The artist page was designed with this space reserved: the space below the header is kept free for a map in phase 2 (`docs/artist-pages-plan.md:18`, `docs/artist-pages-plan.md:22`, `docs/artist-pages-plan.md:169`). The header holds the eyebrow, name, "based in", figures, bio and link buttons (`src/components/ArtistPage.astro:50`–`src/components/ArtistPage.astro:68`); the map section follows it when the artist has pins (`src/components/ArtistPage.astro:69`). The page has 80 px bottom padding (`src/components/ArtistPage.astro:94`). The layout has no footer: `rg -n footer src/layouts/Page.astro` → 0; the page content is the `<slot />` at `src/layouts/Page.astro:44`.
- Bio length varies: 3 artist files have no `bio` key (`gaets` hidden, `generic`, `obso`; Evidence log). The others range from 363 to 1735 characters, Ador 1189 (computed with a Python one-liner over `src/content/artists/*.json`, not in the Evidence log). On short pages the map section will be in the first screen and load at once; this is expected (D13).
- An artist's photos are computed at build time by `getWorksForArtist` (`src/lib/artists.ts:62`), sorted newest first (`src/lib/artists.ts:70`).
- Photo position: `geo` is a free string (`src/content.config.ts:11`), an OpenStreetMap URL fragment `mlat=<lat>&mlon=<lon>#map=…`, appended to `https://www.openstreetmap.org/?` (`src/components/Detail.astro:15`, `src/components/Location.astro:3`). 430 of 431 street-art entries contain `mlat=`; 1 has `"geo": "#"` (`src/content/streetarts/2023-02-19-01.json`, tag `unknown`). Photos also have a `place` string (e.g. `"Nantes, France"`); not used on the map (D12).
- Wall position: walls have optional `lat`/`lon` (`src/content.config.ts:42`, `src/content.config.ts:43`); the 17 wall files have `lat` and `lon` (Evidence log). 65 photos reference a wall. `buildPins` still handles a wall without coordinates, since both fields are optional.
- Photo GPS and wall coordinates disagree for 13 photos by more than 50 m, up to 519 m (`2024-12-26-02` vs `nantes-w007`; `node scripts/artist-map-counts.mjs`, not in the Evidence log).
- Per-artist figures (same script, not in the Evidence log): 21 artist files, 20 visible (`gaets.json` has `"visible": false`). Ador: 29 photos, 29 located, 4 walls, 17 pins with `buildPins` (`node scripts/artist-map-counts.mjs`, D11; the ad-hoc script gave ~18 at 10 m precision). Ipdo: 4 photos across Ajaccio, Vannes and Napoli.
- Map library: `maplibre-gl` 6.22, used only by the artist map (`rg -il 'leaflet|maplibre' src package.json` → 4, Evidence log). The site also loads third-party resources: Inter from rsms.me (`src/layouts/Page.astro:36`, `src/layouts/Page.astro:37`).
- Page background is `#303030` (`src/styles/gallery.css:32`), text white (`src/styles/gallery.css:10`).
- No per-photo URL: the gallery can be filtered by `?artist=` but cannot open a given photo from a link (per-photo URLs out of scope in `docs/wall-implementation-plan.md:18`).
- Convention for build-time data passed to a page script: `<script type="application/json">` (`src/components/Gallery.astro:36`).
- Convention for testable logic: pure `.mjs` modules in `src/lib/` covered by `npm run test:scripts` (`src/lib/artist-name.mjs`, `scripts/artist-text.test.mjs`).
- CI: build, `test:scripts`, and Chromium checks `smoke-i18n.mjs`, `check-artist-pages.mjs` and `check-artist-map.mjs` (`.github/workflows/pr-checks.yml:48`, `.github/workflows/pr-checks.yml:67`, `.github/workflows/pr-checks.yml:69`, `.github/workflows/pr-checks.yml:72`).

External facts (checked 2026-12-12, not repo evidence):

- MapLibre GL JS has a built-in `cooperativeGestures` map option (https://maplibre.org/maplibre-gl-js/docs/examples/cooperative-gestures/).
- OpenFreeMap serves a dark style at `https://tiles.openfreemap.org/styles/dark` (valid style, background `rgb(12,12,12)`). Its styles repo says Dark is not yet complete and unmodified from upstream; Liberty, Bright and Positron are the maintained ones (https://github.com/hyperknot/openfreemap-styles).
- maplibre-gl 6.22.0 as emitted by `npm run build` (gzip -9): library chunk 303 KB, worker 150 KB, CSS 10 KB; the page's own map script 1.7 KB.
- maplibre-gl 6.22.0 (`src/ui/handler/cooperative_gestures.ts` in the package) reads three texts from the map's `locale` option: `CooperativeGesturesHandler.WindowsHelpText` (any non-Mac desktop), `CooperativeGesturesHandler.MacHelpText` and `CooperativeGesturesHandler.MobileHelpText`. The bypass key is `metaKey` (⌘) when the user agent contains "Mac", `ctrlKey` otherwise.

## 4. Open questions

None.

Closed: Q1 → D1, Q2 → D2, Q3 → D3, Q4 → D9, Q5 → D1 (pin at the wall's coordinates), Q6 → D10, Q7 → D18.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | One pin per place: photos with a wall (with `lat` and `lon`) share one pin at the wall's coordinates. Other photos are grouped around anchors, without chaining: taken newest first, each photo joins the first existing anchor within 15 m, else becomes a new anchor; the pin sits at the anchor's position. Result does not depend on input order | Romu — chat Claude 2026-12-12 | 2026-12-12 | One pin per photo: stacked pins, same mural counted several times. Photo GPS for walled photos: up to 519 m from the wall. Chaining (any photo within 15 m of any other): A–B 12 m and B–C 12 m put A and C 24 m apart on one pin. Grid: two photos 2 m apart can fall in different cells |
| 2 | MapLibre GL JS + OpenFreeMap vector tiles, loaded on demand | Romu — chat Claude 2026-12-12 | 2026-12-12 | Leaflet + OSM raster tiles: light map on a dark site; OSM tile policy forbids heavy use without permission. Leaflet 2.0: still beta |
| 3 | Popup link → `/streetart/?artist=<slug>` ("See in the gallery") | Romu — chat Claude 2026-12-12 | 2026-12-12 | `?photo=<id>` deep link: new gallery feature, separate follow-up plan |
| 4 | Pins computed at build time, embedded as JSON; no new content field | Romu — chat Claude 2026-12-12 | 2026-12-12 | Runtime fetch of a GeoJSON file: extra request for at most a few dozen pins |
| 5 | `cooperativeGestures: true` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Free gestures: page scroll trapped on phone |
| 6 | Map code, style and tiles loaded when the section nears the viewport (IntersectionObserver, dynamic `import()`) | Romu — chat Claude 2026-12-12 | 2026-12-12 | Load on page load: cost paid by visitors who never scroll |
| 7 | Grouping logic in pure module `src/lib/artist-map.mjs`, tested in `test:scripts` | Repo convention — `src/lib/artist-name.mjs` | 2026-12-12 | Logic in the page script: untestable without a browser |
| 8 | Style: OpenFreeMap `dark`, background layer recoloured to `#303030` at load; fallback to `positron` if the screenshot review rejects it | Romu — chat Claude 2026-12-12 | 2026-12-12 | Own style JSON hosted in `public/`: maintenance; `liberty`: bright, clashes with the page |
| 9 | Photos without position: left off the map, no "n of m" line | Romu — chat Claude 2026-12-12 | 2026-12-12 | "27 of 29 photos on the map" line: not needed |
| 10 | No visible title on the map section; accessible name and summary for screen readers only | Romu — chat Claude 2026-12-12 | 2026-12-12 | "On the map" / "Sur la carte": the map explains itself |
| 11 | Pin count, marker count check and screen-reader summary all come from `buildPins` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Figure from the ad-hoc script (~10 m precision): can differ from the 15 m rule |
| 12 | No place name on the map: popup shows thumbnails, dates and the link; marker `aria-label` "3 photos"; summary "17 places" | Romu — chat Claude 2026-12-12 | 2026-12-12 | `place` field ("Nantes, France") in popup, label and summary: not wanted; city list grows with artists who travel (Ipdo: 3 cities) |
| 13 | Map section at the bottom of the artist page, after the header (bio and link buttons). On pages with a short or no bio it is in the first screen and loads at once | Romu — chat Claude 2026-12-12 | 2026-12-12 | Map higher on the page: not wanted |
| 14 | Section height fixed in CSS (value chosen from the PR 2 screenshots, at 1440 px and 390 px) | Romu — chat Claude 2026-12-12 | 2026-12-12 | Height set by the map once loaded: page moves when the map appears |
| 15 | Only a style load failure or a failed map init (no WebGL) hides the section. Single tile errors are ignored | Romu — chat Claude 2026-12-12 | 2026-12-12 | Hide on any error: one failed tile removes a working map |
| 16 | PR 2 may be deployed before PR 3: pins visible without popups or keyboard access, for a short time | Romu — chat Claude 2026-12-12 | 2026-12-12 | Merge PR 2 and PR 3 together: larger PR. Feature flag: extra code for a short period |
| 17 | Pins may overlap at low zoom (e.g. Ipdo: Ajaccio to Napoli). No clustering | Romu — chat Claude 2026-12-12 | 2026-12-12 | Marker clustering: extra code for few artists who travel |
| 18 | Wall pins are created first and act as anchors: an unwalled photo within 15 m of a wall joins the wall's pin (pin stays at the wall's coordinates). Within 15 m of both a wall and another anchor: the wall wins | Romu — chat Claude 2026-12-12 | 2026-12-12 | Unwalled photo always on its own pin: two pins on top of each other for one place |

## 6. Out of scope

- A site-wide map (artists, walls), map in the gallery or search results.
- Per-photo URLs (`?photo=`): follow-up plan (D3).
- Place names on the map (D12).
- Marker clustering (D17).
- Artist-submitted geotagged photos, GPS-based walking mode (separate ideas).
- Fixing the photo without position and the 13 wall/photo disagreements (separate data PR, suggested).
- Fonts gallery.

## 7. PR breakdown

**PR 1 — Pin model (no visible change).**
Files: `src/lib/artist-map.mjs` (+ `.d.mts` like `artist-name`): `parseGeo(geo)` → `{lat, lon} | null`; `buildPins(works, walls, {radiusM: 15})` → `[{lat, lon, wallId?, photos[]}]`, wall coordinates win (D1), wall pins created first as anchors (D18), anchor grouping without chaining (D1); `bounds(pins)`; `hasPins(works, walls)` used by the page to decide whether the section is rendered. `scripts/artist-map.test.mjs`, added to `test:scripts` in `package.json`.
Check: `npm run test:scripts` green. Tests: `"#"` → null; negative longitude; a walled photo 500 m from its wall lands on the wall pin; a wall without `lon` → its photos use their own GPS; an unwalled photo 10 m from a wall → on the wall pin, at the wall's coordinates (D18); an unwalled photo 10 m from a wall and 5 m from another unwalled photo → on the wall pin (D18); two unwalled photos 10 m apart → one pin, 20 m apart → two pins; three photos A–B 12 m, B–C 12 m, A–C 24 m → two pins, not one; same input in two orders → same pins; empty input → no pins and `hasPins` false; only unlocated photos → `hasPins` false; photos inside a pin newest first.
Must not break: build.
Also: recompute Ador's place count with `buildPins` and update section 3 (D11).

**PR 2 — Map section on the artist page.**
Files: `package.json` (`maplibre-gl`), new `src/components/ArtistMap.astro`, `ArtistPage.astro` (render after `</header>` when `hasPins`, no heading, D10, D13), `src/i18n/ui.ts` (en + fr: map accessible name, screen-reader summary, cooperative-gesture help texts for each platform the installed version uses, "See in the gallery").
Build time: pins + small thumbnails (`getImage`, ~160 px) into `<script type="application/json" id="artist-map-data">`.
Client: section with fixed CSS height (D14); on intersection, `import("maplibre-gl")` + its CSS; style D8; fit bounds with padding, maxZoom 16; `cooperativeGestures: true` with translated help texts; attribution control; pins as markers. On style load failure or map init failure: the whole section is hidden (D15). Tile errors: ignored.
Check: new `scripts/check-artist-map.mjs` (Playwright on `dist/`, both locales): section present on `/artists/ador/`; at 390 px wide, no request to `tiles.openfreemap.org` before scrolling to the section, and requests after (D6, D13); marker count equals the pin count in `#artist-map-data` (D11); section height unchanged before and after the map loads (D14). Added to `pr-checks.yml` after `check-artist-pages.mjs`. In the PR: screenshots at 1440 px and 390 px, chunk size, Lighthouse before/after, the help-text keys and Mac modifier found in the installed version.
Must not break: `check-artist-pages.mjs`, `smoke-i18n.mjs`, the back link.
Deploy: allowed before PR 3, for a short time (D16).

**PR 3 — Popups and accessibility.**
Popup: thumbnails, date (`formatLongDate`), "See in the gallery" link (D3); no place name (D12). Keyboard: markers focusable, Enter opens the popup, Escape closes it; `aria-label` per marker ("3 photos", D12); screen-reader-only summary ("17 places" on Ador, D10, D11, D12).
Check: `check-artist-map.mjs` opens a popup with the keyboard, asserts its photo count and that the link targets `/streetart/?artist=ador` (`/fr/streetart/?artist=ador` in French).

## 8. Verification

- `npm run build` → passes (CI: `build` job).
- `npm run test:scripts` → passes incl. `scripts/artist-map.test.mjs` from PR 1 (CI: `plans` job).
- `node scripts/check-artist-map.mjs` on `dist/` → passes (CI from PR 2, `smoke` job).
- `npm run check-plans -- docs/artist-map-plan.md` → no errors (CI on plan PRs).
- Not enforced: Lighthouse before/after on `/artists/ador/`; phone test and screenshot review by Romu.

## 9. Risks

- **Tile provider down or policy change** (OpenFreeMap is free, as-is, may change or stop). Style unreachable: the section is hidden (D15). Tiles failing one by one: the map shows gaps, not hidden. Rollback: revert PR 2.
- **Dark style incomplete** (unmodified upstream style). Shows as odd labels or colours; recolouring only the `background` layer may not change much if land and water layers cover it. Mechanism: screenshot review in PR 2; fallback `positron` (D8), one constant.
- **Wrong positions** (13 photos far from their wall). Mechanism: wall wins (D1); data fix PR suggested.
- **Weight on phone** (WebGL library). Mechanism: lazy import (D6), active from PR 2; size measured in PR 2. On short pages the map loads at once (D13).
- **No WebGL** (old device, disabled). Shows as a failed map init. Mechanism: section hidden (D15). The section is the last element of the page and the layout has no footer, so hiding it moves nothing below it.
- **Pins without popups in production** between PR 2 and PR 3 (D16). Mechanism: keep the gap short.
- **Worker MIME type**: maplibre-gl starts its worker as an ES module, which browsers refuse unless it is served as JavaScript; GitHub Pages' type for `.mjs` was not checked. Mechanism: the worker is imported with `?worker&url` and ships as `.js` (PR 2). The CSS is imported with `?url` and added as a `<link>` at load time, because a plain CSS import is hoisted by Astro into the head of every artist page (PR 2).
- **Keyboard access lost on upgrade** (maplibre-gl 6.22: `Marker.addTo()` calls `remove()`, which drops the keypress listener added by `setPopup()`). Mechanism: markers are added, then given their popup (PR 3); `check-artist-map.mjs` opens a popup with Enter, so a regression fails CI.
- **Privacy**: tile requests send the visitor's IP to OpenFreeMap. Same category as rsms.me fonts today; no cookies. Optional mention on the About page.

## 10. Evidence log

```evidence
rg --files --glob '*.json' src/content/streetarts → 431
rg -l 'mlat=' src/content/streetarts → 430
rg -l '"geo": "#"' src/content/streetarts → 1
rg -l '"wall":' src/content/streetarts → 65
rg --files src/content/walls → 17
rg -l '"lat":' src/content/walls → 17
rg -l '"lon":' src/content/walls → 17
rg --files src/content/artists → 21
rg -l '"visible": false' src/content/artists → 1
rg --files-without-match '"bio"' src/content/artists → 3
rg -il 'leaflet|maplibre' src package.json → 4
rg -n 'openstreetmap' src → 2
rg -n footer src/layouts/Page.astro → 0
```

Two patterns for positions: `mlat=` (syntax) → 430 photo files; `openstreetmap` (intent) → 2 hits, the two places that turn `geo` into a link (`src/components/Detail.astro:15`, `src/components/Location.astro:3`). Nothing else in `src` reads positions today.

Files without `bio`: `gaets.json`, `generic.json`, `obso.json`.

Map library hits (4, all real): `package.json` (the `maplibre-gl` dependency), `src/components/ArtistMap.astro`, `src/lib/artist-map-client.ts`, and a comment in `src/lib/artist-map.mjs` that names MapLibre's bounds format. 0 at the previous baseline 15e1aab.

Not in this log: the 13 wall/photo disagreements and the per-artist figures (`node scripts/artist-map-counts.mjs`, committed in PR 1; it prints both), and the bio lengths (Python one-liner).
