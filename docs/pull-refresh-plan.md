# Implementation plan — Pull down to refresh, in the installed app

Status: done (PR #214)

Revision 4 (2026-12-29): PR 1 merged as PR #214, the only PR of this plan: marked done (AGENTS.md rule 5). Romu tried the installed app after the deploy: "Perfect, it works." The device and which steps of Verification 6 were tried were not stated.
Revision 3 (2026-12-28, with PR 1): Romu asked to start the code, after the look, the texts and the check of Q3 were put to them; D2, D4 to D8 and D10 are decided.
Revision 2 (2026-12-28): after a separate review of PR #213. A touch during the fetch cancels the refresh (D10); the ring sits below the menu row on wide screens (D6); the check for a gesture of iOS itself becomes Q3; the space above the map is measured again with the map running.
Revision 1 (2026-12-28): from the chat with Romu on 2026-12-28. Romu chose pulling down over a "New photos" message, a refresh button and an automatic refresh.

## 1. Goal

In the app installed on an iPhone or iPad, pulling down from the top of a screen fetches that screen again, so new photos show without restarting the app. On the map screen, the pull starts above the map.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] In the installed app on iPhone and iPad, on every screen: with the screen at its top, one finger pulled down by 80 px or more, then lifted, loads the newest version of the screen that the host serves, even when the device holds a stored copy (D1, D2, D5).
- [PR 1] While pulling, a ring fills at the top of the screen, and covers no link of the header; it turns while the screen is fetched (D6).
- [PR 1] On the map screen, a pull that starts above the map refreshes, even when the finger ends over the map. A pull that starts on the map only moves the map (D3).
- [PR 1] Nothing is refreshed by: a shorter pull, a sideways move, two fingers, a zoomed-in screen, a screen that is scrolled down, a touch that starts in the status bar strip, a pull with the phone's menu open, with a photo open full screen on a phone, or with a sheet open ("Send photos", a photo of the route) (D4).
- [PR 1] A touch or a key while the screen is being fetched cancels the refresh, and does what it does today: a link opens, a photo opens (D10).
- [PR 1] Without a connection, the screen stays as it was and a short message says so for 4 seconds (D5, D7).
- [PR 1] After a refresh, the search and the artist filter of Street Art, the filters of the map, and a route in progress are still there (Current state).
- [PR 1] In a browser, and in the app installed on Android or a computer, nothing changes (D1).

## 2. Baseline

Verified against main @ b83848b on 2026-12-28.

## 3. Current state

- The photos of a screen are in its HTML, made at build time: the galleries read the collections in `src/components/StreetartPage.astro:9` and `src/components/FontsPage.astro:10`, the map in `src/components/MapPage.astro:26`. No script reloads a page and there is no service worker (Evidence log), so an open screen keeps its photos until it is loaded again.
- One layout serves the 7 page components (Evidence log). It adds the class `standalone` to the root element in the installed app on iPhone and iPad only (`src/layouts/Page.astro:61`), and `gallery.css` uses it to keep at least 24 px free under the status bar (`src/styles/gallery.css:18`).
- What a loaded screen restores: Street Art reads `?q=` and `?artist=`, which it writes at each change (`src/components/Gallery.astro:161`); the map does the same for its filters (`src/lib/site-map-client.ts:544`); a route is kept on the device for 3 hours after the last step (`src/lib/saved-route.mjs:7`) and brought back by `src/lib/route-client.ts:342`.
- What it does not restore: an artist filter on Fonts, which is not in the address (`src/components/Gallery.astro:148`); an open photo; the place and zoom of the map, which opens again on its first view, and an open pin; the visitor's position on the map, and so the start of a route (`src/lib/saved-route.mjs:79`).
- On a phone an open photo covers the screen, and the body has the class `detail-open` (`src/components/Gallery.astro:485`). From 768 px wide the class is set too, but the photo opens inside the page. An open sheet makes the rest of the screen `inert` (`src/lib/sheet.ts:92`).
- Touch code today: `touchstart` in the language switcher (`src/components/LanguageSwitcher.astro:51`) and `touchmove` in the sheets (`src/lib/sheet.ts:84`). The map takes one-finger moves; the artist page's map leaves them to the page (`src/lib/artist-map-client.ts:60`).
- The map's frame also holds the route card, the message line, the pin popups and the "No photos match" panel (`src/components/MapPage.astro:202`).
- Space above the map, measured on the built site in Chromium, with the 24 px strip of the installed app and an empty map style, as the tile server is out of reach here:

| Width emulated | Map starts at | Room to start a pull, below the strip |
|---|---|---|
| 390 px (iPhone upright), EN and FR | 176 px, 224 with two filters | 152 px or more |
| 320 px (small iPhone), EN and FR | 176 px, 224 with an artist, 252 with two filters in French | 152 px or more |
| 744 px (iPad mini upright) | 128 px | 104 px |
| 834 and 1194 px (iPad), 844 px (iPhone sideways) | 164 px | 140 px |

  The finger starts in that area and can continue over the map, so the 80 px do not have to fit in it.

A trial of the gesture, added to the built site in a throwaway copy and driven by touch events in Chromium (2026-12-28), with pages served with `Cache-Control: max-age=600`:

| Trial | Result |
|---|---|
| 140 px pull on Street Art with `?q=nantes`, home, About, Fonts, an artist page, French Street Art, above the map; on an iPad | refreshed, newest version, search kept |
| 50 px pull; sideways; scrolled down; photo open on a phone; menu open; "Send photos" open; start on the map; start at 10 px from the top | stayed |
| Start on the route card, over the map | stayed |
| During a slow fetch: tap on a photo; tap on "See on the map" | the photo opened; the map opened; no refresh |
| During a slow fetch: a second pull | refreshed |
| Offline | stayed, message shown |
| Same page, not installed | no gesture |

Outside sources, read on 2026-12-28:

- An iOS guide says that Apple does not document which gestures an installed app has, advises to design as if there were none, and notes that there is no reload button either (https://progressivewebapps.com/platforms/ios-safari/). It advises a visible refresh button instead of the gesture; Romu chose the gesture (D1).
- GitHub Pages is reported to send `max-age=600` on HTML, a header that a repository cannot change (https://asset.plus/guides/github-pages-cache-busting/).
- UNVERIFIED: the headers of streetgalleries.art, which this cloud workspace cannot reach. To verify: `curl -sI https://streetgalleries.art/streetart/` from a computer.
- UNVERIFIED: that iOS and iPadOS give no pull to refresh of their own in the installed app (Q3).

## 4. Open questions

None. Answered by Romu in chat on 2026-12-28 ("Ok, so you can start coding"), in reply to a message that asked to build the gesture only if these three points held:

- Q1, the ring and its place, as on the mockup (`refresh/pull-to-refresh-mockup.png` in the project files): approved.
- Q2, the texts: approved. Offline message: EN "No connection" / FR « Pas de connexion ». Changelog line: EN "In the app installed on iPhone or iPad, pull down to refresh" / FR « Dans l'application installée sur iPhone ou iPad, tirez vers le bas pour actualiser ».
- Q3, a gesture of iOS itself: Romu saw no spinner in the installed app, but a lag of a few seconds. The test proposed was to choose an artist on Fonts and pull: a reload clears that filter. Romu's answer is read as "the filter stayed"; the result itself and the device were not stated. After the deploy of PR 1, Romu said that it works, and did not mention a double refresh.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Pulling down refreshes the screen, in the installed app on iPhone and iPad | Romu — chat Claude 2026-12-28 ("I do prefer the pulling down") | 2026-12-28 | A "New photos" message, a menu button, an automatic refresh: Romu prefers the usual gesture. Adding ours in browsers or on Android: where the system has its own, the screen would refresh twice |
| 2 | Every screen has it, through the one layout; it refreshes the screen shown, not the others | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | Only the galleries and the map: one more rule to know. Another screen opened within 10 minutes of its last visit can still come from the device; pulling there refreshes it |
| 3 | On the map screen, the pull starts above the map | Romu — chat Claude 2026-12-28 ("triggered at the top of the app (above the map itself)") | 2026-12-28 | Starting on the map: a pull there moves the map. The same rule applies to an artist page's map |
| 4 | The gesture is ignored in the cases of section 1, and when it starts in a text field. The strip kept under the status bar is left to the system, whose own swipe down from the top edge opens the notifications | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | Closing the photo or the sheet by the same pull: another feature. Ignoring the photo opened inside the page on an iPad too: the pull would do nothing, with no visible reason; it refreshes, and the photo closes |
| 5 | On release, the page is first fetched with `cache: "no-cache"`, read to its end, 10 seconds at most; only when that works does `location.reload()` run | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | Reloading at once: offline, the installed app would lose its screen, with no address bar to come back. Replacing the photos in place: the scripts of each screen would have to start again |
| 6 | A white disc of 40 px with a ring, centred, below the status bar strip: on the header's row on phones, between the menu button and the languages; below that row from 768 px wide, where a centred disc would cover the "About" link; no text; when nothing is new, the same screen comes back without a message. With reduced motion, the ring does not turn | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | A "Nothing new" message: other apps show none, and it needs a comparison of versions |
| 7 | Offline message as in Q2, read by screen readers (`role="status"`) | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | No message: the pull would seem broken. A page that takes over 10 seconds, or an error of the host, shows the same message: a second text for rare cases |
| 8 | The touch listeners are passive: the page keeps its own movement under the finger | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | Blocking the page's movement: it can slow down scrolling |
| 9 | A browser check, `scripts/check-pull-refresh.mjs`, in CI | Repo convention — `AGENTS.md` rule 6 | 2026-12-28 | A manual test only: another change could break it unseen |
| 10 | While the screen is fetched, a touch or a key cancels the refresh | Romu — chat Claude 2026-12-28 ("Ok, so you can start coding") | 2026-12-28 | Refreshing anyway, also once the reload itself is on its way: it cancelled a tapped link and closed a photo just opened, as the review showed |

## 6. Out of scope

- A sign that new photos exist, and any automatic refresh.
- A way to refresh without touch or with VoiceOver: a computer's browser has its reload key; in the app, the menu opens a screen again.
- Keeping the artist filter of Fonts, an open photo, the place and zoom of the map, or the visitor's position through a refresh.
- A service worker or an offline mode (`docs/pwa-plan.md`, D9).

## 7. PR breakdown

**PR 1 — Pull down to refresh.** Done: PR #214.
Files: `src/components/PullRefresh.astro` (new: the ring, its style and its script, which does nothing without the class `standalone`), `src/layouts/Page.astro` (includes it), `src/i18n/ui.ts` (the offline message and the changelog line, EN and FR), `scripts/check-pull-refresh.mjs` (new), `.github/workflows/pr-checks.yml` (one step in the smoke job), `scripts/smoke-i18n.mjs` (the changelog line in both languages).
Check: `node scripts/check-pull-refresh.mjs` on the built site, served on 127.0.0.1 with `max-age=600`, on an emulated iPhone and iPad with `navigator.standalone` set, replays each acceptance criterion with touch events: the server changes its page between the load and the pull, and the script reads which version is shown. It also checks that a route kept on the device survives, and that the gesture is absent without `standalone`. Run once without the call to `location.reload()`, it must fail.
How the pull is ignored: at the top means `scrollY <= 0`, as iOS can give negative values while the page bounces; a sheet is open when the component's own element is `inert`; the menu counts, and a photo covers the screen, only under 768 px wide; the map is the whole `.site-map` or `.artist-map` section, route card included.
The check also covers: a link and a photo tapped during a slow fetch, a photo opened inside the page on an iPad, a start on the route card, and the ring clear of the header's links at 390, 768 and 834 px. It gives the map an empty style, so that it does not measure a map that failed to start.
Must not break: the other browser checks; scrolling, the map's gestures, the closing of sheets.

## 8. Verification

1. `npm run build` → exit 0 (CI: build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/pull-refresh-plan.md` → 0 errors (CI: plans job).
4. `node scripts/check-pull-refresh.mjs` → OK (CI: smoke job, from PR 1).
5. `node scripts/smoke-i18n.mjs`, `node scripts/check-map.mjs`, `node scripts/check-route.mjs`, `node scripts/check-send-photos.mjs` and the other browser checks of the smoke job → OK (CI: smoke job).
6. Not enforced by CI: on Romu's iPhone and iPad, after the deploy, the app closed and opened once to get the new code. Pull on Street Art, above the map and on the map; swipe the notifications down from the top edge; pull in airplane mode. Also: whether the pull feels longer than 80 px while iOS bounces the page (`screenY` would then replace `clientY`), and whether selecting text on the About page, by a long press then a move down, refreshes.

## 9. Risks

- iOS or iPadOS has, or later adds, its own gesture in the installed app: the screen would refresh twice. Shows as two spinners. Mitigation: Q3, then Romu's test of PR 1; rollback below.
- The host still serves the old page for a while after a deploy: the pull brings the same photos back. GitHub Pages' servers are reported to keep a page for up to 10 minutes. Mitigation: none in the code, a second pull later brings them.
- The gesture feels too short or too long on a real device: Chromium cannot tell. The distance is one constant, changed after Romu's test.
- An unwanted refresh by someone scrolling back up fast: the finger must start when the screen is already at its top, and 80 px are needed (from PR 1).
- A pull on the map loses the place and zoom the visitor had chosen: accepted, as the pull has to start above the map.
- A pull while walking a route loses the start point and the position: the route and its step come back, and "Find my location" gives the position again.
- Rollback: revert PR 1. Nothing is stored on the device.

## 10. Evidence log

```evidence
rg -n 'location\.reload' src → 0
rg -n serviceWorker src → 0
rg -n 'touchstart|touchmove|touchend' src → 2
rg -n -i 'refresh|overscroll' src → 9
rg -l layouts/Page.astro src → 7
rg -n standalone src → 4
rg -n 'detail-open' src → 5
rg -n '"inert"' src → 3
```

Notes:

- Two patterns for "something refreshes a page today": by syntax, `location\.reload` → 0; by intent, `refresh|overscroll` → 9, none of them a page reload: seven name the update of the nearby list (`src/lib/near-me-client.ts`, `src/lib/site-map-client.ts`), one is a comment of the language switcher, one keeps the scroll inside the "Send photos" sheet (`src/components/SendPhotos.astro:121`).
- `touchstart|touchmove|touchend` → 2: the language switcher and the sheets, as in section 3. MapLibre's own touch code is in its package, not in `src/`.
- `standalone` → 4: three lines of the layout's script and the rule of `gallery.css`.
- `"inert"` → 3: the three lines of `src/lib/sheet.ts` that set and remove it.
