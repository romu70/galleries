# Implementation plan — Discovery journey, step 1: the nearby list

Revision 2 (2026-12-21): answers to the separate review of PR #187. Q2 now says that Romu kept the first position for the message line (phase 2 D15) and offers two consistent options; new Q6 on an item's content (D6); items use the filtered popups; empty state, keyboard focus, live region and message length covered (D8, Risks); D8's layout choices marked PROPOSED.
Revision 1 (2026-12-21): initial plan, from the chat with Romu on 2026-12-21 (answers to four framing questions, then option B of a rendered mockup of three layouts). Open questions Q1–Q5 below.

## 1. Goal

First step of the discovery journey that `docs/map-phase2-plan.md` (D2) put in a later phase: from where I stand, the site lists the works around me, nearest first. The final aim is a suggested route through several works (D1); this plan delivers the list only. The list sits below the map, reached by a link in the map's message line, as the "About your position" section already is (D2). It follows what the map shows: the street art / fonts check boxes and the artist or search filters (D4). The visitor reaches it from the map, and from an artist page with the map filtered on that artist (D5).

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] After "Find my location" gives a first position on `/map/` and `/fr/map/`, a section "Around you" below the map lists the nearest shown places, nearest first, each with the newest photo's thumbnail, who made it, its photo count and its distance in the page's language; each item links to a photo page (D6, D7). The message line gains a link that scrolls to the list (D2).
- [PR 1] The list follows the check boxes and the filters: unchecking fonts removes the font places, `?artist=` keeps only that artist's places, and an empty result says so (D4).
- [PR 1] The map keeps the full first screen, and nothing scrolls horizontally at 390, 768, 1200 and 1440 px; `dist/map/index.html` stays under 50 KB gzip (phase 2 D17).
- [PR 1] No request URL contains the coordinates (phase 2 D4 still holds: the list is computed in the browser).
- [PR 2] Each artist page with at least one located photo links to the map filtered on that artist, where "Find my location" gives that artist's works around the visitor (D5).
- [every PR] The phase 2 checks of `check-map.mjs` still pass.

## 2. Baseline

Verified against main @ b3fafa3 on 2026-12-21.

## 3. Current state

- Map page: `src/components/MapPage.astro`. The map section (`src/components/MapPage.astro:149`) holds the canvas, the near-me message line with its link "About your position ↓" (`src/components/MapPage.astro:155`), the filter announce region and the no-match panel. Below it, the build-time section "About your position" (`src/components/MapPage.astro:185`). The map's height is set so it fills the first screen (`src/components/MapPage.astro:200`); the page scrolls only to the section below (phase 2 D22).
- Popup data: for each pin, a title ("3 photos"), the place (the city, e.g. "Nantes, France") and its photos, newest first, each with its page URL, date, a 160 px WebP thumbnail and, for street art, its artist tag and search text (`src/components/MapPage.astro:55`–`src/components/MapPage.astro:72`). The list can be built from this data, with no new field except a display name for fonts (D6).
- Near me: `addNearMe` (`src/lib/site-map-client.ts:405`) watches the position, frames once on the first position and the `NEAREST_FRAMED` = 3 nearest shown pins (`src/lib/site-map-client.ts:368`), and writes "Nearest photo: {distance}" with `nearestTo` (`src/lib/site-map-client.ts:480`) and `formatDistance`. Later positions move the dot only (phase 2 D6). A toggle or filter change measures again from the first position (`src/lib/site-map-client.ts:555`, phase 2 D15).
- Shown pins: `shownPins` (`src/lib/site-map-client.ts:390`) gives the positions of the pins of the categories shown, filters applied, as `LngLat[]` with no pin index; `buildView` (`src/lib/site-map-client.ts:655`) holds the filtered features and recounted popups. PR 1 needs the pin index next to each position.
- Strings: 16 `map.locate*` lines in `src/i18n/ui.ts` (8 keys per locale, Evidence log). The artist tag "unknown" / « inconnu » is `tag.unknown` (`src/i18n/ui.ts:61`, `src/i18n/ui.ts:186`).
- Artist page: `src/components/ArtistPage.astro` shows the artist's own map (`src/components/ArtistPage.astro:69`, `src/components/ArtistMap.astro`), whose popups link to the gallery filtered on the artist (`src/components/ArtistMap.astro:40`). No link to `/map/`: the only component linking `/map/` is the gallery's search bar (`src/components/SearchBar.astro:19`).
- Checks: `scripts/check-map.mjs` (1131 lines) covers near me, the toggle and the filters (phase 2).

## 4. Open questions

- Q1. Starting point. PROPOSED (needs Romu): from the visitor's position once located; without a position, the list is not shown and the message line keeps its current texts. Alternative discussed in chat: without a position, list around the map's centre, for planning a walk at home (D3).
- Q2. Updating while walking. Phase 2 D15 measures the message line's distance from the first position, and Romu kept that on 2026-12-20 ("no. keep the way it is", about a toggle while located). The list must agree with the message line (phase 2 D24). Two options: (a) the list is also measured from the first position, and pressing "Find my location" twice measures again from where you are; (b) both the list and the message line follow the dot, re-sorted each time it has moved 25 m or more, which changes D15. The map does not move in either (phase 2 D6). PROPOSED (needs Romu): (b), since the list is meant for walking; it needs Romu's explicit yes because it reverses D15.
- Q3. Length. PROPOSED (needs Romu): the 10 nearest places, then a "Show 10 more" button. Alternative: every place within 500 m.
- Q4. Where an item leads. PROPOSED (needs Romu): a place with one photo links to that photo's page; a place with several photos links to its newest photo's page, which shows the wall over time when it is a wall. Alternative: scroll up and open the pin's popup on the map.
- Q5. Every visible string, EN and FR, in D9. PROPOSED (needs Romu).
- Q6. What an item shows (D6): thumbnail, who made it, shape, photo count, distance, as on the mockup. PROPOSED (needs Romu).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | The journey's final aim is a suggested route through several works; it starts with a list of nearby works | Romu — chat Claude 2026-12-21 ("The final intention is to have a suggested route. But Let's start with the nearby list.") | 2026-12-21 | A route first: needs the list's data and choices anyway |
| 2 | Layout B: the list is a section below the map, before "About your position"; the message line's link "Around you (n) ↓" scrolls to it. The map keeps the full first screen. Layout A (a sheet pulled up over the map) stays a possible follow-up | Romu — chat Claude 2026-12-21 ("Let's go for B, and we'll see if A could be an option"), on a rendered mockup of A, B and C | 2026-12-21 | C, a Map / List switch: the list hides the map. A now: a drag gesture is the hardest part for keyboard and screen readers |
| 3 | Starting point: the visitor's position; without one, no list (Q1) | PROPOSED (needs Romu) | 2026-12-21 | Map centre when not located: possible, see Q1 |
| 4 | The list shows what the map shows: the categories checked in the legend and the active filters. Its items come from the filtered popups (`view.popups` of `buildView`, `src/lib/site-map-client.ts:655`), so the count, the artists and the newest photo follow the filter (phase 2 D13, D24). With no match, the section is hidden: the map's no-match panel already says "No photos match." (`src/components/MapPage.astro:162`); when near me finds no shown pin, the message line's "No photo shown on the map" stays the only text | Romu — chat Claude 2026-12-21 ("User's choice", question 3: street art, fonts or both) | 2026-12-21 | Street art only: Romu wants the visitor's choice |
| 5 | Entry points: the map first (PR 1), then the artist page, with the map filtered on the artist (PR 2), through a link "Around me on the map →" next to the artist map, to `/map/?artist=<slug>` in the page's locale | Entry points: Romu — chat Claude 2026-12-21 ("The map first, then the artist page, paintings to be filtered for this particular artist"). Link text: PROPOSED (needs Romu), Q5 | 2026-12-21 | A home page button: not asked; out of scope in phase 2 D18 too |
| 6 | An item: the newest photo's thumbnail (64 × 48, as in the popups), who made it (the artist tags of the place's photos; "Unknown artist" for `unknown`; "Font" for a font place), the category shape (circle or diamond), the photo count, and the distance (`formatDistance`) | PROPOSED (needs Romu), Q6, shown on the mockup | 2026-12-21 | The place name: it is the city for most places ("Nantes, France"), the same on every line |
| 7 | List length, update while walking, item link: Q2, Q3, Q4 | PROPOSED (needs Romu) | 2026-12-21 | See the questions |
| 8 | The list is built in the browser from the page data already embedded (positions, popups); no coordinate leaves the browser (decided). Layout and accessibility, PROPOSED (needs Romu, with Q6): a heading, an ordered list of links, distances as text; a re-sort keeps the keyboard focus on the same item; "Show 10 more" moves the focus to the first new item; the count "(n)" is not inside the message line's live region (phase 2 D7), so walking does not make screen readers repeat it | PROPOSED (needs Romu) for layout and accessibility; coordinates follow `docs/map-phase2-plan.md` D4 | 2026-12-21 | A server-side list: the site is static and sends no coordinates |
| 9 | Visible strings (EN / FR): section heading "Around you" / « Autour de vous »; link "Around you ({count}) ↓" / « Autour de vous ({count}) ↓ »; "Unknown artist" / « Artiste inconnu »; "Font" / « Typo »; "Show 10 more" / « Voir 10 de plus »; artist page link "Around me on the map →" / « Autour de moi sur la carte → »; changelog "Added a list of the works around you, below the map" / « Ajout de la liste des œuvres autour de vous, sous la carte » | PROPOSED (needs Romu), Q5 | 2026-12-21 | MapLibre or browser defaults: none exist for this |

## 6. Out of scope

- The suggested route (D1): a later plan, once the list is used.
- Layout A, the sheet over the map (D2): a possible follow-up.
- Walking directions or times; sorting by walking distance (distances are straight lines, as the message line's).
- A home page entry; offline use.

## 7. PR breakdown

**PR 1 — The list below the map.** Waits for Q1–Q5.
Files: `src/components/MapPage.astro` (the "Around you" section before "About your position", hidden until a position; the link in the message line; the font display name in the page data), `src/lib/site-map-client.ts` (build and sort the list from the shown pins, with their index, and `view.popups`; re-sort per Q2; rebuild on toggle and filter changes; test attributes for the checks), `src/i18n/ui.ts` (D9 strings, changelog), `scripts/check-map.mjs`, `scripts/smoke-i18n.mjs` (markers).
Check (`check-map.mjs`, permission granted, position in Nantes, 390 × 800 and 1440 × 900): the list's items are the nearest shown places computed from the page data, in order, with their distances; unchecking fonts removes font items; `?artist=<slug>` lists only that artist's places; a filter with no match shows "No photo shown on the map"; the message link scrolls the section into view; at 390 px the message line with both links takes at most two lines (phase 2 D7); after a re-sort the focused item keeps the focus, and "more" moves it to the first new item; per Q2, a 100 m move re-sorts the list and the map's zoom and centre stay; per Q3, the "more" button adds 10 items; each item's link exists in `dist/`; no request URL contains the coordinates; the map's bottom is still 1rem above the viewport before scrolling; the page-size limit. Must not break: every phase 2 check of `check-map.mjs`, `check-artist-map.mjs`, `check-pwa.mjs`.

**PR 2 — From the artist page.**
Files: `src/components/ArtistPage.astro` (the link after the artist map, only when the artist has located photos), `src/i18n/ui.ts` (link string), `scripts/check-artist-pages.mjs`, `scripts/smoke-i18n.mjs`.
Check: on every artist page with a map, one link to `/map/?artist=<slug>` (or `/fr/map/…`) in the page's locale; following it, the map shows only that artist's places (the PR 3 filter of phase 2) and, after a position, the list holds only them; no link on artist pages without a map. Must not break: `check-artist-pages.mjs`, `check-artist-map.mjs`.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/nearby-plan.md` → 0 errors (CI: plans job, on PRs that change the plan).
4. `node scripts/check-map.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/smoke-i18n.mjs` → pass (CI: smoke job).
5. Not enforced by CI: a real walk with a phone (re-sorting, readability outside). Romu checks after the deploy of PR 1.

## 9. Risks

- The list re-sorts under the visitor's finger while walking (Q2). Shows as a tap on the wrong item. If Q2 is answered (b): from PR 1, the 25 m threshold, and items keep their order while a pointer is down on the list (asserted in `check-map.mjs`). With (a), the list never re-sorts while walking.
- The message line gets a second link and could wrap to three lines on a phone, over the dot. Mitigation from PR 1: a 390 px assertion of at most two lines; if it fails, the link text gets shorter (Q5).
- Page weight: the list reuses embedded data, so the page grows by code only. `check-map.mjs` fails above 50 KB gzip (phase 2 D17), from PR 1.
- Straight-line distances can mislead across a river or a railway. Shows as a "near" work that takes long to reach. Accepted for step 1; the route plan (D1) will need walking distances.
- Rollback: revert PR 1 (the section is self-contained) or PR 2 (one link).

## 10. Evidence log

```evidence
rg -n about-position src → 6
rg -n 'nearestTo|shownPins' src/lib/site-map-client.ts → 5
rg -n '"map\.locate' src/i18n/ui.ts → 16
rg -n NEAREST_FRAMED src/lib/site-map-client.ts → 2
rg -n 'tag\.unknown' src/i18n/ui.ts → 2
rg -n /map/ src/components → 1
```

Excerpts and notes:

- `rg -n about-position src`: the link (`src/components/MapPage.astro:155`), the section and its heading id (`src/components/MapPage.astro:185`, `src/components/MapPage.astro:186`), and its styles in the same file.
- `rg -n 'nearestTo|shownPins' src/lib/site-map-client.ts`: the two definitions (`src/lib/site-map-client.ts:390`, `src/lib/site-map-client.ts:480`) and three uses (first framing, the update after a toggle or filter, the call that passes `shownPins` to `addNearMe`).
- `rg -n /map/ src/components`: the gallery's "See on the map" link (`src/components/SearchBar.astro:19`); the artist page has none.
