# Implementation plan — Controls by role

Status: done (PR #159)

Revision 3 (2026-12-17): PR 1, PR 2 and PR 3 implemented (#157, #158, #159); departures recorded under each PR. The Evidence log describes the baseline, before PR 1.
Revision 2 (2026-12-17): Romu accepted the proposals of O1 to O5 (decisions 6 to 10) and chose the Share and map icons (decisions 11, 12); PR 2 and PR 3 written. Romu accepted decision 4 as proposed.
Revision 1 (2026-12-17): initial plan, from the chat with Romu on 2026-12-17 and the mockup canvas "Galleries controls: current vs proposed" (claude.ai artifact, private to Romu).

## 1. Goal

Make each kind of control look like what it does, so a visitor can tell a field from a filter, an action and a link at a glance. Today the search field, the filter bar's ✕ and the "About <name>" link are all white-outlined pills (Current state). The rule replaces the "one shape" button rule of `docs/artist-pages-plan.md` section 5.1 with one look per role:

| Role | Look | Used for |
|---|---|---|
| Input (you type in it) | Filled dark surface, no outline at rest, white outline on focus | Search field |
| Filter (narrows the grid) | Solid chip, dark text, 4 px corners; idle white at 70 %, active white; the active filter carries its ✕ inside | Thumbnail tags, the filter bar's artist |
| Action (does something on this screen) | Pill, 1 px white outline; filled white for the screen's one main action (section 5.1, unchanged) | Previous / next / close, wall dates, Share, See on the map |
| Navigation (goes to another page) | Text link, no box, underline at 45 % white; → inside the site, ↗ to another site | "About <name>", artist links |

Acceptance criteria (checked on `dist/` in Chromium, both locales; the PR that makes each one testable is in brackets):

- [PR 1] On `/streetart/` and `/fr/streetart/`, `#gallery-search` has no visible border at rest (border colour transparent or width 0), a background other than the page's `rgb(48, 48, 48)`, and a 2 px white outline when focused with the keyboard.
- [PR 1] With an artist filter on, the filter bar shows one chip: a `<button>` with the artist's name and a ✕ icon, white background, dark text, 4 px corners, 44 px tap area. Clicking it removes the filter, as `#filter-clear` does today.
- [PR 1] "About <name> →" has no border and no background, is underlined, and keeps a 44 px tap area.
- [PR 1] The active thumbnail tag is white (`opacity: 1`), idle tags stay at 70 %: the same family as the filter chip.
- [PR 1] Nothing scrolls horizontally at 320, 390, 768 and 1440 px on `/streetart/?artist=ador`.
- [PR 2] In a gallery panel, an artist without a page is a filter chip (`.tag`, solid, 4 px corners, no border) and clicking it filters as today; an artist with a page is a text link "Name →" with no border and a 44 px tap area. On a photo page, an artist without a page stays plain text.
- [PR 2] "See on the map" is the panel's one filled button; "Share" is an outlined pill of the same size (44 px, 22 px corners), with the three-connected-dots icon (18 px).
- [PR 3] On an artist page, each external link is a text link with ↗, no border and no background, with a 44 px tap area; the links still wrap at 320 px with no horizontal scroll.

## 2. Baseline

Verified against main @ 8121f5df9e53bd90cc6d090bcaaf8fd061f72028 on 2026-12-17.

## 3. Current state

- **The rule.** `docs/artist-pages-plan.md:137`: "One shape, two sizes, two styles"; outlined for everything but one filled main action. Section 5.4 specified "About <name> →" as a text link (`docs/artist-pages-plan.md:180`); the code makes it a small outlined pill (`src/components/FilterIndicator.astro:73`).
- **White 1 px outline.** 8 rules in `src/components` (Evidence log). Real controls: detail-view artist buttons (`src/components/Detail.astro:312`), the panel's previous / next / close (`src/components/Detail.astro:356`), wall date buttons (`src/components/Detail.astro:569`), "Show all photos" of the empty state (`src/components/Gallery.astro:611`), artist page external links (`src/components/ArtistPage.astro:170`), the search field (`src/components/SearchBar.astro:79`), the filter bar's ✕ (`src/components/FilterIndicator.astro:47`) and "About <name>" (`src/components/FilterIndicator.astro:75`).
- **The search field copies the buttons on purpose.** `src/components/SearchBar.astro:76`: "Same language as the detail pane: 1 px white outline, transparent background".
- **The filter bar.** The artist name is plain text (`src/components/FilterIndicator.astro:12`) followed by a separate 32 px outlined circle `#filter-clear` (`src/components/FilterIndicator.astro:13`); `scripts/check-artist-pages.mjs:524` and `scripts/check-artist-pages.mjs:525` require that 32 px circle.
- **Thumbnail tags.** A solid chip, white at 70 % opacity on the whole element, 4 px corners (`src/components/Tag.astro:26`, `src/components/Tag.astro:29`); hover and active add a 2 px white outline (`src/components/Tag.astro:39`).
- **Two filled buttons on one screen.** "See on the map" and "Share" share one filled style (`src/components/Detail.astro:391`, `src/components/Detail.astro:392`), against section 5.1's "at most one per screen".
- **Icons.** "See on the map" has a map pin (`src/components/Detail.astro:180`); "Share" has an arrow rising out of an open tray (`src/components/Detail.astro:184`), close to Apple's share icon.
- **Checks bound to the current looks.** `.link-button` on artist pages (`scripts/check-artist-pages.mjs:268`), the 32 px `a.artist-link` in the panel (`scripts/check-artist-pages.mjs:333`), and the markup order map link → share button (`scripts/check-photo-pages.mjs:86`).
- **Detail view artists.** An artist without a page is `class="tag artist"` (`src/components/Detail.astro:118`) but styled as an outlined pill (`src/components/Detail.astro:312`); with a page, an outlined pill with → (`src/components/Detail.astro:110`).

## 4. Open questions

None.

Answered on 2026-12-17 ("O1: ok" to "O5: ok"), now in Decisions: O1 (6), O2 (7), O3 (8), O4 (9), O5 (10).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Controls take one look per role: input, filter, action, navigation (table in section 1) | Romu — chat Claude Code 2026-12-17 (approved the mockup's direction: "Write the plan") | 2026-12-17 | Keeping section 5.1's single outlined shape: "The buttons look like the text field. This is not good enough." |
| 2 | The filter bar's artist becomes one filter chip with its ✕ inside, the same family as the thumbnail tags | Romu — chat Claude Code 2026-12-17 (mockup, Proposed artboard) | 2026-12-17 | Name as text + separate outlined circle: does not look like the tag that set it |
| 3 | "About <name> →" becomes a text link, as section 5.4 first specified | Romu — chat Claude Code 2026-12-17 (mockup, Proposed artboard) | 2026-12-17 | Small outlined pill (#81): reads as an action, not as navigation |
| 4 | The active thumbnail tag is solid white with no extra outline; idle tags stay at 70 % | Romu — chat Claude Code 2026-12-17 ("For decision 4, I agree with your proposal") | 2026-12-17 | Keeping the outline ring: a second "active" look next to the filter chip |
| 5 | Section 5.1 stays the rule for actions only; this plan is the rule for the other roles, and `docs/artist-pages-plan.md` section 5 gets a one-line pointer to it | Repo convention — `AGENTS.md` rule 8 ("Do not document a known bug as a convention") | 2026-12-17 | Rewriting section 5 of the artist plan: that plan is implemented and its decisions are history |
| 6 | The search field has 8 px corners, not a pill | Romu — chat Claude Code 2026-12-17 ("O1: ok") | 2026-12-17 | Pill: the same shape as the action buttons |
| 7 | Detail view: an artist without a page is a filter chip; an artist with a page is a text link "Name →" | Romu — chat Claude Code 2026-12-17 ("O2: ok") | 2026-12-17 | Small outlined pills for both (section 5.3): an action look for a filter and for navigation |
| 8 | Artist page external links are text links with ↗ | Romu — chat Claude Code 2026-12-17 ("O3: ok") | 2026-12-17 | Large outlined buttons: an action look for navigation |
| 9 | "Share" is an outlined pill; "See on the map" stays the panel's one filled button | Romu — chat Claude Code 2026-12-17 ("O4: ok") | 2026-12-17 | Both filled: two main actions on one screen, against section 5.1 |
| 10 | Field surface #424242 on the #303030 page, placeholder #bdbdbd; judged again on PR 1's screenshots | Romu — chat Claude Code 2026-12-17 ("O5: ok") | 2026-12-17 | None proposed |
| 11 | "See on the map" keeps its map pin icon | Romu — chat Claude Code 2026-12-17 ("Don't see a need to change the first one") | 2026-12-17 | None proposed |
| 12 | "Share" takes the three-connected-dots icon (18 px, 2 px stroke, as the other action icons) | Romu — chat Claude Code 2026-12-17 (picked "Three connected dots" over the square with an up arrow) | 2026-12-17 | Arrow out of a square (Apple's icon): close to the current one, which Romu wants replaced; reads as upload |

## 6. Out of scope

- The menu, the language switcher and the RSS button in the heading.
- The panel's previous / next / close and the wall date buttons: already actions, section 5.1 unchanged.
- Typography and spacing scales beyond the controls named here.
- A shared CSS file of tokens: each component keeps its scoped styles; a later plan can extract them if more pages need them.

## 7. PR breakdown

### PR 1 — Search toolbar and tags (decisions 1–6, 10)

**Done: #157.** Departure: the chip is the existing `#filter-clear` button, which now holds `#filter-label` and the ✕, so the ids the scripts click and read are unchanged; screen readers hear "Clear filter" before the name. In the toolbar the filter bar has no side padding, so the chip's left edge sits on the field's.


- Files: `src/components/SearchBar.astro` (field: fill, no border, focus outline, 8 px corners, decision 6), `src/components/FilterIndicator.astro` (one chip button with name + ✕ replacing `#filter-label` + `#filter-clear`; "About" as a text link), `src/components/Gallery.astro` (script: fill and listen to the new chip; keep the ids the checks use or update them together), `src/components/Tag.astro` (active state), `docs/artist-pages-plan.md` (pointer, decision 5), `scripts/check-artist-pages.mjs` (replace the 32 px circle check, `scripts/check-artist-pages.mjs:510` to `scripts/check-artist-pages.mjs:528`, with section 1's chip and link criteria), `scripts/check-search.mjs` (field border, background and focus outline).
- Check: the criteria of section 1 marked [PR 1], in `check-artist-pages.mjs` and `check-search.mjs`; screenshots at 390 and 1440 px in the PR description.
- Must not break: the bar ✕ removing the artist and keeping the search (`scripts/check-search.mjs:247`), `?artist=` reloads, the About link's hidden state (`scripts/check-artist-pages.mjs:432`), `smoke-i18n.mjs` (`scripts/smoke-i18n.mjs:227` clicks `#filter-clear`).

### PR 2 — Detail view (decisions 7, 9, 11, 12)

**Done: #158.** Finding: the old artist button's tap area was 42 px, not 44: its `::before` inset counted from inside the 1 px border. The text link measures 44 px (probed with `elementFromPoint`).


- Files: `src/components/Detail.astro` (`.artist` as a filter chip with the `.tag` look of PR 1; `.artist-link` as a text link; `.share-button` outlined with the new icon; map link unchanged), `scripts/check-artist-pages.mjs` (the `a.artist-link` check at `scripts/check-artist-pages.mjs:333` measures a 44 px tap area and no border instead of a 32 px pill), `scripts/check-photo-pages.mjs` (Share button: outlined, 44 px high, 18 px icon).
- Check: the criteria of section 1 marked [PR 2], in both locales, on a street-art panel and a photo page.
- Must not break: clicking a panel artist chip filters and writes `?artist=` (`scripts/check-search.mjs`), the share and copy behaviour (`scripts/check-photo-pages.mjs`), the markup order the static check reads (`scripts/check-photo-pages.mjs:86`).

### PR 3 — Artist page links (decision 8)

**Done: #159.** Departures: the class is renamed `.link-button` → `.ext-link`; the space above the links drops from 18 px to 12 px and the gap between them is 24 px, as text links need less separation from the bio than buttons. The 320 px check covers every visible artist page with links, in both locales.


- Files: `src/components/ArtistPage.astro` (`.link-button` becomes a text link with ↗; the container keeps wrapping), `scripts/check-artist-pages.mjs` (the `.link-button` check at `scripts/check-artist-pages.mjs:268`: no border, 44 px tap area, no horizontal scroll at 320 px).
- Check: the criteria of section 1 marked [PR 3], on every artist page of both locales.
- Must not break: the links' `target="_blank"` and `rel="noopener"`, the bio spacing above them.

## 8. Verification

Run locally before each PR, and in CI (`.github/workflows/pr-checks.yml`):

- `npm run build` → exit 0. CI: `build` job.
- `npm run test:scripts` → all tests pass. CI: `plans` job.
- `npm run check-plans -- docs/controls-plan.md` → no error. CI: `plans` job, on changed plans.
- `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/check-search.mjs`, `node scripts/check-photo-pages.mjs` → exit 0. CI: `smoke` job.
- Not enforced by CI: how the colours look on a real screen (decision 10). Checked by Romu on the PR's screenshots and after deploy.

## 9. Risks

- **The field disappears on some screens.** A #424242 fill on #303030 is a small difference in lightness. Shows on the PR 1 screenshots and on Romu's phone; the fix is one colour in `SearchBar.astro`.
- **Checks bound to `#filter-clear`.** Three scripts click it (Evidence log). If PR 1 renames it without updating them, the `smoke` job fails, so the break is caught in CI before merge.
- **Text link tap area.** A text link is smaller than a pill; PR 1 keeps `min-height: 44px` on "About" and the check measures it.
- Rollback: revert the PR; no content or URL changes.

## 10. Evidence log

Revision 3: PR 1 to PR 3 changed the files these inventories counted, so each one now leaves them out (`SearchBar.astro`, `FilterIndicator.astro`, `Tag.astro`, `Detail.astro`, `ArtistPage.astro`; in `scripts`, the three checks PR 1 to PR 3 changed) and gives the same count at the baseline and after #159. With those files counted, at the baseline: 8 white 1 px outline rules, all real controls (listed in Current state); 4 `border-radius: 22px`; 7 `5.1` comments citing the rule; 2 `filled`; `class="tag`: 2 real tags (`src/components/Tag.astro:14`, `src/components/Detail.astro:118`) and 1 container (`src/components/Tag.astro:12`); 20 lines in 3 scripts for `#filter-clear|#filter-artist-link`; 5 `link-button`. Outside those files, the one outlined control is "Show all photos" of the empty state (`src/components/Gallery.astro:611`), an action: its look is unchanged.

```evidence
rg -n 'border: 1px solid var\(--main-color\)' src/components --glob '!SearchBar.astro' --glob '!FilterIndicator.astro' --glob '!Tag.astro' --glob '!Detail.astro' --glob '!ArtistPage.astro' → 1
rg -n 'border-radius: 22px' src/components --glob '!SearchBar.astro' --glob '!FilterIndicator.astro' --glob '!Tag.astro' --glob '!Detail.astro' --glob '!ArtistPage.astro' → 1
rg -n '5\.1' src/components --glob '!SearchBar.astro' --glob '!FilterIndicator.astro' --glob '!Tag.astro' --glob '!Detail.astro' --glob '!ArtistPage.astro' → 1
rg -n 'filled' src/components --glob '!SearchBar.astro' --glob '!FilterIndicator.astro' --glob '!Tag.astro' --glob '!Detail.astro' --glob '!ArtistPage.astro' → 0
rg -n 'class="tag' src/components --glob '!SearchBar.astro' --glob '!FilterIndicator.astro' --glob '!Tag.astro' --glob '!Detail.astro' --glob '!ArtistPage.astro' → 0
rg -n '#filter-clear|#filter-artist-link' scripts --glob '!check-artist-pages.mjs' --glob '!check-search.mjs' --glob '!check-photo-pages.mjs' → 1
rg -n 'link-button' src/components --glob '!SearchBar.astro' --glob '!FilterIndicator.astro' --glob '!Tag.astro' --glob '!Detail.astro' --glob '!ArtistPage.astro' → 0
```
