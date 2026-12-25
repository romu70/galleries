# Implementation plan — Discovery journey, step 2: the 30-minute route

Revision 2 (2026-12-24): after two comments by Romu on revision 1: "in the context of a pwa, there is no such page", then "can we open a photo in sheet, sort of?". The journey is described as lived in the installed app, with no tabs, address bar or reload button. A photo opens in a sheet over the map (Q8, D11, PR 4); the route is saved on the device and can be continued (Q5, D12, D13, PR 5). A route leaves out works that were painted over (Romu's rule, D14). All questions answered. Re-baselined after #196 and corrected after two more separate reviews.
Update after PR 1 (#197): re-baselined; the file measured, the method of PR 2 completed.
Update after PR 2 (#198), in PR 3: re-baselined; PR 3 says when the distances are loaded, that they must be of the same version of the map, and how the route is framed on a phone held sideways.
Update after PR 3 (#199), in PR 4: re-baselined; a small phone frames the route above the card; the second tap of a double tap is ignored after the sheet has closed; the card and the sheet name an artist the same way.
Update after PR 4 (#200), in PR 5: re-baselined; a map left open for more than 3 hours ends the route when the app comes back into view; a filter used while the distances load is applied once they are here.
Revision 1 (2026-12-24): initial plan, from the chat with Romu on 2026-12-24 (duration, layout B of three interactive mockups, and "go" on the assumptions listed with them), corrected after a separate review before the PR was opened. Questions and answers in section 4.

## 1. Goal

Second step of the discovery journey (`docs/nearby-plan.md` D1): from where I stand, the site suggests a walk of about 30 minutes through several of the works shown on the map, and guides me from one to the next. The route starts and ends at my position. It is computed in the browser, from walking distances between the works that are calculated beforehand and shipped with the site. Turn-by-turn directions are left to the phone's map app, through a link.

The journey is designed for the installed app (`docs/pwa-plan.md`) and works the same in a browser. In this plan, a "screen" is what the visitor sees; "page" is kept for a file of the site. The walk, in the app:

1. The visitor opens the map screen, presses "Find my location", then "Suggest a 30-minute route".
2. The first place shows in a card over the map. A tap on its photo opens a sheet over the map, with the photo large; closing it leads back to the same place.
3. "Directions" switches to the phone's map app. The visitor walks, comes back to Street Galleries, looks at the work, and presses "Next".
4. If the phone has closed Street Galleries meanwhile, the visitor finds the route again at the same place: on the map screen, or through "Continue your route" on the home screen.
5. After the last work, the card points back to the start. "Stop" ends the route and erases it from the phone.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] One command writes the walking distances between the places of the map, from open street data; the ingest instructions run it when photos are added.
- [PR 2] From a position and the places shown, a pure function returns an ordered loop of at least 3 places whose estimated time is at most 30 minutes, 2 minutes per place included, or nothing.
- [PR 3] Once located, "Suggest a 30-minute route" shows the numbered route on the map and a card with one place at a time: photo, who made it, distance and walking time from the previous place, previous, "Directions" and "Next", and "Stop" (D2). The full list is below the map, in place of "Around you".
- [PR 3] The route uses only the places the map shows; a change of check box or filter computes it again (D6). With fewer than 3 places, the button is disabled and a line says why (D7).
- [PR 3] The route leads only to works not painted over since by another artist, and the count of 3 places follows the same rule (D14).
- [PR 3] No request URL contains the visitor's coordinates (phase 2 D4), and no "Directions" link does either.
- [PR 4] A photo of the route opens in a sheet over the map and closes by its button, a tap above it, Escape, or the phone's back gesture, without leaving the route (D11).
- [PR 5] After the visitor leaves the map screen in any way (menu, change of language, app closed by the phone), the route can be continued at the same place for 3 hours after its last step. Neither the position nor the distances to and from it are saved (D12).
- [every PR] The checks of `check-map.mjs` still pass, with the changes that PR 3 names.

## 2. Baseline

Verified against main @ cd132bf on 2026-12-25.

## 3. Current state

- Near me and the nearby list: `src/lib/near-me-client.ts`. `addNearMe` (`src/lib/near-me-client.ts:147`) watches the position and frames the map once, on the first position and the 3 nearest places (`src/lib/near-me-client.ts:270`). `refresh` (`src/lib/near-me-client.ts:231`) sorts the shown places and fills the message line and the list; it runs again each 25 m (`src/lib/near-me-client.ts:18`) and, through the function `addNearMe` returns (`src/lib/near-me-client.ts:314`), after each toggle or filter change.
- A place: `ShownPlace` (`src/lib/site-map-client.ts:94`) holds its category, its index, its position and its popup (photos newest first, thumbnail 160 px wide, `src/components/MapPage.astro:69`). `shownPlaces` (`src/lib/site-map-client.ts:394`) lists those of the categories shown, filters applied. A filter shows street art only (`src/lib/site-map-client.ts:406`).
- Message line: `src/components/MapPage.astro:179`, hidden until the visitor presses "Find my location". `check-map.mjs` fails when it takes more than two lines (`scripts/check-map.mjs:1163`, `scripts/check-map.mjs:1263`).
- Map drawing: pins are map layers, grouped in bubbles up to zoom 15 (`src/lib/site-map-client.ts:78`), so a route's places can be hidden inside bubbles. The style is dark (`src/lib/map-loader.ts:24`) and its text font is Noto Sans Regular (`src/lib/site-map-client.ts:76`).
- Pins are built at page build time by `buildSiteMapPins` (`src/components/MapPage.astro:47`). A pin's index and position can change when photos are added: a group of photos sits at its newest photo's position, a wall at the wall's own (`src/lib/artist-map.mjs`, `buildPins`).
- Page size: 29,266 bytes gzip (`dist/map/index.html`) and 29,565 (`dist/fr/map/index.html`), level 9 as in `check-map.mjs`, built on 2026-12-24; the limit is 50,000 (`scripts/check-map.mjs:72`).
- Content: 226 street art and 107 fonts places (`node scripts/site-map-counts.mjs`).
- Ingest: `scripts/guard-ingest.sh` refuses a staged file outside the two gallery folders, the distance file excepted (`scripts/guard-ingest.sh:39`).
- Clicks on the map: one handler (`src/lib/site-map-client.ts:288`) looks for pins and bubbles and opens a popup, which takes the focus and can move the map. With both categories shown, pins are drawn 18 px aside below zoom 16.
- CI's plans job runs `npm run test:scripts` without `npm ci` (`.github/workflows/pr-checks.yml`), so those tests cannot import a package.
- The installed app: `display` is `standalone` and it starts on the home page of its language (`public/manifest.webmanifest`, `public/fr/manifest.webmanifest`); there is no service worker. The home screen links the two galleries, not the map, which is reached through the menu (`src/components/HomePage.astro`).
- Photo pages have no "back" control of their own (`src/components/PhotoPage.astro`), and going to one unloads the map page: the site has no client-side navigation (Evidence log). So the menu, a link and the change of language also end what the map screen holds in memory; the change of language keeps only `artist`, `q` and `show` (`src/components/LanguageSwitcher.astro:41`).
- What a sheet can reuse: the gallery's detail view is already a layer over the screen on phones, with photo, place, artist or style, date and "Close" (`src/components/Detail.astro`); it has no history step, so the back gesture leaves the gallery. The same component makes each photo's page (`variant="page"`), about 10 KB of HTML, which holds everything a sheet needs. The words "Close" and the field names exist in both languages (`detail.close`, `detail.date`).
- Walls: a street art photo can name its wall (`src/content.config.ts:30`), and a wall is one painted surface; several photos of the same work are each a step on it (`.claude/skills/gallery-walls/SKILL.md`). 67 of the 436 photos have one, on 18 walls, 17 of them with 2 photos or more. 25 photos show an artist who is not on the latest photo of their wall, among them 6 whose latest photo is by an unknown artist. One wall has two photos on its latest date (reze-w005), with different tags. The map's data does not carry the wall (`src/components/MapPage.astro:69`).
- What the data does not say: of the 55 places that hold several photos without a wall, 39 have photos with different tags. Those are works within 15 m of each other, side by side or one over the other: nothing records which.
- Photo ids: 43 ids exist in both collections, so an id alone does not name a photo.
- The site tells visitors that it "never sends or stores" their position (`src/i18n/ui.ts:126`, and the About page's privacy text).
- Walking distances: `npm run walk-distances` writes `src/data/walk-distances.json` since PR 1 (#197): 333 places, 3,006 distances. Since PR 2 (#198), `src/lib/route.mjs` computes the route and `/route-data.json` (`src/pages/route-data.json.ts`) holds the distances of the map's pins. Since PR 3 (#199), `src/lib/route-client.ts` shows the route: button, card, list, numbers on the map. Since PR 4 (#200), `src/lib/photo-sheet.ts` opens a photo of the route in a sheet. Nothing uses the browser's storage (Evidence log).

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

With the code of PR 2, on the same 300 Nantes starts: 2.1% really over 35 min, worst 38 min, 7 places in the median, 14 starts without a route.

With the last method, 5% of the Nantes starts have fewer than 3 places. In Naples, all three stay at 3% or less over 35 min. Reading the street data of Nantes with `hyparquet` 1.35.3 in Node took 16 s and gave 32,636 segments, the same number as a separate reading in Python.

## 4. Open questions

None. Romu approved the plan on 2026-12-24 (decision card: "Approve, keep the works only"), with the proposals listed beside the card. The answers:

- **Q1. Walking speed.** 4.5 km/h. Slower would give fewer places, faster a tighter 30 minutes.
- **Q2. Visible strings, EN / FR.** The table below.
- **Q3. Which map app "Directions" opens.** Apple Maps on iPhone, iPad and Mac, Google Maps elsewhere. Not chosen: Google Maps for everyone, simpler, but on an iPhone without that app the directions open in a browser view inside Street Galleries.
- **Q4. The last step, "Back to your start".** the card shows its distance and time, with "Directions" disabled: the link would send the visitor's coordinates to Apple or Google, against phase 2 D4. The blue dot and the line on the map show the way.
- **Q5. What is saved on the phone.** Without saving, the route is lost as soon as the visitor leaves the map screen, or when the phone closes the app during a walk. save the works in order, the one reached, the filters and the time of the last step, on the device only; erase them at "Stop", or when the home or map screen is opened more than 3 hours after the last step; say so in the privacy texts (Q2), since this shows roughly where the visitor walked. The start is not saved, so a continued route ends at its last work, without "Back to your start". Not chosen: (b) also save the start, so the loop stays complete: the texts could no longer say that the position is never stored; (c) save nothing, and suggest a new route each time.
- **Q6. The distance file.** Answered on 2026-12-24: the ingest updates it; if that fails, the photos are published anyway (D4).
- **Q7. Two details of the display.** (a) changing a check box or a filter during a route computes a new one at once, from the current position, and goes back to its first place; if fewer than 3 places are left, the route stops and the disabled button shows its reason (D6). If the position is not known at that moment, the route stops with a line saying why. (b) The line between places is dotted and straight, as in the mockup: it shows the order, not the streets (D10).
- **Q8. The photo sheet.** a tap on the photo in the card, or on a photo in the list, raises a sheet from the bottom of the screen, over the map: photo large, place, artist or style, date, "Close". It leaves a strip of the screen visible at the top. It has no other link: the artist's page, the wall over time and "Share" stay in the gallery, because they lead away from the route. Not included: dragging the sheet down to close it. The photos opened from an ordinary pin, outside a route, do not change in this plan; the same sheet could serve them next.
- **Q9. Saying that painted-over works are left out.** The map and "Around you" still show them, so an artist can have 3 places on the map and a disabled button (today KORsé and Urocki, with 3 places each, of which 1 and 2 still count). one more line, only when a work was left out (Q2), under the button or the list's summary; the map and "Around you" do not change (D15).

| Where | EN | FR |
|---|---|---|
| Button | Suggest a 30-minute route | Proposer un parcours de 30 minutes |
| Too few places | Fewer than 3 places for a 30-minute route from here. | Moins de 3 lieux à portée d'un parcours de 30 minutes. |
| Distances could not be loaded | The route could not be calculated. | Le parcours n'a pas pu être calculé. |
| Card, position | {n} of {count} · {minutes} min in all | {n} sur {count} · {minutes} min en tout |
| Card, position, continued route | {n} of {count} | {n} sur {count} |
| Card, position, last step | End of the route | Fin du parcours |
| Card, leg | {distance} · {minutes} min walk | {distance} · {minutes} min à pied |
| Card, controls | Previous place / Directions / Next / Stop | Lieu précédent / Itinéraire / Suivant / Arrêter |
| Card, link to the list | All {count} places ↓ | Les {count} lieux ↓ |
| Last step | Back to your start | Retour au point de départ |
| Painted-over works left out | Works since painted over are left out. | Les œuvres recouvertes depuis sont laissées de côté. |
| Route stopped by a filter, position unknown | Route stopped. Press “Find my location” for a new one. | Parcours arrêté. Appuyez sur « Me localiser » pour en obtenir un autre. |
| Home screen, and map opened with other filters | Continue your route | Continuer votre parcours |
| Photo sheet | See the photo: {name} / Photo viewer (existing) / Close (existing) | Voir la photo : {name} / Visionneuse de photos (existing) / Fermer (existing) |
| Privacy, About page and below the map | During a route, its works, the one you have reached, the filters and the time are kept on your device, not your position. They are erased when the route is stopped, or when you open the home or map screen more than 3 hours later. | Pendant un parcours, ses œuvres, celle où vous êtes arrivé, les filtres et l'heure sont gardés sur votre appareil, pas votre position. Ils sont effacés quand le parcours est arrêté, ou quand vous ouvrez l'accueil ou la carte plus de 3 heures après. |
| List heading | 30-minute route | Parcours de 30 minutes |
| List summary | {count} places, {distance}, about {minutes} min with 2 min at each place. | {count} lieux, {distance}, environ {minutes} min dont 2 min par lieu. |
| List summary, continued route | {count} places | {count} lieux |
| About page, privacy | The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. | Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. |
| About page, credit | Walking distances: © OpenStreetMap contributors, available under the Open Database License. Data from TomTom. Through Overture Maps. | Distances à pied : © les contributeurs d'OpenStreetMap, sous licence Open Database License. Données de TomTom. Via Overture Maps. |
| Changelog | Added a suggested 30-minute route on the map | Ajout d'un parcours suggéré de 30 minutes sur la carte |

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | One fixed duration, 30 minutes, with no selector | Romu — chat Claude 2026-12-24 ("let's start with a 30 mns duration") | 2026-12-24 | A choice of 30, 60 or 90 minutes, or a number of works: maybe later |
| 2 | Layout B: a card over the map shows one place at a time, and the full list is below the map | Romu — chat Claude 2026-12-24 (decision card: "B: One place at a time") | 2026-12-24 | A, the list below the map only: scrolling while walking. C, a strip of photos |
| 3 | The 30 minutes include 2 minutes at each place, and the walk returns to its start | Romu — chat Claude 2026-12-24 ("go") | 2026-12-24 | One way: about 2 more places, but ends elsewhere |
| 4 | Walking distances between works are calculated beforehand and shipped with the site. The legs from and to the visitor, and those of a place missing from the file, are straight lines × 1.5 | Romu — chat Claude 2026-12-24 ("go" for the calculation beforehand, "ok" for the update at ingest and publishing the photos if it fails). The factor 1.5 comes from the simulation in section 3 | 2026-12-24 | Straight lines everywhere: 26% of routes over 35 min (section 3). An online routing service: would receive the visitor's position |
| 5 | Walking speed 4.5 km/h | Romu — chat Claude 2026-12-24 (decision card: "Approve, keep the works only") | 2026-12-24 | See Q1 |
| 6 | The route uses only the places shown by the check boxes and filters; a change computes it again from the current position and goes back to its first place | Uses only the places shown: Romu — chat Claude 2026-12-24 ("go"). Computed again at once: the same day's decision card, "Approve, keep the works only", Q7, from his rule that what is shown follows the filters | 2026-12-24 | Keeping the old route: it would show works the map hides |
| 7 | With fewer than 3 places in reach, the button is disabled and a line says why | Romu — chat Claude 2026-12-24 ("go") | 2026-12-24 | Hiding it |
| 8 | "Directions" opens the phone's map app with the work as destination and no start | Romu — chat Claude 2026-12-24 (decision card: "Approve, keep the works only") | 2026-12-24 | Giving the start in the link: would send the position. No travel mode in the link: Google may then propose another one than walking |
| 9 | Street data: Overture Maps, transportation theme, read with `hyparquet` and `hyparquet-compressors` (MIT, development dependencies). Licence ODbL, credited on the About page and in the file | https://docs.overturemaps.org/attribution | 2026-12-24 | OpenStreetMap's Overpass service: not reachable from the cloud container that does the ingest |
| 10 | The line between places is dotted and straight: it shows the order, not the streets | Romu — chat Claude 2026-12-24 (decision card: "Approve, keep the works only") | 2026-12-24 | Real paths: many times more data to ship |
| 11 | During a route, a photo opens in a sheet over the map; the phone's back gesture closes it too | Romu — chat Claude 2026-12-24 ("can we open a photo in sheet, sort of?"). Its content and ways to close: the same day's decision card, "Approve, keep the works only", Q8 | 2026-12-24 | The photo's own page in a new tab (revision 1): an app has no tabs. That page in place of the map: it has no "back" control, and the map starts again |
| 12 | The route is saved on the device at each step (`localStorage`): works as category and photo id, the one reached, the map's `artist`, `q` and `show`, the time. It can be continued for 3 hours after its last step | Romu — chat Claude 2026-12-24 (decision card: "Approve, keep the works only") | 2026-12-24 | `sessionStorage`: ends with the browser session, which the phone can end. Saving only when leaving: the phone may give no warning (section 3) |
| 13 | A saved route comes back at once when the map opens with the same filters. With others, the map obeys them, and "Continue your route" brings back the route with its own filters | Romu — chat Claude 2026-12-24 (decision card: "Approve, keep the works only") | 2026-12-24 | Showing the route at once in every case: it would show works the filters hide |
| 14 | A photo with a wall counts for the route if it is of the latest date of its wall, or if all its artists are known and are also on that date's photos; otherwise it is painted over. A later photo by an unknown artist counts as painted over. A photo with no wall counts as still there. A place counts if one photo that matches the filters counts; the newest of those is shown | Romu — chat Claude 2026-12-24 ("the route calculation should ignore a painting of that artist if it lays on a wall which have a been repainted by another artist"). The search, the unknown artist and two photos of the same day are applications of it | 2026-12-24 | Guessing from the distance between photos: works side by side would be dropped. Only the latest date: a search on a year would drop a wall repainted by the same artist |
| 15 | The map and "Around you" still show painted-over works; the route says when it leaves some out | Romu — chat Claude 2026-12-24 (decision card: "Approve, keep the works only") | 2026-12-24 | Removing them from the map too: they are the history of the wall |

## 6. Out of scope

- Phase 2: a link on each step to report that a work is gone or to send a new photo (Romu, 2026-12-24: "ok, keep this for a phase 2"). Until then, a work painted over without a new photo in the gallery is still proposed.
- Other durations, one-way routes, planning a walk from home (no position).
- Drawing the streets to take; turn-by-turn directions on the site.
- Moving to the next place by itself when the visitor arrives: "Next" is pressed.
- Offline use: opening the app or loading map tiles without a network. Sharing a route. Moving a route from a browser to the installed app.
- The same sheet for ordinary pins and for the gallery, whose detail view does not close with the back gesture.
- Changing the order or removing a place by hand.

## 7. PR breakdown

All questions are answered (section 4).

**PR 1 — The distance file.**
Files: `scripts/walk-network.mjs` (new: network and distances, no package needed), `scripts/walk-network.test.mjs` (new, added to `test:scripts`), `scripts/walk-distances.mjs` (new: the command, the only file that imports `hyparquet`), `src/data/walk-distances.json` (new, generated), `package.json` and lock file (command `walk-distances`, the two development dependencies), `scripts/guard-ingest.sh` (allows that one file), `.claude/skills/gallery-ingest/SKILL.md` (run the command after the build check, stage the file, step 8's rule; on failure, carry on and say so in the PR body), `docs/running-the-skills-here.md` (the guard's description).
The command reads the places through `scripts/site-map-counts.mjs`, groups them by area, reads the street segments around each area from the latest Overture release (found by listing the S3 bucket), builds the walking network (motorways and trunk roads left out), and writes the recorded places (category, coordinates) and, for each pair within a 1,125 m walk (15 minutes; with 3 places a leg can take at most about 12, the rest is margin), its distance. The file also holds the credit line required by the licence. A recorded place with no distance to another is too far from it, which differs from a place that is not recorded. The output is sorted.
Check: unit tests on a small made-up network (two works facing each other across a river with one bridge get the way round by the bridge; a motorway is not used; pairs too far apart are left out); on the committed file, no distance is shorter than the straight line by more than 5 m. `npm run test:scripts` passes without `node_modules`, as in CI. Must not break: the ingest guard on photos.

**PR 2 — Computing the route.**
Files: `src/lib/route.mjs` and `src/lib/route.d.mts` (new, pure functions: works still there (D14), matching pins to recorded places, and the route), `src/pages/route-data.json.ts` (new: the distances by pin of this build, with the credit line), `scripts/route.test.mjs` (new, added to `test:scripts`).
Matching: within a category, pins and recorded places within 25 m of each other are paired from the closest pair to the farthest, each used once, so the order of the pins does not matter; a pin without one is "not recorded" and uses straight lines × 1.5. Two recorded places that are too far apart are not put next to each other.
Method: from the nearest place, add the place that costs the least extra time, reorder to shorten the loop, and repeat while the total stays within 30 minutes. If that gives fewer than 3 places, start again from the next nearest one, because the nearest can be cut off from the others.
Check: tests on made-up places (order of a square; time limit; fewer than 3 places gives nothing; not recorded against too far; two pins near one recorded place, in both orders) and on works still there (painted over by another artist, by an unknown one, photographed twice, repainted by the same artist and found by a search on the older year, one of two artists left, two photos on the latest day, no wall), and a frozen copy of today's Nantes places (100 fixed starts: at most 30 minutes estimated, no place twice, the same result on each run). The Nantes test also fixes the total number of places of the 100 routes, so that a change that makes routes poorer fails. The file is 11 KB gzip on 2026-12-24. Nothing visible changes.

**PR 3 — The route on the map screen.**
Files: `src/components/MapPage.astro` (button in the message line, card, list, styles), `src/lib/route-client.ts` (new), `src/lib/place-text.ts` (new: what the list and the route write the same way), `src/lib/pins-version.ts` (new) and `src/pages/route-data.json.ts` (the key of the pins), `src/lib/near-me-client.ts` (hands over the position and the shown places; hides its message and list during a route), `src/lib/site-map-client.ts` (other pins dimmed, clicks and cursor during a route), `src/i18n/ui.ts` (Q2, except the texts of PRs 4 and 5), `src/components/AboutPage.astro` (credit, privacy), `scripts/check-route.mjs` (new) and its step in `.github/workflows/pr-checks.yml`, `scripts/check-map.mjs` (the two-line limit measures the text, not the button under it), `scripts/smoke-i18n.mjs`.
Behaviour:
- Button: the distances are loaded when "Find my location" is pressed, and the button is disabled until they are there. They carry a key of the map's pins: distances of another version of the map (an app left open during a deploy) count as not loaded. The route is computed each time the nearby list is (first position, 25 m, toggle, filter), so the button knows beforehand if 3 places are in reach. If the distances cannot be loaded, it stays disabled with the message of Q2.
- Map: the route has its own layers above the pins and bubbles: numbered circles and diamonds at the exact positions, a light dotted line, a ring on the current place, which is drawn on top where numbers overlap. The map is framed once on the route, above the card or, on a phone held sideways where nothing is left above, beside it, then the site does not move it, not even when the location is found again.
- Taps: opening a route closes an open popup. During a route, a tap on a number shows its card, and the other pins and bubbles, dimmed, do not react.
- Works still there: at build, the map's data marks the photos that are painted over (D14, from all the photos of the wall); the route and its count of 3 places ignore them, and the card shows the newest photo left that matches the filters. The line of Q9 shows only when a place shown on the map has no photo left that counts; an older photo ignored on a place that stays does not show it.
- Name: the artist or artists of the photo shown, not of all the photos of the place as in "Around you"; for a font, "Font".
- "All places" scrolls to the list and moves the focus there, without adding a history step.
- Card: "Previous" is disabled on the first place and "Next" on the last step, both still focusable (`aria-disabled`); each step is announced to screen readers once. While walking, the route does not change.
- The photo in the card and in the list is a picture, not a link, until PR 4.
- "Directions" is a plain link out of the app, for walking in both map apps.
- "Stop" is the only control that ends the route: it brings back the message line and "Around you". Pressing "Find my location" again removes the blue dot only. If the location is refused or lost during a route, the card shows the existing "not available" message, because the message line is hidden. A change of filter with no position stops the route with the message of Q2.
Check (`check-route.mjs`, both locales, 390 × 800 and 1440 × 900, position in Nantes): the button is enabled once located; the card and the list show the places that `route.mjs` gives for the same position and data; "Next" to the end and back; a tap on a number shows its card, opens no popup and leaves the map still; a popup open before is closed; a 100 m move keeps the route; turning the location off keeps the route, and a filter then stops it with its message; a refused location shows in the card; "Directions" links ask for walking; "Directions" links hold the work's coordinates and never the visitor's, and are disabled on the last step; unchecking fonts removes them from the route; with KORsé as filter, the button is disabled with its reason and the line of Q9; an artist picked from the page data with a painted-over work and at least 3 other places in reach of it, the position being set beside that work: a route is given, that place is not in it, and the line of Q9 shows; without a filter, that line is absent; an artist with fewer than 3 places in all, picked from the page data, disables the button with its reason; at a position picked from the page data where one category alone has fewer than 3 places in reach, unchecking the other during a route stops it; distances unreachable shows the message; no request URL holds the coordinates; no horizontal scroll; the card covers no numbered place when the route opens, phone held sideways included; a tap on the current number, drawn over others, stays on it; a pin does not react during a route; distances of another version of the map show the message; the controls are at least 44 px high; `/route-data.json` is under 40 KB gzip, with a printed warning from 20 KB. Must not break: `check-map.mjs`, `check-pwa.mjs`, the 50,000-byte limit.

**PR 4 — The photo sheet.**
Files: `src/lib/photo-sheet.ts` (new), `src/components/MapPage.astro` (the sheet, its styles, the photos of the card and list become buttons), `src/lib/route-client.ts`, `src/i18n/ui.ts`, `scripts/check-route.mjs`.
Content: the sheet opens at once with the card's small photo and name, then reads the photo's own page on the site and takes from it the large photo, the place, the artist or style and the date, as text. A known artist keeps the card's name, as the photo's page can spell it otherwise. So nothing is added to the map's data, and the sheet shows what the gallery shows. If that page cannot be read, the sheet keeps the small photo and the name. The photo is the one the card shows, filters applied.
Closing: one way for all. Opening adds a history step marked as the sheet's; "Close", Escape and a tap above the sheet go back one step, as the phone's gesture does; the sheet closes when that step is left. Only the first request to close counts, until the step has been left, and taps are ignored for 0.4 s after it, so a double tap does not leave the map nor reach what was under the sheet. A "#…" in the address is taken out on opening: the browser would move the focus to it on closing. Going forward does not open it again: when the marked step is reached with the sheet closed, or when the phone reloads the screen on it, the site goes back one step by itself, so no empty step is left. Everything else on the screen, header and menu included, is made `inert`; the sheet is outside those elements, with a transparent layer of its own over the visible strip, which receives the tap that closes it. The browser's own modal dialog (`showModal`) is not used, because it answers the phone's back gesture by itself where the browser supports it (https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/platform-controls-dismiss-dialog), which would leave the history step behind. The focus goes to "Close", then back to the photo that was tapped.
Check (`check-route.mjs`): from the card and from the list; each of the four ways to close leaves the card on the same place, the focus on the tapped photo and the history where it was, so that one more "back" leaves the map; a double tap on "Close" and a repeated Escape go back only once; forward after closing, after "Stop" and after a change of filter: no sheet, and the address still matches the map; reload with the sheet open; after a tap on "All places"; on a place that has photos by two artists, card and sheet name the same artist, with and without a filter; photo page unreachable. Must not break: `check-map.mjs`, the 50,000-byte limit.

**PR 5 — Continuing the route.**
Files: `src/lib/route-client.ts`, `src/lib/saved-route.mjs` (new: what is saved, read back and refused, with its tests in `scripts/route.test.mjs`), `src/components/HomePage.astro` (the button), `src/components/MapPage.astro`, `src/components/AboutPage.astro` and `src/i18n/ui.ts` (texts, privacy, changelog), `scripts/check-route.mjs`, `scripts/smoke-i18n.mjs`.
Behaviour:
- Saved when the route starts and at each step. The map screen brings it back at the same place (D13), framed on the route, without asking for the position. "Find my location" brings the dot back, keeps the route and does not move the map.
- Without the start, the line goes from the first work to the last, where "Next" is disabled. The first card shows no distance until the visitor is located, then the straight line × 1.5. No total time or distance is shown.
- The home screen shows "Continue your route" only while a route younger than 3 hours is saved: there is nothing to continue otherwise. It opens the map with the route's filters. The button is checked again each time the home screen comes back into view.
- After photos were added: each saved photo is looked for among all the photos of the places, two works that now share a place count once, a missing work is skipped, and if it was the current one the next one becomes current.
- Opening the map does not count as a step. A map left open is checked when the app comes back into view: more than 3 hours after the last step, the route ends.
- A route that a filter stops is erased, as with "Stop"; a filter used while the distances of a continued route load is applied once they are here; one that a filter computes again replaces the saved one. If the step reached was "Back to your start", the continued route opens on its last work. A saved work painted over since is skipped like a missing one.
- A route that is too old, unreadable, or left with fewer than 3 places is erased, and the map shows its usual message. If the distances cannot be loaded, the route is shown without its times. If the browser refuses to save, the route works without it.
Check: unit tests for each case of reading back, one with a photo id that exists in both collections. `check-route.mjs`: start a route in English, go to the third place, change the language: same place in French; close the screen, open the home page in the same profile: the button leads to the third place; a route made with a filter, then the map opened without it: the map obeys, and the button brings both back; the saved text has only the fields of D12 and no coordinates; "Stop", and a clock moved by 3 hours, erase it and remove the button; with storage blocked, the checks of PRs 3 and 4 pass.
The changelog line ships with this PR: the route is announced once it survives a real walk.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/route-plan.md` → 0 errors (CI: plans job, on PRs that change the plan).
4. `node scripts/check-map.mjs`, `node scripts/smoke-i18n.mjs`, `node scripts/check-pwa.mjs` → pass (CI: smoke job).
5. From PR 3: `node scripts/check-route.mjs` → pass (CI: smoke job, step added by PR 3).
6. Not enforced by CI: `npm run walk-distances` (needs the street data server), and a walk with the installed app, on an iPhone and an Android phone, once PR 3 is deployed (there is no test site before a merge) and again after PRs 4 and 5. To look at: what "Directions" opens and how to come back, whether the back gesture closes the sheet, what the app shows after being closed, whether the location is asked again, and the real time against the announced one.

## 9. Risks

- The estimate is wrong on the first or last leg (river, railway between the visitor and the first work). Shows as a walk longer than announced: 4% over 35 min in the simulation. Accepted; "Directions" gives the real path and time.
- A work proposed is gone: the site knows only what its photos show. From PR 3; accepted by Romu ("that's the real world"), phase 2 adds a way to report it.
- The street data lacks a passage, or has a closed one. Shows as an odd order. Running the command again takes the latest data.
- The distance file is not updated after an ingest. From PR 2, the new places use straight lines × 1.5, so the route still works but can be too long near an obstacle. The tests do not fail on it, so that photos can be published from the phone; `walk-distances` prints the places it adds. Wall changes (`gallery-walls`) cannot carry the file, so they wait for the next ingest.
- Two open ingest PRs both rewrite the distance file and conflict. From PR 1, the ingest instructions say: keep the file of `main` and run the command again.
- The file grows faster than the number of places. `check-route.mjs` warns from 20 KB and fails at 40 KB; the 15-minute limit can then be lowered.
- The street data moves or changes format. Only the command fails; the site keeps the committed file.
- A pin moves when photos are added to its group. From PR 2, pins are matched to the file by category and distance (25 m), not by number.
- Between PR 3 and PR 5, a route is lost when the visitor leaves the map screen, changes the language, or when the phone closes the app. The feature is not announced before PR 5.
- The sheet reads the photo's page, so a change of that page's structure can empty it. From PR 4, `check-route.mjs` fails if the photo, place, artist or date is missing.
- The saved list shows which area the visitor walked in, to someone holding the unlocked phone. From PR 5: erased at "Stop" and refused after 3 hours; if the app is not opened again, the text stays on the phone until it is, which the privacy text says.
- The card hides part of the map on a small phone. `check-route.mjs` asserts from PR 3 that no numbered place is under it when the route opens.
- An older iPhone may not know the new Apple Maps links, documented for iOS 18.4 and later (https://developer.apple.com/documentation/mapkit/unified-map-urls). UNVERIFIED: what earlier versions do. The link holds only the work's position, so the worst case is a map in a browser view. Fallback: Google Maps for everyone (Q3).
- Rollback: revert PR 5, PR 4, then PR 3. PRs 1 and 2 show nothing on their own. A route saved before the revert stays on the phone, unread.

## 10. Evidence log

```evidence
rg -n 'pushState|popstate|showModal' src → 2
rg -n 'ClientRouter|ViewTransitions' src → 0
rg -n 'never sends or stores' src/i18n/ui.ts → 2
rg -n '"display": "standalone"' public → 2
rg -n 'addNearMe|createNearby' src → 5
rg -n 'map\.nearby|map\.locate' src/i18n/ui.ts → 26
rg -n site-map-message src → 16
rg -n 'walk-distances' package.json scripts/guard-ingest.sh → 3
rg -n 'sessionStorage|localStorage' src/lib src/components src/pages → 0
rg -n 'lines > 2' scripts/check-map.mjs → 2
rg -n 'content/(fonts|streetarts)' scripts/guard-ingest.sh → 3
```

Excerpts and notes:

- `rg -n 'addNearMe|createNearby' src`: two definitions, the import and the call in `src/lib/site-map-client.ts`, and `createNearby`'s call.
- External pages read on 2026-12-24: Google Maps links (https://developers.google.com/maps/documentation/urls/get-started), where the start is optional and "Defaults to most relevant starting location, such as device location, if available"; Apple Maps links, where leaving off `source` starts from the person's current location; Overture's attribution page (D9).
