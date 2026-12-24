# Implementation plan — Discovery journey, step 2: the 30-minute route

Revision 2 (2026-12-24): after Romu's comment on revision 1 ("in the context of a pwa, there is no such page"): the journey is described as lived in the installed app, with no tabs, address bar or reload button. A photo opens over the map instead of in a new tab, the route is saved on the device and can be continued (Q5, D11, D12, PR 4), and nothing relies on a browser's buttons. Re-baselined after #195.
Revision 1 (2026-12-24): initial plan, from the chat with Romu on 2026-12-24 (duration, layout B of three interactive mockups, and "go" on the assumptions listed with them), corrected after a separate review before the PR was opened. Open questions in section 4.

## 1. Goal

Second step of the discovery journey (`docs/nearby-plan.md` D1): from where I stand, the site suggests a walk of about 30 minutes through several of the works shown on the map, and guides me from one to the next. The route starts and ends at my position. It is computed in the browser, from walking distances between the works that are calculated beforehand and shipped with the site. Turn-by-turn directions are left to the phone's map app, through a link.

The journey is designed for the installed app (`docs/pwa-plan.md`) and works the same in a browser. In this plan, a "screen" is what the visitor sees; "page" is kept for a file of the site. The walk, in the app:

1. The visitor opens the map screen, presses "Find my location", then "Suggest a 30-minute route".
2. The first place shows in a card over the map. Its photo opens large, over the map, and closes back to the same place.
3. "Directions" switches to the phone's map app. The visitor walks, comes back to Street Galleries, looks at the work, and presses "Next".
4. If the phone has closed Street Galleries meanwhile, the app opens on its home screen, where "Continue your route" leads back to the same place.
5. After the last work, the card points back to the start. "Stop" ends the route and erases it from the phone.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] One command writes the walking distances between the places of the map, from open street data; the ingest instructions run it when photos are added.
- [PR 2] From a position and the places shown, a pure function returns an ordered loop of at least 3 places whose estimated time is at most 30 minutes, 2 minutes per place included, or nothing.
- [PR 3] Once located, "Suggest a 30-minute route" shows the numbered route on the map and a card with one place at a time: photo, who made it, distance and walking time from the previous place, previous, "Directions" and "Next", and "Stop" (D2). The full list is below the map, in place of "Around you".
- [PR 3] The route uses only the places the map shows; a change of check box or filter computes it again (D6). With fewer than 3 places, the button is disabled and a line says why (D7).
- [PR 3] No request URL contains the visitor's coordinates (phase 2 D4), and no "Directions" link does either.
- [PR 3] A photo of the route opens and closes over the map, by its button and by the phone's back gesture, without leaving the route (D11).
- [PR 4] After the app is closed by the phone or by the visitor, the route can be continued at the same place for 3 hours, from the home screen and from the map screen. Neither the position nor the distances to and from it are saved (D12).
- [every PR] The checks of `check-map.mjs` still pass, with the changes that PR 3 names.

## 2. Baseline

Verified against main @ bc2d314 on 2026-12-24.

## 3. Current state

- Near me and the nearby list: `src/lib/near-me-client.ts`. `addNearMe` (`src/lib/near-me-client.ts:180`) watches the position and frames the map once, on the first position and the 3 nearest places (`src/lib/near-me-client.ts:298`). `refresh` (`src/lib/near-me-client.ts:262`) sorts the shown places and fills the message line and the list; it runs again each 25 m (`src/lib/near-me-client.ts:25`) and, through the function `addNearMe` returns (`src/lib/near-me-client.ts:340`), after each toggle or filter change.
- A place: `ShownPlace` (`src/lib/near-me-client.ts:12`) holds its category, its index, its position and its popup (photos newest first, thumbnail 160 px wide, `src/components/MapPage.astro:66`). `shownPlaces` (`src/lib/site-map-client.ts:366`) lists those of the categories shown, filters applied. A filter shows street art only (`src/lib/site-map-client.ts:378`).
- Message line: `src/components/MapPage.astro:161`, hidden until the visitor presses "Find my location". `check-map.mjs` fails when it takes more than two lines (`scripts/check-map.mjs:1163`, `scripts/check-map.mjs:1263`).
- Map drawing: pins are map layers, grouped in bubbles up to zoom 15 (`src/lib/site-map-client.ts:74`), so a route's places can be hidden inside bubbles. The style is dark (`src/lib/map-loader.ts:24`) and its text font is Noto Sans Regular (`src/lib/site-map-client.ts:72`).
- Pins are built at page build time by `buildSiteMapPins` (`src/components/MapPage.astro:45`). A pin's index and position can change when photos are added: a group of photos sits at its newest photo's position (`src/lib/artist-map.mjs`, `buildPins`).
- Page size: 28,764 bytes gzip (`dist/map/index.html`) and 29,001 (`dist/fr/map/index.html`), level 9 as in `check-map.mjs`, built on 2026-12-24; the limit is 50,000 (`scripts/check-map.mjs:72`).
- Content: 226 street art and 107 fonts places (`node scripts/site-map-counts.mjs`).
- Ingest: `scripts/guard-ingest.sh` refuses a staged file outside the two gallery folders (`scripts/guard-ingest.sh:39`), so today an ingest commit cannot carry a distance file.
- Clicks on the map: one handler looks for pins and bubbles (`src/lib/site-map-client.ts:88`) and opens a popup, which takes the focus and can move the map. With both categories shown, pins are drawn 18 px aside below zoom 16.
- CI's plans job runs `npm run test:scripts` without `npm ci` (`.github/workflows/pr-checks.yml`), so those tests cannot import a package.
- The installed app: `display` is `standalone` and it starts on the home page of its language (`public/manifest.webmanifest`); there is no service worker. The home screen links the two galleries, not the map, which is reached through the menu (`src/components/HomePage.astro`).
- Photo pages have no "back" control of their own (`src/components/PhotoPage.astro`), and going to one unloads the map page: the site has no client-side navigation (Evidence log).
- The site tells visitors that it "never sends or stores" their position (`src/i18n/ui.ts:124`, and the About page's privacy text).
- Nothing in the repo computes walking distances, and nothing uses the browser's storage (Evidence log).

What sources say about apps on a phone, read on 2026-12-24:

- On Android and iOS, "apps can be started and stopped at any time by the OS", and a discarded page fires no event; the advice is to save state as soon as the page is hidden (https://developer.chrome.com/docs/web-platform/page-lifecycle-api). So the route can be lost while the visitor is in the map app, and it is saved at each step, not on leaving.
- On iPhone, links outside the app's scope open in a browser view inside the app, with the app behind it (https://firt.dev/notes/pwa-ios/, "In-App Browser for out-of-scope links", since iOS 12). That is the case of the map links, unless iOS hands them to the map app.
- An app on the iPhone's home screen has its own storage, apart from Safari's (same page), so a route started in Safari is not found in the app.
- UNVERIFIED, no reliable source found: what a new-tab link to the site itself does in the installed app on iPhone (on Android, one comment on the W3C manifest discussions says such links open a browser view over the app); whether iOS reopens a closed app on its start screen or its last one; whether it asks for the location permission again. The plan does not depend on these three. To see on Romu's phones, section 8, step 6.

UNVERIFIED from the repo: measured on 2026-12-24 with scripts that are not committed (kept in the project's files, `journey/route-sim/`); to verify, compare announced and real times once PR 1's command exists. 300 random starts within 300 m of a work, in Nantes with Rezé; loops of 30 min, 2 min per place, 4.5 km/h; real length measured on the street network of Overture Maps (release 2026-12-16.0):

| Distances used to choose the route | Really over 35 min | Worst | Places, median |
|---|---|---|---|
| Straight lines × 1.3 | 26% | 175 min | 7 |
| Straight lines × 1.6 | 16% | 70 min | 6 |
| Calculated between works, first and last leg straight × 1.5 | 4% | 40 min | 6 |

With the last method, 5% of the Nantes starts have fewer than 3 places. In Naples, all three stay at 3% or less over 35 min. Reading the street data of Nantes with `hyparquet` 1.35.3 in Node took 16 s and gave 32,636 segments, the same number as a separate reading in Python.

## 4. Open questions

- **Q1. Walking speed.** PROPOSED: 4.5 km/h. Slower gives fewer places, faster gives a tighter 30 minutes.
- **Q2. Visible strings, EN / FR.** PROPOSED, table below.
- **Q3. Which map app "Directions" opens.** PROPOSED: Apple Maps on iPhone, iPad and Mac, Google Maps elsewhere. Alternative: Google Maps for everyone, simpler, but on an iPhone without that app the directions open in a browser view inside Street Galleries.
- **Q4. The last step, "Back to your start".** PROPOSED: the card shows its distance and time, with "Directions" disabled: the link would send the visitor's coordinates to Apple or Google, against phase 2 D4. The blue dot and the line on the map show the way.
- **Q5. What is saved on the phone.** Without saving, the route is lost when the phone closes the app during a walk. PROPOSED: save the list of works in order, the current place and the time, on the device only; erase them at "Stop" or after 3 hours; add a sentence to the privacy texts (Q2), since this list says roughly in which area the visitor walked. The start is not saved, so after a restart the route ends at the last work, without "Back to your start". Alternatives: (b) also save the start, so the loop stays complete: the texts could no longer say that the position is never stored; (c) save nothing, and suggest a new route after a restart.
- **Q6. The distance file.** PROPOSED: the ingest instructions run the command and commit the file with the photos. If that is missed or the street data cannot be reached, the photos are published anyway, and the new places use straight lines × 1.5 until the next run (D4).
- **Q7. Two details of the display.** PROPOSED: (a) changing a check box or a filter during a route computes a new one at once, from the current position, and goes back to its first place; if fewer than 3 places are left, the route stops and the disabled button shows its reason (D6). (b) The line between places is dotted and straight, as in the mockup: it shows the order, not the streets (D10).
- **Q8. Photos during a route.** PROPOSED: tapping the photo in the card, or a place in the list, opens the photo large over the map, with who made it, the place, the date and "Close" (D11). The photo's own page, with the wall over time, is not linked from a route.

| Where | EN | FR |
|---|---|---|
| Button | Suggest a 30-minute route | Proposer un parcours de 30 minutes |
| Too few places | Fewer than 3 places within a 30-minute walk. | Moins de 3 lieux à portée d'un parcours de 30 minutes. |
| Distances could not be loaded | The route could not be calculated. | Le parcours n'a pas pu être calculé. |
| Card, position | {n} of {count} · {minutes} min in all | {n} sur {count} · {minutes} min en tout |
| Card, leg | {distance} · {minutes} min walk | {distance} · {minutes} min à pied |
| Card, controls | Previous place / Directions / Next / Stop | Lieu précédent / Itinéraire / Suivant / Arrêter |
| Card, link to the list | All {count} places ↓ | Les {count} lieux ↓ |
| Last step | Back to your start | Retour au point de départ |
| Last step, after a restart | End of the route | Fin du parcours |
| Home screen button | Continue your route ({n} of {count}) | Continuer votre parcours ({n} sur {count}) |
| Photo over the map | See the photo / Close | Voir la photo / Fermer |
| Privacy, About page and below the map | During a route, its list of works is kept on your device, never your position. It is erased when you stop, or after 3 hours. | Pendant un parcours, la liste de ses œuvres est gardée sur votre appareil, jamais votre position. Elle est effacée quand vous l'arrêtez, ou après 3 heures. |
| List heading | 30-minute route | Parcours de 30 minutes |
| List summary | {count} places, {distance}, about {minutes} min with 2 min at each place. | {count} lieux, {distance}, environ {minutes} min dont 2 min par lieu. |
| About page, privacy | The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. | Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. |
| About page, credit | Walking distances: © OpenStreetMap contributors, TomTom, through Overture Maps. | Distances à pied : © les contributeurs d'OpenStreetMap, TomTom, via Overture Maps. |
| Changelog | Added a suggested 30-minute route on the map | Ajout d'un parcours suggéré de 30 minutes sur la carte |

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | One fixed duration, 30 minutes, with no selector | Romu — chat Claude 2026-12-24 ("let's start with a 30 mns duration") | 2026-12-24 | A choice of 30, 60 or 90 minutes, or a number of works: maybe later |
| 2 | Layout B: a card over the map shows one place at a time, and the full list is below the map | Romu — chat Claude 2026-12-24 (decision card: "B: One place at a time") | 2026-12-24 | A, the list below the map only: scrolling while walking. C, a strip of photos |
| 3 | The 30 minutes include 2 minutes at each place, and the walk returns to its start | Romu — chat Claude 2026-12-24 ("go") | 2026-12-24 | One way: about 2 more places, but ends elsewhere |
| 4 | Walking distances between works are calculated beforehand and shipped with the site. The legs from and to the visitor, and those of a place missing from the file, are straight lines × 1.5 | Calculated beforehand: Romu — chat Claude 2026-12-24 ("go"). The factor and the missing places: PROPOSED (needs Romu), with Q6 | 2026-12-24 | Straight lines everywhere: 26% of routes over 35 min (section 3). An online routing service: would receive the visitor's position |
| 5 | Walking speed 4.5 km/h | PROPOSED (needs Romu), Q1 | 2026-12-24 | See Q1 |
| 6 | The route uses only the places shown by the check boxes and filters; a change computes it again from the current position and goes back to its first place | Uses only the places shown: Romu — chat Claude 2026-12-24 ("go"). Computed again at once: PROPOSED (needs Romu), Q7, from his rule that the page follows the filters | 2026-12-24 | Keeping the old route: it would show works the map hides |
| 7 | With fewer than 3 places in reach, the button is disabled and a line says why | Romu — chat Claude 2026-12-24 ("go") | 2026-12-24 | Hiding it |
| 8 | "Directions" opens the phone's map app with the work as destination and no start | PROPOSED (needs Romu), Q3 for which app | 2026-12-24 | Giving the start in the link: would send the position |
| 9 | Street data: Overture Maps, transportation theme, read with `hyparquet` and `hyparquet-compressors` (MIT, development dependencies). Licence ODbL, credited on the About page and in the file | https://docs.overturemaps.org/attribution | 2026-12-24 | OpenStreetMap's Overpass service: not reachable from the cloud container that does the ingest |
| 10 | The line between places is dotted and straight: it shows the order, not the streets | PROPOSED (needs Romu), Q7, as drawn in the mockup | 2026-12-24 | Real paths: many times more data to ship |
| 11 | During a route, a photo opens over the map, on the same screen, with "Close"; the phone's back gesture closes it too | PROPOSED (needs Romu), Q8 | 2026-12-24 | The photo's own page in a new tab (revision 1): an app has no tabs. That page in place of the map: it has no "back" control, and the map starts again |
| 12 | The route is saved on the device at each step (`localStorage`): photo ids, current place, time. It can be continued for 3 hours | PROPOSED (needs Romu), Q5 | 2026-12-24 | `sessionStorage`: ends with the browser session, which the phone can end. Saving only when leaving: the phone may give no warning (section 3) |

## 6. Out of scope

- Other durations, one-way routes, planning a walk from home (no position).
- Drawing the streets to take; turn-by-turn directions on the site.
- Moving to the next place by itself when the visitor arrives: "Next" is pressed.
- Offline use: opening the app or loading map tiles without a network. Sharing a route. Moving a route from a browser to the installed app.
- Changing the order or removing a place by hand.

## 7. PR breakdown

PR 1 waits for Q6, PR 2 for Q1 and Q6, PR 3 for Q2, Q3, Q4, Q7 and Q8, PR 4 for Q2 and Q5. The breakdown below assumes the proposed answers and is revised if they differ.

**PR 1 — The distance file.**
Files: `scripts/walk-network.mjs` (new: network and distances, no package needed), `scripts/walk-network.test.mjs` (new, added to `test:scripts`), `scripts/walk-distances.mjs` (new: the command, the only file that imports `hyparquet`), `src/data/walk-distances.json` (new, generated), `package.json` and lock file (command `walk-distances`, the two development dependencies), `scripts/guard-ingest.sh` (allows that one file), `.claude/skills/gallery-ingest/SKILL.md` (run the command after the build check, stage the file, step 8's rule; on failure, carry on and say so in the PR body), `docs/running-the-skills-here.md` (the guard's description).
The command reads the places through `scripts/site-map-counts.mjs`, groups them by area, reads the street segments around each area from the latest Overture release (found by listing the S3 bucket), builds the walking network (motorways and trunk roads left out), and writes the recorded places (category, coordinates) and, for each pair within a 1,125 m walk (15 minutes, the farthest a loop can use), its distance. A recorded place with no distance to another is too far from it, which differs from a place that is not recorded. The output is sorted.
Check: unit tests on a small made-up network (two works facing each other across a river with one bridge get the way round by the bridge; a motorway is not used; pairs too far apart are left out); on the committed file, no distance is shorter than the straight line by more than 5 m. `npm run test:scripts` passes without `node_modules`, as in CI. Must not break: the ingest guard on photos.

**PR 2 — Computing the route.**
Files: `src/lib/route.mjs` and `src/lib/route.d.mts` (new, pure functions: matching pins to recorded places, and the route), `src/pages/route-data.json.ts` (new: the distances by pin of this build, and for each place the address of its newest photo at 800 px, which the detail view already generates), `scripts/route.test.mjs` (new, added to `test:scripts`).
Matching: within a category, each pin takes the nearest recorded place within 25 m, and a recorded place serves one pin only; a pin without one is "not recorded" and uses straight lines × 1.5. Two recorded places that are too far apart are not put next to each other.
Method: add the place that costs the least extra time, reorder to shorten the loop, and repeat while the total stays within 30 minutes.
Check: tests on made-up places (order of a square; time limit; fewer than 3 places gives nothing; not recorded against too far; two pins near one recorded place) and on a frozen copy of today's Nantes places (100 fixed starts: at most 30 minutes estimated, no place twice, the same result on each run). Today's distances are estimated at under 10 KB gzip, and the photo addresses add to that; the total is measured by hand in this PR. Nothing visible changes.

**PR 3 — The route on the map page.**
Files: `src/components/MapPage.astro` (button in the message line, card, list, styles), `src/lib/route-client.ts` (new), `src/lib/near-me-client.ts` (hands over the position and the shown places; hides its message and list during a route), `src/lib/site-map-client.ts` (other pins dimmed, clicks and cursor during a route), `src/i18n/ui.ts` (Q2, except PR 4's texts), `src/components/AboutPage.astro` (credit, privacy), `scripts/check-route.mjs` (new) and its step in `.github/workflows/pr-checks.yml`, `scripts/check-map.mjs` (the two-line limit measures the text, not the button under it), `scripts/smoke-i18n.mjs`.
Behaviour:
- Button: the distances are loaded at the first position, and the button is disabled until then. The route is computed each time the nearby list is (first position, 25 m, toggle, filter), so the button knows beforehand if 3 places are in reach. If the distances cannot be loaded, it stays disabled with the message of Q2.
- Map: the route has its own layers above the pins and bubbles: numbered circles and diamonds at the exact positions, a light dotted line, a ring on the current place, which is drawn on top where numbers overlap. The map is framed once on the route, above the card, then the site does not move it.
- Taps: opening a route closes an open popup. During a route, a tap on a number shows its card, and the other pins and bubbles, dimmed, do not react.
- Card: "Previous" is disabled on the first place and "Next" on the last step, both still focusable (`aria-disabled`); each step is announced to screen readers once. While walking, the route does not change.
- Photo: opens in a dialog over the map; opening it adds one history step, so that the phone's back gesture closes it instead of leaving the map; the focus goes to "Close", then back to the card.
- "Directions" is a plain link out of the app; the map screen stays as it was behind it.
- "Stop" is the only control that ends the route: it brings back the message line and "Around you". Pressing "Find my location" again removes the blue dot only. Without a position, a check box or filter that hides one of the route's works stops the route.
Check (`check-route.mjs`, both locales, 390 × 800 and 1440 × 900, position in Nantes): the button is enabled once located; the card and the list show the places that `route.mjs` gives for the same position and data; "Next" to the end and back; a tap on a number shows its card, opens no popup and leaves the map still; a popup open before is closed; a 100 m move keeps the route; the photo opens, closes by its button and by going back, and the card is still on the same place; turning the location off keeps the route; "Directions" links hold the work's coordinates and never the visitor's, and are disabled on the last step; unchecking fonts removes them from the route; an artist with fewer than 3 places in all, picked from the page data, disables the button with its reason; at a position picked from the page data where one category alone has fewer than 3 places in reach, unchecking the other during a route stops it; distances unreachable shows the message; no request URL holds the coordinates; no horizontal scroll; the card covers no numbered place when the route opens; the controls are at least 44 px high; `/route-data.json` is under 40 KB gzip, with a printed warning from 20 KB. Must not break: `check-map.mjs`, `check-pwa.mjs`, the 50,000-byte limit.

**PR 4 — Continuing the route.**
Files: `src/lib/route-client.ts`, `src/lib/route.mjs` (what is saved, read back and refused, with its tests in `scripts/route.test.mjs`), `src/components/HomePage.astro` (the button), `src/components/MapPage.astro` and `src/i18n/ui.ts` (texts, privacy, changelog), `scripts/check-route.mjs`, `scripts/smoke-i18n.mjs`.
Behaviour: saved when the route starts and at each step. The map screen shows a saved route at once, at the same place, without asking for the position; "Find my location" brings the dot back and keeps the route. Without the start, the line begins at the first work and ends at the last, whose next step is "End of the route"; the first card shows no distance until the visitor is located, then the straight line × 1.5. The home screen shows "Continue your route" only while one is saved: it is not a disabled control, since there is nothing to continue otherwise. A saved route that is over 3 hours old, unreadable, or left with fewer than 3 works on the site is erased. If the browser refuses to save, the route works without it.
Check (`check-route.mjs`): start a route, go to the third place, close the browser page, open the home page in the same profile: the button leads to the third place, in both locales; the saved text has only photo ids, a number and a time; "Stop", and a clock moved by 3 hours, erase it and remove the button; with storage blocked, PR 3's checks pass.
The changelog line ships with this PR, not PR 3: the route is announced once it survives a real walk.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/route-plan.md` → 0 errors (CI: plans job, on PRs that change the plan).
4. `node scripts/check-map.mjs`, `node scripts/smoke-i18n.mjs`, `node scripts/check-pwa.mjs` → pass (CI: smoke job).
5. From PR 3: `node scripts/check-route.mjs` → pass (CI: smoke job, step added by PR 3).
6. Not enforced by CI: `npm run walk-distances` (needs the street data server), and a walk with the installed app, on an iPhone and an Android phone, once PR 3 is deployed (there is no test site before a merge) and again after PR 4. To look at: what "Directions" opens and how to come back, whether the back gesture closes the photo, what the app shows after being closed, whether the location is asked again, and the real time against the announced one.

## 9. Risks

- The estimate is wrong on the first or last leg (river, railway between the visitor and the first work). Shows as a walk longer than announced: 4% over 35 min in the simulation. Accepted; "Directions" gives the real path and time.
- The street data lacks a passage, or has a closed one. Shows as an odd order. Running the command again takes the latest data.
- The distance file is not updated after an ingest. From PR 2, the new places use straight lines × 1.5, so the route still works but can be too long near an obstacle. The tests do not fail on it, so that photos can be published from the phone; `walk-distances` prints the places it adds. Wall changes (`gallery-walls`) cannot carry the file, so they wait for the next ingest.
- Two open ingest PRs both rewrite the distance file and conflict. From PR 1, the ingest instructions say: keep the file of `main` and run the command again.
- The file grows faster than the number of places. `check-route.mjs` warns from 20 KB and fails at 40 KB; the 15-minute limit can then be lowered.
- The street data moves or changes format. Only the command fails; the site keeps the committed file.
- A pin moves when photos are added to its group. From PR 2, pins are matched to the file by category and distance (25 m), not by number.
- Between PR 3 and PR 4, a route is lost if the phone closes the app. The feature is not announced before PR 4.
- The saved list shows which area the visitor walked in, to someone holding the unlocked phone. From PR 4: erased at "Stop" and refused after 3 hours; if the app is not opened again, the text stays on the phone until it is.
- The card hides part of the map on a small phone. `check-route.mjs` asserts from PR 3 that no numbered place is under it when the route opens.
- An older iPhone may not know the new Apple Maps links, documented for iOS 18.4 and later (https://developer.apple.com/documentation/mapkit/unified-map-urls). UNVERIFIED: what earlier versions do. The link holds only the work's position, so the worst case is a map in a browser view. Fallback: Google Maps for everyone (Q3).
- Rollback: revert PR 4, then PR 3. PRs 1 and 2 show nothing on their own. A route saved before the revert stays on the phone, unread.

## 10. Evidence log

```evidence
rg -n 'ClientRouter|ViewTransitions' src → 0
rg -n 'never sends or stores' src/i18n/ui.ts → 2
rg -n '"display": "standalone"' public → 2
rg -n 'addNearMe|createNearby' src → 5
rg -n 'map\.nearby|map\.locate' src/i18n/ui.ts → 26
rg -n site-map-message src → 12
rg -n 'walk|overture|hyparquet' src/lib src/components scripts package.json .github → 0
rg -n 'sessionStorage|localStorage' src/lib src/components src/pages → 0
rg -n 'lines > 2' scripts/check-map.mjs → 2
rg -n 'content/(fonts|streetarts)' scripts/guard-ingest.sh → 3
```

Excerpts and notes:

- `rg -n 'addNearMe|createNearby' src`: two definitions, the import and the call in `src/lib/site-map-client.ts`, and `createNearby`'s call.
- External pages read on 2026-12-24: Google Maps links (https://developers.google.com/maps/documentation/urls/get-started), where the start is optional and "Defaults to most relevant starting location, such as device location, if available"; Apple Maps links, where leaving off `source` starts from the person's current location; Overture's attribution page (D9).
