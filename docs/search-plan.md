# Implementation plan — Gallery search, v1 (existing data only)

## 1. Goal

Let a visitor narrow the street-art gallery by **artist, city, country and year**, using only fields that already exist (`place`, `pubDate`, `tag`). No new content fields, no tagging, no server. Subjects, technique and colour are a later iteration.

Acceptance criteria (checked on `dist/` in Chromium, both locales):

- A search toolbar sits between the page heading and the grid, on `/streetart/` and `/fr/streetart/`. The fonts gallery (`/fonts/`, `/fr/fonts/`) is unchanged.
- One search field, and no other control. Typing narrows the grid as you type. Matching ignores case and accents and covers the artist names, the city, the country (stored name and page-language name) and the year photographed. `rezé`, `Reze` and `REZÉ` give the same result.
- Several words combine with AND: `nantes 2025` shows the photos taken in Nantes in 2025; `ador nantes` shows Ador's photos in Nantes. A photo with several artists (`Ador + Shok`) matches `shok`.
- The field's placeholder says what it searches: "Artist, city, country or year" / "Artiste, ville, pays ou année".
- A live line gives the result count ("1 photo", "42 photos"; French "1 photo", "42 photos"), announced by screen readers. Zero results shows an empty state with a "Clear filters" button.
- Clicking an artist chip on a thumbnail still filters, now through the same state. `?artist=<slug>` still works (A20 of `docs/artist-pages-plan.md`).
- Arrow keys and the detail pane's previous/next buttons skip hidden photos, as they do today with the artist filter.
- Opening a photo of the same wall that the filters hide clears the filters and says so (today's behaviour, generalised).
- Countries are shown in the page language in the place on thumbnails and in the detail pane: "Napoli, Italy" on `/streetart/`, "Napoli, Italie" on `/fr/streetart/`. City names stay as stored.
- The search is in the URL: loading `/streetart/?q=reze+2025` shows the same filtered grid, and the language switcher keeps the parameter.

## 2. Baseline

Verified against main @ 66345cb3c83bdc498788d81de46a63dd8e8e1f66 on 2026-12-12. Re-baselined from 3c05672: since then main merged the place fixes (#112, #113), positions for 7 photos (#114) and the artist map (#115–#118), which moved lines in `src/i18n/ui.ts`, `.github/workflows/pr-checks.yml` and `package.json`. `src/components/Gallery.astro`, `Item.astro`, `Tag.astro` and `LanguageSwitcher.astro` did not change.

## 3. Current state

- One page per gallery holds every photo in the DOM. `src/components/Gallery.astro:38` renders the grid, one `.item` per entry (`src/components/Item.astro:8`). The street-art gallery has 431 entries and the fonts gallery has 118 (Evidence log).
- Filtering already exists, for one facet. `applyFilter` (`src/components/Gallery.astro:150`) hides `.item`s whose chips' `data-tag` is not in a list, and rebuilds `visibleThumbnails` (`src/components/Gallery.astro:161`), which keyboard and previous/next navigation use. `clearFilter` is at `src/components/Gallery.astro:192`.
- The chips carry the raw tag value: `data-tag={artist}` (`src/components/Tag.astro:14`). On fonts, `tag` is the lettering style (Serif, Sans-Serif, Cursive, Gothical), so the same chip filters by style there.
- The filter bar `#filter-indicator` (`src/components/Gallery.astro:23`) shows one label, a clear button and the "About <artist>" link.
- URL state: only `?artist=` is read (`src/components/Gallery.astro:136`), dropped when the filter changes (`src/components/Gallery.astro:128`), and carried to the other locale by the language switcher (`src/components/LanguageSwitcher.astro:39`).
- The wall navigation clears the filter when it opens a hidden photo, with a message that names the artist filter (`src/components/Gallery.astro:242`).
- Data: `place` is one free string "City, Country" (`src/content.config.ts:9`), `pubDate` a date (`src/content.config.ts:10`), `tag` a string, with `+` between several artists (`src/content.config.ts:15`).
- Countries are spelled in different languages. Street art has `Italia` and `España`, fonts have `Spain` (8 lines) and `Italia`; no entry says `Italy` (Evidence log).
- No entry carries the ingest placeholder `City, Country` any more (Evidence log): #112 set `src/content/streetarts/2024-05-25-01.json` to `Nantes, France`, the place of its wall `nantes-w004` (`src/content/walls/nantes-w004.json:2`), and #113 set `src/content/fonts/2025-03-02-01.md` to `Orée-d'Anjou, France`. Nothing stops a future ingest from writing it again: PR 1 adds the rule.
- 197 of 431 street-art entries have `"tag": "unknown"` (Evidence log). The chip shows the localised "Unknown".
- Distinct values (counted with a pipe, `sort | uniq`, not in the Evidence log): 25 street-art cities (counted before #112), about 164 street-art artist names after splitting on `+`, years 2022–2026.
- `normalizeName` (`src/lib/artist-name.mjs:13`) already does the case-and-accent folding needed for search.
- Years are read two ways: `getFullYear` (`src/components/Date.astro:4`, build machine's time zone) and `getUTCFullYear` (`src/components/Detail.astro:31`).
- Browser-side strings come from `#i18n-strings` built in `src/layouts/Page.astro:20`. Gallery strings sit at `src/i18n/ui.ts:37` (en) and `src/i18n/ui.ts:126` (fr).
- CI runs the build, `npm run test:scripts` (`package.json:15`) and three Chromium checks on `dist/` (`.github/workflows/pr-checks.yml:67`, `.github/workflows/pr-checks.yml:69`, `.github/workflows/pr-checks.yml:72`).

**Engine.** In an earlier chat I suggested Pagefind. For v1 it is the wrong tool: Pagefind indexes pages, and a photo here is not a page, it is an `.item` on the gallery page (`src/components/Item.astro:8`). Every value to search is already on that page. v1 filters the DOM, as `applyFilter` does today. Pagefind becomes relevant once there is text to index (OCR) or one page per photo.

## 4. Open questions

None.

Answered on 2026-12-11/12, now in Decisions: country control (D14), shareable URLs (D9), country names (D10), fonts gallery (D11), street-art placeholder (D12), year label (D13), font placeholder town (D15).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | v1 uses only existing fields (`place`, `pubDate`, `tag`) | Romu — chat Claude 2026-12-11 | 2026-12-11 | Subject/technique tagging first: costs a backfill of 431 entries before anything ships |
| 2 | Client-side filtering of the DOM, no search library | Romu — chat Claude 2026-12-12 | 2026-12-12 | Pagefind: every record needs its own URL (https://pagefind.app/docs/node-api/, `addCustomRecord`) and photos have none; it returns a result list, so the grid would still need this filter. Reconsider once photos have their own URL and OCR text exists |
| 3 | One search field is the only control: no City, Year or Country select | Romu — chat Claude 2026-12-12 | 2026-12-12 | Native selects for City and Year (proposed 2026-12-11): more controls; their per-value counts are lost, which is accepted |
| 4 | Artist found through the free-text field, not a select | Romu — chat Claude 2026-12-12 | 2026-12-11 | A select of ~164 names: unusable on desktop |
| 5 | The query is split into words; a photo matches when every word is found in its artist, city, country or year (AND). An artist chip click adds an exact artist filter on top | Romu — chat Claude 2026-12-12 | 2026-12-12 | Whole query as one substring: `nantes 2025` would match nothing; OR between words: `nantes 2025` would return almost everything |
| 6 | Year from `getUTCFullYear` | Repo convention — `src/components/Detail.astro:31` | 2026-12-11 | `getFullYear`: depends on the build machine's time zone |
| 7 | Facet logic in a pure module `src/lib/gallery-search.mjs`, unit-tested in `test:scripts` | Repo convention — `src/lib/artist-name.mjs:13` | 2026-12-11 | Logic inside the page script: not testable without a browser |
| 8 | The toolbar scrolls with the page (not sticky) | Romu — chat Claude 2026-12-12 | 2026-12-11 | Sticky: overlaps the row that `layoutDetail` scrolls to the top of the window |
| 9 | The whole search lives in the URL (`q`, plus `artist`), written with `history.replaceState` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Only `?artist=` (artist plan A20): a search could not be shared and was lost on back navigation |
| 10 | Countries mapped to ISO codes at build time, shown with `Intl.DisplayNames` in the page language | Romu — chat Claude 2026-12-12 | 2026-12-12 | Names as stored: `Italia`, `España` and `France` side by side on an English page |
| 11 | v1 on the street-art gallery only; the toolbar is rendered when `Gallery.astro` gets `search={true}` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Both galleries: benefit for fonts not established yet |
| 12 | The street-art placeholder becomes `Nantes, France`, the place of its wall; `2023-06-11-02` (same wall, `Rezé, France`) too | Romu — chat Claude 2026-12-12 | 2026-12-12 | Reverse geocoding: blocked here; the wall file already gives the answer |
| 13 | The year searched is the year photographed (`pubDate`), and the placeholder says "year" (superseded the select label by D3) | Romu — chat Claude 2026-12-12 | 2026-12-12 | "Year": reads as the painting year |
| 14 | No Country select: countries are found through the search field only (now covered by D3) | Romu — chat Claude 2026-12-12 | 2026-12-12 | A select for 3 values: one more control for little gain |
| 15 | The font placeholder becomes `Orée-d'Anjou, France` (PR #113; #112 had set `Champtoceaux, France`) | Romu — chat Claude 2026-12-12 | 2026-12-12 | `Champtoceaux`: the delegated commune, likely to differ from what the ingest returns for future photos there |

## 6. Out of scope

- The fonts gallery: no toolbar, no change (D11). `Gallery.astro` is shared, so every street-art change is gated by the `search` prop.
- Subject, technique, colour, orientation: next iteration (needs tagging or image analysis).
- Pagefind or any index file.
- Full-text search over OCR or descriptions.
- Making the place and date in the detail pane clickable as filters (candidate for v2).
- Sorting options (the gallery stays most recent first).
- Map view of the results.

## 7. PR breakdown

**PR 1 — Place rule + country table.** The place fixes (D12, D15) are in PR #112 (merged) and PR #113. Add a refinement on the street-art `place` only: two non-empty parts separated by ", ", and not `City, Country`. Add `src/lib/countries.mjs` (stored name → ISO code: `France` FR, `Italia` IT, `España` ES) and fail the build on an unknown street-art country (D10).
Check: `npm run build` passes; the same build fails when one entry is set back to `City, Country` (done locally, written in the PR).
Must not break: ingest. The `gallery-ingest` skill writes `place`, so its facts are updated in the same PR.

**PR 2 — Search module + data attributes (no visible change).** New `src/lib/gallery-search.mjs`: `parsePlace`, `tokenize(query)`, `matches(haystack, tokens)`, and a haystack builder that reuses `normalizeName`. New `scripts/gallery-search.test.mjs`, added to `test:scripts`. `Item.astro` gets `data-city`, `data-country`, `data-year`, `data-search` (normalised haystack, including the localised "Unknown").
Check: `npm run test:scripts` green. The tests cover accents, `+` splitting, AND between words, a year word, a country typed in English or French, and a placeholder place.
Must not break: the grid looks and behaves the same.

**PR 3 — One filter state in `Gallery.astro` (no visible change).** Replace `currentFilter`/`applyFilter(tags)` with a state object `{ q, artistTags }` and one `applyState()`. The chip click and `?artist=` write to the state. The wall message (`src/components/Gallery.astro:242`) becomes "Filters cleared to show this photo."
Check: `scripts/check-artist-pages.mjs`, `scripts/check-artist-map.mjs` and `scripts/smoke-i18n.mjs` pass unchanged on `dist/`.
Must not break: chip toggling (on fonts too, where it filters by style), the "About <artist>" link, keyboard navigation over visible photos.

**PR 4 — Toolbar UI.** A new `SearchBar.astro`, rendered by `Gallery.astro` above `#filter-indicator` when `search={true}`, which only `StreetartPage.astro` passes. Layout:
- Desktop (≥ 768 px): one row, centred, at most the menu width. Search field (magnifier icon, clear ×), result count to its right.
- Phone: the search field takes the full width; the count goes on the line below.
- Same visual language as the detail pane: 1 px white outline, transparent background, white text, 44 px minimum height (button rule from `docs/artist-pages-plan.md` 5.1).
- `#filter-indicator` keeps showing the artist picked from a chip, removable; the text in the field is cleared with its ×.
- Empty state in place of the grid: "No photos match." + "Clear filters".
- New strings in `src/i18n/ui.ts` (en + fr), with the script strings passed through `#i18n-strings`.
New `scripts/check-search.mjs` (Playwright on `dist/`), added to `pr-checks.yml`. It tests the acceptance criteria of section 1 on the street-art gallery in both locales, and checks that `/fonts/` has no toolbar.
Check: `node scripts/check-search.mjs` green; screenshots at 1440 px and 390 px attached to the PR.
Must not break: the existing Chromium checks; the detail pane's position under its row.

**PR 5 — URL state (D9).** Read and write `q` with `replaceState`. Keep `?artist=`. `LanguageSwitcher.astro` carries only `?artist=` today (`src/components/LanguageSwitcher.astro:39`): extend it to the new parameters.
Check: `check-search.mjs` gains a test that loads a URL with parameters and expects the filtered count, in both locales.

## 8. Verification

- `npm run build` → passes (CI enforces: `build` job).
- `npm run test:scripts` → all tests pass, including `scripts/gallery-search.test.mjs` from PR 2 (CI enforces: `plans` job).
- `node scripts/check-artist-pages.mjs`, `node scripts/check-artist-map.mjs` and `node scripts/smoke-i18n.mjs` on `dist/` → pass unchanged after PR 3 (CI enforces: `smoke` job, `.github/workflows/pr-checks.yml:67`).
- `node scripts/check-search.mjs` on `dist/` → passes. CI does not run it before PR 4, which adds it to `pr-checks.yml`.
- `npm run check-plans -- docs/search-plan.md` → no errors (CI enforces on plan PRs).
- Manual, not enforced: VoiceOver on iPhone reads the count after typing; phone screenshot reviewed by Romu.

## 9. Risks

- **Hidden photos still loading.** `display: none` items do not load their images, but showing them again starts their downloads. Shows as a burst of requests after "Clear all". Acceptable, since lazy loading already applies (`docs/image-loading-plan.md`). Rollback: revert PR 4.
- **Detail pane misplaced.** The wide-view pane is positioned from its row (`layoutDetail`). Filtering while a pane is open would leave it at a stale position. Mechanism: `applyState()` closes the open pane first, as `applyFilter` does today. Active from PR 3.
- **Ingest writes a place the new rule rejects.** Shows as a failed build on the ingest PR. Mechanism: the rule and the skill update ship together in PR 1.
- **Typing lag on phones.** 431 haystacks × number of words per keystroke. Mechanism: filtering runs on `input`, debounced by 100 ms. PR 4 measures the time in `check-search.mjs` with 4× CPU throttling and writes it in the PR.
- **Country table out of date (D10).** A new country at ingest fails the build. That is intended; the fix is one line in `src/lib/countries.mjs`.

## 10. Evidence log

```evidence
rg --files --glob '*.json' src/content/streetarts → 431
rg --files --glob '*.md' src/content/fonts → 118
rg -l 'City, Country' src/content → 0
rg -n '"place":' src/content/streetarts → 431
rg -n '"tag": "unknown"' src/content/streetarts → 197
rg -n 'Spain' src/content → 8
rg -n 'España' src/content → 1
rg -n 'Italy' src/content/streetarts src/content/fonts → 0
rg -n 'data-tag' src/components → 4
rg -n 'searchParams' src/components/Gallery.astro → 2
rg -n 'location.search' src → 2
rg -n 'getFullYear|getUTCFullYear' src → 3
rg -n 'gallery\.' src/i18n/ui.ts → 6
```

URL state, two patterns (rule 4): `searchParams` (intent) gives 2 hits, both in `src/components/Gallery.astro`, where `dropArtistParam` deletes `?artist=` (`src/components/Gallery.astro:128`). `location.search` (syntax) gives 2 hits: the gallery reading `?artist=` (`src/components/Gallery.astro:136`) and the language switcher carrying it to the other locale (`src/components/LanguageSwitcher.astro:39`). The patterns differ because one file writes the URL and the other only reads it. All 4 hits are real.
