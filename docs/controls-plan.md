# Implementation plan — Controls by role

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
- [PR 2, after O2] and [PR 3, after O3]: criteria written once the questions are answered.

## 2. Baseline

Verified against main @ 8da3f943ee9adaf2abd8644f87526379117c64b0 on 2026-12-17.

## 3. Current state

- **The rule.** `docs/artist-pages-plan.md:137`: "One shape, two sizes, two styles"; outlined for everything but one filled main action. Section 5.4 specified "About <name> →" as a text link (`docs/artist-pages-plan.md:180`); the code makes it a small outlined pill (`src/components/FilterIndicator.astro:73`).
- **White 1 px outline.** 8 rules in `src/components` (Evidence log). Real controls: detail-view artist buttons (`src/components/Detail.astro:312`), the panel's previous / next / close (`src/components/Detail.astro:356`), wall date buttons (`src/components/Detail.astro:569`), "Show all photos" of the empty state (`src/components/Gallery.astro:611`), artist page external links (`src/components/ArtistPage.astro:170`), the search field (`src/components/SearchBar.astro:79`), the filter bar's ✕ (`src/components/FilterIndicator.astro:47`) and "About <name>" (`src/components/FilterIndicator.astro:75`).
- **The search field copies the buttons on purpose.** `src/components/SearchBar.astro:76`: "Same language as the detail pane: 1 px white outline, transparent background".
- **The filter bar.** The artist name is plain text (`src/components/FilterIndicator.astro:12`) followed by a separate 32 px outlined circle `#filter-clear` (`src/components/FilterIndicator.astro:13`); `scripts/check-artist-pages.mjs:524` and `scripts/check-artist-pages.mjs:525` require that 32 px circle.
- **Thumbnail tags.** A solid chip, white at 70 % opacity on the whole element, 4 px corners (`src/components/Tag.astro:26`, `src/components/Tag.astro:29`); hover and active add a 2 px white outline (`src/components/Tag.astro:39`).
- **Two filled buttons on one screen.** "See on the map" and "Share" share one filled style (`src/components/Detail.astro:391`, `src/components/Detail.astro:392`), against section 5.1's "at most one per screen".
- **Detail view artists.** An artist without a page is `class="tag artist"` (`src/components/Detail.astro:118`) but styled as an outlined pill (`src/components/Detail.astro:312`); with a page, an outlined pill with → (`src/components/Detail.astro:110`).

## 4. Open questions

- **O1. Field shape.** Keep the pill or use 8 px corners? The mockup's Proposed artboard switches between the two. PROPOSED (needs Romu): 8 px corners, so the field does not share the action buttons' shape.
- **O2. Detail view artists (section 5.3).** Artist without a page → filter chip; with a page → text link "Name →"? PROPOSED (needs Romu): yes, same rule as the filter bar. Blocks PR 2.
- **O3. Artist page external links** (`src/components/ArtistPage.astro:60`). Text links with ↗ instead of large outlined buttons? PROPOSED (needs Romu): yes. Blocks PR 3.
- **O4. Share button.** Outlined instead of filled, so "See on the map" stays the one filled action? PROPOSED (needs Romu): outlined. Goes in PR 2.
- **O5. Colours.** Field surface #424242 on the #303030 page (placeholder #bdbdbd on it: 5.4:1 by the WCAG formula, computed in the chat of 2026-12-17). PROPOSED (needs Romu), to be judged on the real page in PR 1's screenshots.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Controls take one look per role: input, filter, action, navigation (table in section 1) | Romu — chat Claude Code 2026-12-17 (approved the mockup's direction: "Write the plan") | 2026-12-17 | Keeping section 5.1's single outlined shape: "The buttons look like the text field. This is not good enough." |
| 2 | The filter bar's artist becomes one filter chip with its ✕ inside, the same family as the thumbnail tags | Romu — chat Claude Code 2026-12-17 (mockup, Proposed artboard) | 2026-12-17 | Name as text + separate outlined circle: does not look like the tag that set it |
| 3 | "About <name> →" becomes a text link, as section 5.4 first specified | Romu — chat Claude Code 2026-12-17 (mockup, Proposed artboard) | 2026-12-17 | Small outlined pill (#81): reads as an action, not as navigation |
| 4 | The active thumbnail tag is solid white with no extra outline; idle tags stay at 70 % | PROPOSED (needs Romu) | 2026-12-17 | Keeping the outline ring: a second "active" look next to the filter chip |
| 5 | Section 5.1 stays the rule for actions only; this plan is the rule for the other roles, and `docs/artist-pages-plan.md` section 5 gets a one-line pointer to it | Repo convention — `AGENTS.md` rule 8 ("Do not document a known bug as a convention") | 2026-12-17 | Rewriting section 5 of the artist plan: that plan is implemented and its decisions are history |

## 6. Out of scope

- The menu, the language switcher and the RSS button in the heading.
- The panel's previous / next / close and the wall date buttons: already actions, section 5.1 unchanged.
- Typography and spacing scales beyond the controls named here.
- A shared CSS file of tokens: each component keeps its scoped styles; a later plan can extract them if more pages need them.

## 7. PR breakdown

### PR 1 — Search toolbar and tags (decisions 1–5, O1, O5)

- Files: `src/components/SearchBar.astro` (field: fill, no border, focus outline, corner radius from O1), `src/components/FilterIndicator.astro` (one chip button with name + ✕ replacing `#filter-label` + `#filter-clear`; "About" as a text link), `src/components/Gallery.astro` (script: fill and listen to the new chip; keep the ids the checks use or update them together), `src/components/Tag.astro` (active state), `docs/artist-pages-plan.md` (pointer, decision 5), `scripts/check-artist-pages.mjs` (replace the 32 px circle check, `scripts/check-artist-pages.mjs:510` to `scripts/check-artist-pages.mjs:528`, with section 1's chip and link criteria), `scripts/check-search.mjs` (field border, background and focus outline).
- Check: the criteria of section 1 marked [PR 1], in `check-artist-pages.mjs` and `check-search.mjs`; screenshots at 390 and 1440 px in the PR description.
- Must not break: the bar ✕ removing the artist and keeping the search (`scripts/check-search.mjs:247`), `?artist=` reloads, the About link's hidden state (`scripts/check-artist-pages.mjs:432`), `smoke-i18n.mjs` (`scripts/smoke-i18n.mjs:227` clicks `#filter-clear`).

### PR 2 — Detail view (O2, O4)

Written once O2 and O4 are answered.

### PR 3 — Artist page links (O3)

Written once O3 is answered.

## 8. Verification

Run locally before each PR, and in CI (`.github/workflows/pr-checks.yml`):

- `npm run build` → exit 0. CI: `build` job.
- `npm run test:scripts` → all tests pass. CI: `plans` job.
- `npm run check-plans -- docs/controls-plan.md` → no error. CI: `plans` job, on changed plans.
- `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/check-search.mjs`, `node scripts/check-photo-pages.mjs` → exit 0. CI: `smoke` job.
- Not enforced by CI: how the colours look on a real screen (O5). Checked by Romu on the PR's screenshots and after deploy.

## 9. Risks

- **The field disappears on some screens.** A #424242 fill on #303030 is a small difference in lightness. Shows on the PR 1 screenshots and on Romu's phone; the fix is one colour in `SearchBar.astro`.
- **Checks bound to `#filter-clear`.** Three scripts click it (Evidence log). If PR 1 renames it without updating them, the `smoke` job fails, so the break is caught in CI before merge.
- **Text link tap area.** A text link is smaller than a pill; PR 1 keeps `min-height: 44px` on "About" and the check measures it.
- Rollback: revert the PR; no content or URL changes.

## 10. Evidence log

Excerpts: of the 8 white 1 px outline hits, all 8 are real controls (listed in Current state). Of the 7 `5.1` hits, all are comments citing the rule. `class="tag`: 2 real tags (`src/components/Tag.astro:14`, `src/components/Detail.astro:118`), 1 container (`src/components/Tag.astro:12`). `#filter-clear|#filter-artist-link` in scripts: 20 lines in 3 files.

```evidence
rg -n 'border: 1px solid var\(--main-color\)' src/components → 8
rg -n 'border-radius: 22px' src/components → 4
rg -n '5\.1' src/components → 7
rg -n 'filled' src/components → 2
rg -n 'class="tag' src/components → 3
rg -n '#filter-clear|#filter-artist-link' scripts → 20
rg -n 'link-button' src/components → 5
```
