# Implementation plan — Discovery journey, step 1: the nearby list

Status: done (PR #190)

Revision 6 (2026-12-22): marked done. PR 1 shipped in #189 (with revisions 3 and 4), PR 2 in #190. Not enforced by CI: a real walk with a phone (section 8, step 5).
Revision 5 (2026-12-22): with PR 2. Re-baselined on main @ 3ec1b88, after PR 1 (#189); evidence log updated to that commit. PR 2's check also asserts that the map page knows every linked slug. PR 2 adds a second `/map/` link in `src/components` (`rg -n /map/ src/components` → 2 after it), so the evidence log moves once PR 2 is merged; the plan is then marked done.
Revision 4 (2026-12-22): with PR 1 (in PR #189). Re-baselined on main @ 0485434 (rule 5). Romu chose on 2026-12-22 that, while the list is shown, the message line drops "About your position ↓" (D11): with both links, the French line took three lines at 390 px. From the separate review of PR 1: the count stays in the message line, whose live region is no longer atomic and whose link text is only rewritten when it changes (D8); the count is the number of items displayed. The evidence log stays at the baseline, with notes on what PR 1 changes.
Revision 3 (2026-12-21): Romu accepted every proposal of Q1–Q6 ("agree to all"), Q2 with option (b), after PR #187 was merged. D3, D6–D9 and D5's link text decided; phase 2 D15 is reversed for the list and the message line (D10). No open question left.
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

Verified against main @ 3ec1b88 on 2026-12-22, after PR 1 (#189).

## 3. Current state

- Map page: `src/components/MapPage.astro`. The map section (`src/components/MapPage.astro:149`) holds the canvas, the near-me message line with its link "About your position ↓" (`src/components/MapPage.astro:155`), the filter announce region and the no-match panel. Below it, the build-time section "About your position" (`src/components/MapPage.astro:185`). The map's height is set so it fills the first screen (`src/components/MapPage.astro:200`); the page scrolls only to the section below (phase 2 D22).
- Popup data: for each pin, a title ("3 photos"), the place (the city, e.g. "Nantes, France") and its photos, newest first, each with its page URL, date, a 160 px WebP thumbnail and, for street art, its artist tag and search text (`src/components/MapPage.astro:55`–`src/components/MapPage.astro:72`). The list can be built from this data, with no new field except a display name for fonts (D6).
- Near me: `addNearMe` (`src/lib/site-map-client.ts:405`) watches the position, frames once on the first position and the `NEAREST_FRAMED` = 3 nearest shown pins (`src/lib/site-map-client.ts:368`), and writes "Nearest photo: {distance}" with `nearestTo` (`src/lib/site-map-client.ts:480`) and `formatDistance`. Later positions move the dot only (phase 2 D6). A toggle or filter change measures again from the first position (`src/lib/site-map-client.ts:555`, phase 2 D15).
- Shown pins: `shownPins` (`src/lib/site-map-client.ts:390`) gives the positions of the pins of the categories shown, filters applied, as `LngLat[]` with no pin index; `buildView` (`src/lib/site-map-client.ts:655`) holds the filtered features and recounted popups. PR 1 needs the pin index next to each position.
- Strings: 16 `map.locate*` lines in `src/i18n/ui.ts` (8 keys per locale, Evidence log). The artist tag "unknown" / « inconnu » is `tag.unknown` (`src/i18n/ui.ts:61`, `src/i18n/ui.ts:186`).
- Artist page: `src/components/ArtistPage.astro` shows the artist's own map (`src/components/ArtistPage.astro:69`, `src/components/ArtistMap.astro`), whose popups link to the gallery filtered on the artist (`src/components/ArtistMap.astro:40`). No link to `/map/`: the only component linking `/map/` is the gallery's search bar (`src/components/SearchBar.astro:19`).
- Checks: `scripts/check-map.mjs` (1131 lines) covers near me, the toggle and the filters (phase 2).

## 4. Open questions

None. Answered by Romu in chat on 2026-12-21 ("agree to all"): Q1 no list without a position (D3); Q2 option (b), the list and the message line follow the dot (D10); Q3 the 10 nearest, then "Show 10 more" (D7); Q4 an item links to its newest photo's page (D7); Q5 the strings of D9; Q6 an item's content (D6, D8).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | The journey's final aim is a suggested route through several works; it starts with a list of nearby works | Romu — chat Claude 2026-12-21 ("The final intention is to have a suggested route. But Let's start with the nearby list.") | 2026-12-21 | A route first: needs the list's data and choices anyway |
| 2 | Layout B: the list is a section below the map, before "About your position"; the message line's link "Around you (n) ↓" scrolls to it. The map keeps the full first screen. Layout A (a sheet pulled up over the map) stays a possible follow-up | Romu — chat Claude 2026-12-21 ("Let's go for B, and we'll see if A could be an option"), on a rendered mockup of A, B and C | 2026-12-21 | C, a Map / List switch: the list hides the map. A now: a drag gesture is the hardest part for keyboard and screen readers |
| 3 | Starting point: the visitor's position; without one, no list and the message line keeps its current texts | Romu — chat Claude 2026-12-21 ("agree to all", Q1) | 2026-12-21 | Map centre when not located, to plan a walk at home: not for step 1 |
| 4 | The list shows what the map shows: the categories checked in the legend and the active filters. Its items come from the filtered popups (`view.popups` of `buildView`, `src/lib/site-map-client.ts:655`), so the count, the artists and the newest photo follow the filter (phase 2 D13, D24). With no match, the section is hidden: the map's no-match panel already says "No photos match." (`src/components/MapPage.astro:162`); when near me finds no shown pin, the message line's "No photo shown on the map" stays the only text | Romu — chat Claude 2026-12-21 ("User's choice", question 3: street art, fonts or both) | 2026-12-21 | Street art only: Romu wants the visitor's choice |
| 5 | Entry points: the map first (PR 1), then the artist page, with the map filtered on the artist (PR 2), through a link "Around me on the map →" next to the artist map, to `/map/?artist=<slug>` in the page's locale | Entry points: Romu — chat Claude 2026-12-21 ("The map first, then the artist page, paintings to be filtered for this particular artist"). Link text: Romu — chat Claude 2026-12-21 ("agree to all", Q5) | 2026-12-21 | A home page button: not asked; out of scope in phase 2 D18 too |
| 6 | An item: the newest photo's thumbnail (64 × 48, as in the popups), who made it (the artist tags of the place's photos; "Unknown artist" for `unknown`; "Font" for a font place), the category shape (circle or diamond), the photo count, and the distance (`formatDistance`) | Romu — chat Claude 2026-12-21 ("agree to all", Q6, on the mockup) | 2026-12-21 | The place name: it is the city for most places ("Nantes, France"), the same on every line |
| 7 | The 10 nearest places, then a "Show 10 more" button adding 10 each time. An item links to its newest photo's page (the only photo's when it has one; a wall's page shows the wall over time) | Romu — chat Claude 2026-12-21 ("agree to all", Q3, Q4) | 2026-12-21 | Every place within 500 m: the count varies from 0 to dozens. Opening the pin's popup on the map: scrolls the visitor away from the list |
| 8 | The list is built in the browser from the page data already embedded (positions, popups); no coordinate leaves the browser (decided). Layout and accessibility: a heading, an ordered list of links, distances as text; a re-sort keeps the keyboard focus on the same item; "Show 10 more" moves the focus to the first new item; the message line's live region is not atomic (`aria-atomic="false"`) and the link text "Around you (n) ↓" is only rewritten when n changes, so walking does not make screen readers repeat it; n is the number of items displayed (10, then 20…) | Romu — chat Claude 2026-12-21 ("agree to all", Q6); coordinates follow `docs/map-phase2-plan.md` D4 | 2026-12-21 | A server-side list: the site is static and sends no coordinates |
| 9 | Visible strings (EN / FR): section heading "Around you" / « Autour de vous »; link "Around you ({count}) ↓" / « Autour de vous ({count}) ↓ »; "Unknown artist" / « Artiste inconnu »; "Font" / « Typo »; "Show 10 more" / « Voir 10 de plus »; artist page link "Around me on the map →" / « Autour de moi sur la carte → »; changelog "Added a list of the works around you, below the map" / « Ajout de la liste des œuvres autour de vous, sous la carte » | Romu — chat Claude 2026-12-21 ("agree to all", Q5) | 2026-12-21 | MapLibre or browser defaults: none exist for this |
| 10 | While walking, the list and the message line both follow the dot: each time it has moved 25 m or more from the last sort, the list is sorted again and the message line's distance is measured again, from the dot. The map does not move (phase 2 D6). This reverses phase 2 D15 (measure from the first position) | Romu — chat Claude 2026-12-21 ("agree to all", Q2 option b) | 2026-12-21 | (a) both from the first position (phase 2 D15 as decided on 2026-12-20): the list would go stale while walking |
| 11 | While the list is shown, the message line holds the distance and "Around you (n) ↓" only; "About your position ↓" comes back when the list is hidden (no position, refusal, no match, locate stopped). The section "About your position" stays right below the list | Romu — chat Claude 2026-12-22 (decision card: "Yes, link to the list only") | 2026-12-22 | Both links with a shorter "Around you ↓"; both as they are (three lines in French at 390 px, against phase 2 D7) |

## 6. Out of scope

- The suggested route (D1): a later plan, once the list is used.
- Layout A, the sheet over the map (D2): a possible follow-up.
- Walking directions or times; sorting by walking distance (distances are straight lines, as the message line's).
- A home page entry; offline use.

## 7. PR breakdown

**PR 1 — The list below the map.**
Files: `src/components/MapPage.astro` (the "Around you" section before "About your position", hidden until a position; the link in the message line; the font display name in the page data), `src/lib/site-map-client.ts` (build and sort the list from the shown pins, with their index, and `view.popups`; re-sort and the message line's distance per D10; rebuild on toggle and filter changes; test attributes for the checks), `src/i18n/ui.ts` (D9 strings, changelog), `scripts/check-map.mjs`, `scripts/smoke-i18n.mjs` (markers).
Check (`check-map.mjs`, permission granted, position in Nantes, 390 × 800 and 1440 × 900): the list's items are the nearest shown places computed from the page data, in order, with their distances; unchecking fonts removes font items; `?artist=<slug>` lists only that artist's places; a filter with no match shows "No photo shown on the map"; the message link scrolls the section into view; at 390 px the message line takes at most two lines (phase 2 D7) and the about link is hidden while the list is shown (D11); with `?q=zzzz` the list is hidden; while a pointer is down on the list, a 100 m move waits and the list is sorted on release; after a re-sort the focused item keeps the focus, and "more" moves it to the first new item; a 100 m move re-sorts the list and updates the message line's distance, and the map's zoom and centre stay (D10); a 10 m move changes neither; the "more" button adds 10 items (D7); each item's link exists in `dist/`; no request URL contains the coordinates; the map's bottom is still 1rem above the viewport before scrolling; the page-size limit. Must not break: every phase 2 check of `check-map.mjs`, `check-artist-map.mjs`, `check-pwa.mjs`.

**PR 2 — From the artist page.**
Files: `src/components/ArtistPage.astro` (the link after the artist map, only when the artist has located photos), `src/i18n/ui.ts` (link string), `scripts/check-artist-pages.mjs`, `scripts/smoke-i18n.mjs`.
Check (`check-artist-pages.mjs`): on every artist page with a map, one link to `/map/?artist=<slug>` (or `/fr/map/…`) in the page's locale; following it, the map shows only that artist's places (the PR 3 filter of phase 2) and, after a position, the list holds only them; no link on artist pages without a map; the map page's data has an artist link for every linked slug (otherwise `?artist=` falls back to a name match); the link is at least 44 px high and the page does not scroll sideways at 390 px. Must not break: `check-artist-pages.mjs`, `check-artist-map.mjs`.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/nearby-plan.md` → 0 errors (CI: plans job, on PRs that change the plan).
4. `node scripts/check-map.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/smoke-i18n.mjs` → pass (CI: smoke job).
5. Not enforced by CI: a real walk with a phone (re-sorting, readability outside). Romu checks after the deploy of PR 1.

## 9. Risks

- The list re-sorts under the visitor's finger while walking (D10). Shows as a tap on the wrong item. From PR 1 (D10): the 25 m threshold, and items keep their order while a pointer is down on the list (asserted in `check-map.mjs`).
- The message line gets a second link and could wrap to three lines on a phone, over the dot. It did in French at 390 px; resolved by D11 and asserted at 390 px in `check-map.mjs`.
- Page weight: the list reuses embedded data, so the page grows by code only. `check-map.mjs` fails above 50 KB gzip (phase 2 D17), from PR 1.
- Straight-line distances can mislead across a river or a railway. Shows as a "near" work that takes long to reach. Accepted for step 1; the route plan (D1) will need walking distances.
- Rollback: revert PR 1 (the section is self-contained) or PR 2 (one link).

## 10. Evidence log

```evidence
rg -n about-position src → 7
rg -n 'nearestTo|shownPins' src/lib/site-map-client.ts → 3
rg -n '"map\.locate' src/i18n/ui.ts → 16
rg -n NEAREST_FRAMED src/lib/site-map-client.ts → 2
rg -n 'tag\.unknown' src/i18n/ui.ts → 2
rg -n /map/ src/components → 1
```

Excerpts and notes:

- `rg -n about-position src`: the link (`src/components/MapPage.astro:165`), the section and its heading id (`src/components/MapPage.astro:202`, `src/components/MapPage.astro:203`), its styles in the same file, and the client's handle on the link that D11 hides (`src/lib/site-map-client.ts:430`).
- `rg -n 'nearestTo|shownPins' src/lib/site-map-client.ts`: PR 1 replaced `shownPins` with `shownPlaces`; left are `nearestTo`'s definition (`src/lib/site-map-client.ts:630`) and its two uses (`src/lib/site-map-client.ts:643`, `src/lib/site-map-client.ts:665`).
- `rg -n /map/ src/components`: the gallery's "See on the map" link (`src/components/SearchBar.astro:19`); the artist page has none.
