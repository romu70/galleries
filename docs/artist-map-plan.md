# Implementation plan — Map of an artist's works (artist pages, phase 2)

Revision 4 (2026-12-12): re-baselined on main @ 15e1aab. PR #114 added positions to 7 early photos: 430 of 431 street-art photos are now located (was 423), Ador 29 of 29 (was 27). No decision changes.
Revision 3 (2026-12-12): Romu answered Q4 (no line) and Q6 (no title) and accepted D4, D5, D6, D8. No open question left. Text summary made screen-reader-only (follows from Q6); the error fallback hides the whole section.
Revision 2 (2026-12-12): Romu accepted the proposals for pins (D1), map stack (D2) and popup link (D3). Q5 closed by D1. Dark style checked (D8).
Revision 1 (2026-12-12): initial plan.

## 1. Goal

At the bottom of each artist page (`/artists/<slug>/`, `/fr/artists/<slug>/`), a map shows one pin per place where that artist has a photo on the site. Tapping a pin shows what is there. No new content field: positions come from data the site already has (wall coordinates, else the photo's GPS).

Acceptance criteria (checked on `dist/` in Chromium, both locales):

- Below the header of an artist page, a map section without title is rendered when the artist has at least one located photo; otherwise no section and no map request (D10).
- The map opens framed on the artist's pins (fit bounds, maximum zoom 16 so a single pin is not shown at street level).
- One pin per place (D1). A pin's popup lists the photos taken there, newest first: thumbnail, date, place, and a "See in the gallery" link to `/streetart/?artist=<slug>` (D3).
- Photos without position are left off the map, with no mention (D9).
- No map library, style or tile request is made before the section is near the viewport (D6).
- The page does not trap scrolling: one finger on phone and the plain mouse wheel scroll the page; two fingers / Ctrl+wheel move the map (D5).
- Pins are reachable with the keyboard; the popup is readable by a screen reader; the map region has an accessible name and a screen-reader-only summary ("18 places in Nantes and Rezé").
- OpenStreetMap / OpenFreeMap attribution visible on the map.
- Lighthouse performance of `/artists/ador/` does not drop by more than 5 points versus main (measured, written in the PR).

## 2. Baseline

Verified against main @ 15e1aabb5fc00c2b7092607b1b446083fcf1432c on 2026-12-12.

## 3. Current state

- The artist page was designed with this space reserved: the space below the header is kept free for a map in phase 2 (`docs/artist-pages-plan.md:18`, `docs/artist-pages-plan.md:22`, `docs/artist-pages-plan.md:169`). The header closes at `src/components/ArtistPage.astro:54`; the page has 80 px bottom padding (`src/components/ArtistPage.astro:79`).
- An artist's photos are computed at build time by `getWorksForArtist` (`src/lib/artists.ts:62`), sorted newest first (`src/lib/artists.ts:70`).
- Photo position: `geo` is a free string (`src/content.config.ts:11`), an OpenStreetMap URL fragment `mlat=<lat>&mlon=<lon>#map=…`, appended to `https://www.openstreetmap.org/?` (`src/components/Detail.astro:15`, `src/components/Location.astro:3`). 430 of 431 street-art entries contain `mlat=`; 1 has `"geo": "#"` (`src/content/streetarts/2023-02-19-01.json`, tag `unknown`).
- Wall position: walls have optional `lat`/`lon` (`src/content.config.ts:42`, `src/content.config.ts:43`); the 17 wall files have `lat`. 65 photos reference a wall.
- Photo GPS and wall coordinates disagree for 13 photos by more than 50 m, up to 519 m (`2024-12-26-02` vs `nantes-w007`; computed with a Node script, not in the Evidence log).
- Per-artist figures (same script, not in the Evidence log): 21 artist files, 20 visible (`gaets.json` has `"visible": false`). Ador: 29 photos, 29 located, 4 walls, 18 distinct places at ~10 m precision. Ipdo: 4 photos across Ajaccio, Vannes and Napoli.
- No map library in the repo (`rg -il 'leaflet|maplibre' src package.json` → 0). The site already loads third-party resources: Inter from rsms.me (`src/layouts/Page.astro:36`, `src/layouts/Page.astro:37`).
- Page background is `#303030` (`src/styles/gallery.css:32`), text white (`src/styles/gallery.css:10`).
- No per-photo URL: the gallery can be filtered by `?artist=` but cannot open a given photo from a link (per-photo URLs out of scope in `docs/wall-implementation-plan.md:18`).
- Convention for build-time data passed to a page script: `<script type="application/json">` (`src/components/Gallery.astro:36`).
- Convention for testable logic: pure `.mjs` modules in `src/lib/` covered by `npm run test:scripts` (`src/lib/artist-name.mjs`, `scripts/artist-text.test.mjs`).
- CI: build, `test:scripts`, and Chromium checks `smoke-i18n.mjs` and `check-artist-pages.mjs` (`.github/workflows/pr-checks.yml:47`, `.github/workflows/pr-checks.yml:66`, `.github/workflows/pr-checks.yml:68`).

External facts (checked 2026-12-12, not repo evidence):

- MapLibre GL JS has a built-in `cooperativeGestures` map option (https://maplibre.org/maplibre-gl-js/docs/examples/cooperative-gestures/).
- OpenFreeMap serves a dark style at `https://tiles.openfreemap.org/styles/dark` (valid style, background `rgb(12,12,12)`). Its styles repo says Dark is not yet complete and unmodified from upstream; Liberty, Bright and Positron are the maintained ones (https://github.com/hyperknot/openfreemap-styles).
- UNVERIFIED: current minified + gzipped size of `maplibre-gl`. Verify in PR 2 with `npm run build` and the size of the emitted chunk.

## 4. Open questions

None.

Closed: Q1 → D1, Q2 → D2, Q3 → D3, Q4 → D9, Q5 → D1 (pin at the wall's coordinates), Q6 → D10.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | One pin per place: photos with a wall share one pin at the wall's coordinates; other photos within 15 m of each other share a pin | Romu — chat Claude 2026-12-12 | 2026-12-12 | One pin per photo: stacked pins, same mural counted several times. Photo GPS for walled photos: up to 519 m from the wall |
| 2 | MapLibre GL JS + OpenFreeMap vector tiles, loaded on demand | Romu — chat Claude 2026-12-12 | 2026-12-12 | Leaflet + OSM raster tiles: light map on a dark site; OSM tile policy forbids heavy use without permission. Leaflet 2.0: still beta |
| 3 | Popup link → `/streetart/?artist=<slug>` ("See in the gallery") | Romu — chat Claude 2026-12-12 | 2026-12-12 | `?photo=<id>` deep link: new gallery feature, separate follow-up plan |
| 4 | Pins computed at build time, embedded as JSON; no new content field | Romu — chat Claude 2026-12-12 | 2026-12-12 | Runtime fetch of a GeoJSON file: extra request for at most a few dozen pins |
| 5 | `cooperativeGestures: true` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Free gestures: page scroll trapped on phone |
| 6 | Map code, style and tiles loaded when the section nears the viewport (IntersectionObserver, dynamic `import()`) | Romu — chat Claude 2026-12-12 | 2026-12-12 | Load on page load: cost paid by visitors who never scroll |
| 7 | Grouping logic in pure module `src/lib/artist-map.mjs`, tested in `test:scripts` | Repo convention — `src/lib/artist-name.mjs` | 2026-12-12 | Logic in the page script: untestable without a browser |
| 8 | Style: OpenFreeMap `dark`, background layer recoloured to `#303030` at load; fallback to `positron` if the screenshot review rejects it | Romu — chat Claude 2026-12-12 | 2026-12-12 | Own style JSON hosted in `public/`: maintenance; `liberty`: bright, clashes with the page |
| 9 | Photos without position: left off the map, no "n of m" line | Romu — chat Claude 2026-12-12 | 2026-12-12 | "27 of 29 photos on the map" line: not needed |
| 10 | No visible title on the map section; accessible name and summary for screen readers only | Romu — chat Claude 2026-12-12 | 2026-12-12 | "On the map" / "Sur la carte": the map explains itself |

## 6. Out of scope

- A site-wide map (artists, walls), map in the gallery or search results.
- Per-photo URLs (`?photo=`): follow-up plan (D3).
- Artist-submitted geotagged photos, GPS-based walking mode (separate ideas).
- Fixing the photo without position and the 13 wall/photo disagreements (separate data PR, suggested).
- Fonts gallery.

## 7. PR breakdown

**PR 1 — Pin model (no visible change).**
Files: `src/lib/artist-map.mjs` (+ `.d.mts` like `artist-name`): `parseGeo(geo)` → `{lat, lon} | null`; `buildPins(works, walls, {radiusM: 15})` → `[{lat, lon, wallId?, photos[]}]`, wall coordinates win (D1); `bounds(pins)`. `scripts/artist-map.test.mjs`, added to `test:scripts` in `package.json`.
Check: `npm run test:scripts` green. Tests: `"#"` → null; negative longitude; a walled photo 500 m from its wall lands on the wall pin; two unwalled photos 10 m apart → one pin, 20 m apart → two pins; empty input → no pins; photos inside a pin newest first.
Must not break: build.

**PR 2 — Map section on the artist page.**
Files: `package.json` (`maplibre-gl`), new `src/components/ArtistMap.astro`, `ArtistPage.astro` (render after `</header>` when pins ≥ 1, no heading, D10), `src/i18n/ui.ts` (en + fr: map accessible name, screen-reader summary, cooperative-gesture help texts, "See in the gallery").
Build time: pins + small thumbnails (`getImage`, ~160 px) into `<script type="application/json" id="artist-map-data">`.
Client: on intersection, `import("maplibre-gl")` + its CSS; style D8; fit bounds with padding, maxZoom 16; `cooperativeGestures: true` with translated help text; attribution control; pins as markers. On style, tile or WebGL error: the whole section is hidden.
Check: new `scripts/check-artist-map.mjs` (Playwright on `dist/`, both locales): section present on `/artists/ador/`, absent for an artist with no located photo (or a fixture if no such artist exists); no request to `tiles.openfreemap.org` before scrolling; marker count equals the pin count in `#artist-map-data`. Added to `pr-checks.yml` after `check-artist-pages.mjs`. In the PR: screenshots at 1440 px and 390 px, chunk size, Lighthouse before/after.
Must not break: `check-artist-pages.mjs`, `smoke-i18n.mjs`, the back link.

**PR 3 — Popups and accessibility.**
Popup: thumbnails, date (`formatLongDate`), place, "See in the gallery" link (D3). Keyboard: markers focusable, Enter opens the popup, Escape closes it; `aria-label` per marker ("Nantes, 3 photos"); screen-reader-only summary (D10).
Check: `check-artist-map.mjs` opens a popup with the keyboard, asserts its photo count and that the link targets `/streetart/?artist=ador` (`/fr/streetart/?artist=ador` in French).

## 8. Verification

- `npm run build` → passes (CI: `build` job).
- `npm run test:scripts` → passes incl. `scripts/artist-map.test.mjs` from PR 1 (CI: `plans` job).
- `node scripts/check-artist-map.mjs` on `dist/` → passes (CI from PR 2, `smoke` job).
- `npm run check-plans -- docs/artist-map-plan.md` → no errors (CI on plan PRs).
- Not enforced: Lighthouse before/after on `/artists/ador/`; phone test and screenshot review by Romu.

## 9. Risks

- **Tile provider down or policy change** (OpenFreeMap is free, as-is, may change or stop). Shows as an empty map. Mechanism: on style/tile error the section is hidden (PR 2). Rollback: revert PR 2.
- **Dark style incomplete** (unmodified upstream style). Shows as odd labels or colours. Mechanism: screenshot review in PR 2; fallback `positron` (D8), one constant.
- **Wrong positions** (13 photos far from their wall). Mechanism: wall wins (D1); data fix PR suggested.
- **Weight on phone** (WebGL library). Mechanism: lazy import (D6), active from PR 2; size measured in PR 2.
- **No WebGL** (old device, disabled). Shows as a failed map init. Mechanism: same error path: section hidden.
- **Privacy**: tile requests send the visitor's IP to OpenFreeMap. Same category as rsms.me fonts today; no cookies. Optional mention on the About page.

## 10. Evidence log

```evidence
rg --files --glob '*.json' src/content/streetarts → 431
rg -l 'mlat=' src/content/streetarts → 430
rg -l '"geo": "#"' src/content/streetarts → 1
rg -l '"wall":' src/content/streetarts → 65
rg --files src/content/walls → 17
rg -l '"lat":' src/content/walls → 17
rg --files src/content/artists → 21
rg -l '"visible": false' src/content/artists → 1
rg -il 'leaflet|maplibre' src package.json → 0
rg -n 'openstreetmap' src → 2
```

Two patterns for positions: `mlat=` (syntax) → 430 photo files; `openstreetmap` (intent) → 2 hits, the two places that turn `geo` into a link (`src/components/Detail.astro:15`, `src/components/Location.astro:3`). Nothing else in `src` reads positions today.
