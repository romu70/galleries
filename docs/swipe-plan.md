# Implementation plan — Swipe between photos

Revision 2 (2026-12-29): after a separate review of PR #216. A zoomed-in photo keeps its one-finger moves; the direction is checked again when the finger lifts; the picture is clipped to its box while it moves; every proposed decision has its question.
Revision 1 (2026-12-29): from Romu's message of 2026-12-29. It follows a feasibility study of 2026-12-23 on swiping through a wall's history, which Romu did not ask to build.

## 1. Goal

On a phone, a visitor who opened a photo goes to the next or previous one by swiping, without scrolling down to the buttons.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] With a photo open in Street Art or Fonts, in both languages, one finger moved left by 60 px or more, then lifted, opens the next photo; moved right, the previous one. "Next" and "previous" are those of the buttons: the search and the artist filter apply (D1, D2, D3).
- [PR 1] The swipe can start anywhere on the open photo's screen: the picture, the texts, a button; that button or link does not react (D3).
- [PR 1] The picture follows the finger. On the first or last photo it moves less, comes back, and the photo stays. With reduced motion, the picture does not move and the photo changes at once. Nothing gets wider than the screen, and the picture covers no text (D4).
- [PR 1] Nothing changes with: a shorter swipe, a move more vertical than horizontal, two fingers, a zoomed-in screen, a start within 20 px of the left or right edge, a text selection (D5).
- [PR 1] Scrolling, pinch zoom, moving around a zoomed-in photo with one finger, and pull down to refresh work as today. One gesture does not both change the photo and refresh the screen (D5).
- [PR 1] A photo opens at its top, also when the visitor had scrolled it before (D6).
- [PR 1] The buttons, the arrow keys and the wall's "Earlier" and "Later" work as today (D1).
- [PR 2, if Q1 is a yes] On phones, previous, next and close stay visible at the bottom of the screen, whatever the height of the photo (D7).

## 2. Baseline

Verified against main @ 8890ae6 on 2026-12-29.

## 3. Current state

- Under 768 px wide an open photo covers the screen and scrolls (`src/components/Detail.astro:213`); the picture takes up to 60 % of the height (`src/components/Detail.astro:230`), then come the texts, and the buttons are last (`src/components/Detail.astro:242`). From 768 px wide, the photo opens inside the page with the buttons at the top of the right column.
- The close button is in the same row as previous and next (`src/components/Detail.astro:78`), so it is out of sight in the same cases.
- How often the buttons are out of sight when a photo opens, measured on the built site in Chromium, on the 438 photos of Street Art and the 118 of Fonts. "Hidden" means that no part of the row is on the screen, "cut" that a part is. The app is emulated with 47 px kept at the top, an assumed value:

| Screen | Street Art: hidden | Street Art: hidden or cut | Fonts: hidden | Fonts: hidden or cut |
|---|---|---|---|---|
| 390 × 844 px, app | 89 (20 %) | 128 (29 %) | 0 | 1 |
| 390 × 664 px, browser | 205 (47 %) | 243 (55 %) | 4 | 7 |
| 375 × 667 px, app on a small iPhone | 231 (53 %) | 272 (62 %) | 7 | 12 |
| 430 × 932 px, app on a large iPhone | 18 (4 %) | 98 (22 %) | 0 | 0 |
| 667 × 375 px, small iPhone sideways | 438 (100 %) | 438 | 116 (98 %) | not measured |
| 844 × 390 px (iPhone sideways), 834 × 1194 px (iPad) | 0 | 0 | 0 | 0 |

- Next and previous exist as buttons (`src/components/Gallery.astro:602`) and arrow keys (`src/components/Gallery.astro:426`), each with its own copy of the search in the visible photos (`src/components/Gallery.astro:88`), which follow the filters. The photos on both sides are loaded in advance (`src/components/Gallery.astro:501`).
- The single photo page has no previous or next (`src/components/Detail.astro:78`).
- The picture is a link that opens the full image (`src/components/Detail.astro:73`).
- Every element allows the browser's scroll in both directions and its pinch zoom (`src/styles/gallery.css:30`).
- Pull down to refresh is ignored on a phone while a photo is open (`src/components/PullRefresh.astro:47`). On an iPad it works with a photo open, when the page is at its top. It gives up as soon as the finger goes more sideways than down (`src/components/PullRefresh.astro:68`).
- Opening a photo adds no step to the history, so the iPhone's own swipe from the edge leaves the gallery.
- A photo keeps its scroll position while closed: scrolled to 335 px, left with "next" and reached again with "previous", it opened at 335 px.

A trial of the gesture, added to the built site in a throwaway script and driven by touch events in Chromium (2026-12-29), without the movement of the picture:

| Trial | Result |
|---|---|
| Phone: 150 px left; 150 px right; the same on a page scrolled behind the photo | next; previous |
| Phone, `?artist=ador`: left on the first photo | the artist's second photo |
| Phone: right on the first photo; 40 px left; mostly down; start at 5 px from the edge | photo unchanged |
| Phone: swipe that starts on "Share" | next photo, no share |
| iPad: 200 px left on the picture | next photo |
| iPad at the top of the page: left 150 px and down 100 px | next photo, no refresh |
| iPad at the top of the page: down 150 px and left 40 px | refresh |

The separate review found three limits of the simple version, in Chromium (2026-12-29):

- With `touch-action: pan-y pinch-zoom` left on at zoom 2, one finger no longer moves the view sideways: 0 px, against 195 px today on a phone.
- On an iPad at the top of the page, a finger that starts sideways and then curves down, (-9, 5), (-20, 25), (-70, 100), both changed the photo and refreshed the screen.
- A picture moved by 150 px widens the photo's screen from 390 to 524 px on a phone, and covers the texts of the right column on an iPad.

Outside sources, read on 2026-12-23:

- `touch-action: pan-y pinch-zoom` leaves vertical scrolling and pinching to the browser and horizontal moves to the page (https://developer.mozilla.org/Web/CSS/touch-action). Safari on iOS has `pan-y` since version 13 (https://caniuse.com/mdn-css_properties_touch-action_pan-y).
- An article on Safari's own back and forward swipes takes the 20 px at each edge as their area (https://pqina.nl/blog/blocking-navigation-gestures-on-ios-13-4).
- UNVERIFIED: how the edge swipe behaves in the installed app. To verify: Romu's iPhone, after PR 1 (Verification 6).

## 4. Open questions

- **Q1 — Also keep the buttons visible on phones?** The swipe alone leaves two gaps: closing the photo still needs a scroll on tall photos, and nothing on the screen tells that a swipe exists. PROPOSED (needs Romu): yes, as PR 2, with the look of `swipe/buttons-mockup.png` in the project files. The cost is a bar of about 90 px at the bottom, taken from the texts and not from the picture on the measured photo. PR 2 is not detailed before the answer.
- **Q2 — The movement.** PROPOSED (needs Romu): the picture follows the finger, and the new one slides in from the side in 200 ms (D4).
- **Q3 — iPad too?** PROPOSED (needs Romu): yes, the same gesture on every touch screen (D2).
- **Q4 — The feel.** PROPOSED (needs Romu): left is next, the swipe starts anywhere on the open photo's screen, 60 px are enough, and a photo opens at its top (D3, D5, D6).
- **Q5 — The changelog line.** PROPOSED (needs Romu): EN "Swipe left or right to change photo" / FR « Balayez vers la gauche ou la droite pour changer de photo ».

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | A swipe does what the next and previous buttons do. The wall's history keeps its own buttons | Romu — chat Claude 2026-12-29 ("having a swipe feature for the next/previous actions") | 2026-12-29 | Swiping through the wall's history (study of 2026-12-23): 66 of the 436 street art photos had one that day |
| 2 | On every touch screen, in Street Art and Fonts, in browsers and in the app. A mouse changes nothing | PROPOSED (needs Romu) | 2026-12-29 | Phones only: the same photo would react differently on an iPad |
| 3 | Left is next, right is previous; the swipe starts anywhere on the open photo's screen | PROPOSED (needs Romu) | 2026-12-29 | On the picture only: once scrolled down to the texts, the picture can be out of reach |
| 4 | The picture follows the finger, by a third of the move on the first and last photo; the new one slides in within 200 ms; no movement with reduced motion. Only the picture moves, clipped to its own box (`.detail-left`) while it does; the offset is removed when the photo closes, on `touchcancel` and on a second finger | PROPOSED (needs Romu) | 2026-12-29 | No movement: nothing shows that the gesture is understood before the finger lifts. Both pictures side by side under the finger: each photo has its own scrolling screen, so two would have to be laid out at once |
| 5 | 60 px to change photo; the direction is set at the first 10 px, and the move must still be more sideways than down or up when the finger lifts, which is the opposite of the pull's own condition; ignored in the cases of section 1. `touch-action: pan-y pinch-zoom` on the open photo only while the screen is not zoomed in (`visualViewport.scale`), passive listeners, as for pull down to refresh | PROPOSED (needs Romu) | 2026-12-29 | Measuring speed as well: one more rule, added only if 60 px feels wrong on a device. A swipe library: a few dozen lines do it |
| 6 | A photo opens at its top | PROPOSED (needs Romu) | 2026-12-29 | Keeping the old scroll: swiping back would show the texts and not the picture |
| 7 | On phones, previous, next and close stay at the bottom of the screen (PR 2) | PROPOSED (needs Romu) | 2026-12-29 | The swipe alone: see Q1. The buttons alone: Romu asked for the swipe |
| 8 | A browser check, `scripts/check-swipe.mjs`, in CI | Repo convention — `AGENTS.md` rule 6 | 2026-12-29 | A manual test only: another change could break it unseen |

## 6. Out of scope

- Swiping on a photo's own page, the map, the route or the sheets: none of them has a next and previous photo.
- Swiping down to close a photo, and the iPhone's back swipe closing the photo instead of leaving the gallery.
- Swiping through a wall's history.
- The gallery that scrolls behind an open photo when that photo fits the screen: it does so today.

## 7. PR breakdown

**PR 1 — Swipe to the next or previous photo.** Starts once Q2 to Q5 are answered.
Files: `src/components/Gallery.astro` (one `step` function for the buttons, the arrow keys and the swipe, in place of the four copies; the gesture; the scroll back to the top), `src/components/Detail.astro` (`touch-action`, the slide), `src/i18n/ui.ts` (changelog line), `scripts/check-swipe.mjs` (new), `.github/workflows/pr-checks.yml` (one step in the smoke job), `scripts/smoke-i18n.mjs` (the changelog line in both languages).
Check: `node scripts/check-swipe.mjs` on the built site, with touch events, on an emulated iPhone and iPad with `navigator.standalone` set, replays each acceptance criterion of PR 1 and the trials of section 3. It adds the review's cases: a one-finger move at zoom 2, the curved path on an iPad, no sideways overflow while the picture moves, a real tap right after a swipe, Escape in the middle of a swipe. Run once without the gesture's listeners, it must fail.
Must not break: the buttons and arrow keys, the wall's buttons and the filters they clear, a tap on the picture, scrolling, pinch zoom, pull down to refresh.

**PR 2 — Buttons always visible on phones.** Only if Q1 is a yes; files and check are written then. It must keep the last texts reachable above the bar, and the bar clear of the iPhone's home indicator (`env(safe-area-inset-bottom)`).

## 8. Verification

1. `npm run build` → exit 0 (CI: build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/swipe-plan.md` → 0 errors (CI: plans job).
4. `node scripts/check-swipe.mjs` → OK (CI: smoke job, from PR 1).
5. `node scripts/check-pull-refresh.mjs`, `node scripts/check-search.mjs` and the other browser checks of the smoke job → OK (CI: smoke job).
6. Not enforced by CI: on Romu's iPhone and iPad, after the deploy, the app closed and opened once. Swipe both ways, scroll, pinch then move around, swipe back from the edge, pull down to refresh on the iPad with a photo open; judge the 60 px and the slide.

## 9. Risks

- A swipe right that starts too close to the edge triggers the iPhone's back swipe and leaves the gallery. Shows as the previous screen. Mitigation: from PR 1 the site ignores the 20 px at the edge, so that the two do not act together; it does not stop the system's swipe.
- Photos change while the visitor scrolls. Shows on a real device only. Mitigation: from PR 1 the direction is set at the first 10 px and a vertical start cancels the swipe; the distances are constants.
- A new picture is not loaded yet after several fast swipes. Shows as an empty area for a moment, as with the buttons today. Mitigation: the photos on both sides are loaded in advance today.
- Safari behaves differently from Chromium for a tap at the end of a swipe, and opens the full image. Mitigation: from PR 1, a click that follows a swipe is cancelled, by a capture listener removed after 400 ms or at the next touch, so that the visitor's next tap counts; then Romu's test.
- Rollback: revert the PR. Nothing is stored on the device.

## 10. Evidence log

```evidence
rg -n 'touchstart|touchmove|touchend' src → 6
rg -n -i 'swip' src → 0
rg -n 'touch-action' src → 3
rg -n 'processImage\(' src → 7
rg -n 'findIndex' src/components/Gallery.astro → 6
rg -n 'next-button|previous-button' src scripts → 9
rg -n 'detail-open' src → 6
rg -n '<Gallery' src → 2
```

Notes:

- Two patterns for "a gesture that changes the photo today": by syntax, `touchstart|touchmove|touchend` → 6 (the language switcher, the sheets, and four in pull down to refresh, none in the gallery); by intent, `swip` → 0.
- `findIndex` → 6: the two arrow keys and the two buttons, which PR 1 replaces, the loading in advance, and the state of the buttons in `processImage`.
- `touch-action` → 3: the rule for every element, and two on the map.
- 66 photos with a wall history (D1): counted on 2026-12-23 by grouping the `wall` field of `src/content/streetarts`, walls with 2 photos or more.
- The counts of section 3 come from a throwaway script that opened each photo's screen at the given size, with the picture's height computed from its file.
