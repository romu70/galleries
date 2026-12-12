# Implementation plan — Gallery search, v1 (existing data only)

## 1. Goal

Let a visitor narrow the street-art gallery by **artist, city, country and year**, using only fields that already exist (`place`, `pubDate`, `tag`) and the artist files. No new content fields, no tagging, no server. Subjects, technique and colour are a later iteration.

Acceptance criteria (checked on `dist/` in Chromium, both locales). The PR that makes each one testable is in brackets.

- [PR 2] On street-art pages, the country is shown in the page language in the place under each thumbnail, in the detail title and in the image alt text: "Napoli, Italy" on `/streetart/`, "Napoli, Italie" on `/fr/streetart/`. City names stay as stored. Fonts pages keep the stored place (`Barcelona, Spain`).
- [PR 5] A search toolbar sits between the page heading and the grid, on `/streetart/` and `/fr/streetart/`. `/fonts/` and `/fr/fonts/` have no toolbar.
- [PR 5] One search field, and no other control. Typing narrows the grid as you type. Matching ignores case and accents and covers the artist names and their aliases, the city, the country (stored, English and French name) and the year photographed. `rezé`, `Reze` and `REZÉ` give the same result; `italie` and `italy` both find the Italian photos, on either locale.
- [PR 5] Several words combine with AND, each word matching anywhere in the photo's text: `nantes 2025` shows the photos taken in Nantes in 2025; `ador nantes` shows Ador's photos in Nantes. A photo with several artists (`Ador + Shok`) matches `shok`.
- [PR 5] The field's placeholder says what it searches: "Artist, city, country or year" / "Artiste, ville, pays ou année".
- [PR 5] A result count ("1 photo", "42 photos") updates as you type; screen readers hear it once typing pauses for 1 s. Zero results shows an empty state with a "Clear filters" button.
- [PR 4] Clicking an artist chip (thumbnail or detail pane) still filters, now through the same state. `?artist=<slug>` from artist pages and the artist map still works (A20 of `docs/artist-pages-plan.md`).
- [PR 4] Arrow keys and the detail pane's previous/next buttons skip hidden photos. Arrow keys typed inside a text field never switch photos.
- [PR 4] Opening a photo of the same wall that the filters hide clears the filters and says so (today's behaviour, generalised).
- [PR 6] The search is in the URL: loading `/streetart/?q=reze+2025` shows the same filtered grid, and the language switcher keeps it. A chip of an artist with a page writes `?artist=<slug>`; a chip of an artist without a page writes `?artist=<name as on the photo>`; both reload to the same grid.

## 2. Baseline

Verified against main @ 66345cb3c83bdc498788d81de46a63dd8e8e1f66 on 2026-12-12. Re-baselined from 3c05672: since then main merged the place fixes (#112, #113), positions for 7 photos (#114) and the artist map (#115–#118), which moved lines in `src/i18n/ui.ts`, `.github/workflows/pr-checks.yml` and `package.json`. `src/components/Gallery.astro`, `Item.astro`, `Tag.astro` and `LanguageSwitcher.astro` did not change. Revision 2 (same baseline) answers the `plan-review` findings on PR #120.

## 3. Current state

- One page per gallery holds every photo in the DOM. `src/components/Gallery.astro:38` renders the grid, one `.item` per entry (`src/components/Item.astro:8`). The street-art gallery has 431 entries and the fonts gallery has 118 (Evidence log). `Gallery.astro` is shared: `src/components/StreetartPage.astro:30` and `src/components/FontsPage.astro:29` both render it.
- Filtering already exists, for one facet. `applyFilter` (`src/components/Gallery.astro:150`) hides `.item`s whose chips' `data-tag` is not in a list, and rebuilds `visibleThumbnails` (`src/components/Gallery.astro:161`), which keyboard and previous/next navigation use. `clearFilter` is at `src/components/Gallery.astro:192`.
- Chips carry the raw tag value in two places: thumbnails (`src/components/Tag.astro:14`) and the detail pane (`src/components/Detail.astro:94`). On fonts, `tag` is the lettering style, so the same chip filters by style there.
- The filter bar `#filter-indicator` (`src/components/Gallery.astro:23`) shows one label, `#filter-label` (`src/components/Gallery.astro:24`), which `scripts/check-artist-pages.mjs:314` reads, a clear button and the "About <artist>" link.
- URL state: only `?artist=<slug>` is read (`src/components/Gallery.astro:136`), mapped to tags through the artist links payload (`src/components/Gallery.astro:62`), dropped when the filter changes (`src/components/Gallery.astro:128`), and carried to the other locale by the language switcher (`src/components/LanguageSwitcher.astro:39`). The artist map links to the gallery with `?artist=<slug>` (`src/components/ArtistMap.astro:40`).
- 22 artists have a file in `src/content/artists` (Evidence log), out of about 164 artist names on photos. Each file can list `aliases` (`src/content.config.ts:53`).
- The keyboard handler listens on `document` for `keyup` (`src/components/Gallery.astro:260`) and does not look at the event target, so arrow keys pressed in a text field would switch photos.
- The wall navigation clears the filter when it opens a hidden photo, with a message that names the artist filter (`src/components/Gallery.astro:242`).
- Data: `place` is one free string "City, Country" (`src/content.config.ts:9`), `pubDate` a date (`src/content.config.ts:10`), `tag` a string, with `+` between several artists (`src/content.config.ts:15`).
- The place is shown in three spots: the thumbnail link (`src/components/Thumbnail.astro:53`, rendered by `src/components/Location.astro:9`), the detail title (`src/components/Detail.astro:77`) and the alt text (`src/components/Detail.astro:45`, `src/components/Detail.astro:46`).
- Countries are spelled in different languages. Street art has `France`, `Italia` and `España`; fonts have `Spain` (8 lines) and `Italia`; no entry says `Italy` (Evidence log).
- No entry carries the ingest placeholder `City, Country` any more (Evidence log): #112 and #113 fixed the last three. The ingest skill still keeps it in two cases (`.claude/skills/gallery-ingest/SKILL.md:236`: the script cannot read EXIF; `.claude/skills/gallery-ingest/SKILL.md:252`: Nominatim fails).
- 197 of 431 street-art entries have `"tag": "unknown"` (Evidence log). The chip shows the localised "Unknown".
- Distinct values (counted with a pipe, `sort | uniq`, not in the Evidence log): 25 street-art cities, about 164 street-art artist names after splitting on `+`, years 2022–2026.
- `normalizeName` (`src/lib/artist-name.mjs:13`) already does the case-and-accent folding needed for search; `normalizedNameKeys` (`src/lib/artist-name.mjs:27`) builds the keys used to match tags to artist files.
- Years are read two ways: `getFullYear` (`src/components/Date.astro:4`, build machine's time zone) and `getUTCFullYear` (`src/components/Detail.astro:31`).
- Browser-side strings come from `#i18n-strings` built in `src/layouts/Page.astro:20`. Gallery strings sit at `src/i18n/ui.ts:37` (en) and `src/i18n/ui.ts:126` (fr).
- CI runs the build, `npm run test:scripts` (`package.json:15`) and three Chromium checks on `dist/` (`.github/workflows/pr-checks.yml:67`, `.github/workflows/pr-checks.yml:69`, `.github/workflows/pr-checks.yml:72`).

**Engine.** In an earlier chat I suggested Pagefind. For v1 it is the wrong tool: Pagefind indexes pages, and a photo here is not a page, it is an `.item` on the gallery page (`src/components/Item.astro:8`). Every value to search is already on that page. v1 filters the DOM, as `applyFilter` does today. Pagefind becomes relevant once there is text to index (OCR) and one URL per photo.

## 4. Open questions

None.

Answered on 2026-12-11/12, now in Decisions: D2–D5, D8–D19.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | v1 uses only existing fields (`place`, `pubDate`, `tag`) and the artist files | Romu — chat Claude 2026-12-11 | 2026-12-11 | Subject/technique tagging first: costs a backfill of 431 entries before anything ships |
| 2 | Client-side filtering of the DOM, no search library | Romu — chat Claude 2026-12-12 | 2026-12-12 | Pagefind: every record needs its own URL (https://pagefind.app/docs/node-api/, `addCustomRecord`) and photos have none; it returns a result list, so the grid would still need this filter. Reconsider once photos have their own URL and OCR text exists |
| 3 | One search field is the only control: no City, Year or Country select | Romu — chat Claude 2026-12-12 | 2026-12-12 | Native selects for City and Year (proposed 2026-12-11): more controls; their per-value counts are lost, which is accepted |
| 4 | Artist found through the free-text field, not a select | Romu — chat Claude 2026-12-12 | 2026-12-12 | A select of ~164 names: unusable on desktop |
| 5 | The query is split into words; a photo matches when every word is a substring of its normalised text (artists, aliases, city, countries, year): AND. An artist chip adds an exact artist filter on top | Romu — chat Claude 2026-12-12 | 2026-12-12 | Whole query as one substring: `nantes 2025` would match nothing; OR between words: `nantes 2025` would return almost everything; whole-word matching: nothing shows until a word is complete |
| 6 | Year from `getUTCFullYear` | Repo convention — `src/components/Detail.astro:31` | 2026-12-11 | `getFullYear`: depends on the build machine's time zone |
| 7 | Search logic in a pure module `src/lib/gallery-search.mjs`, unit-tested in `test:scripts` | Repo convention — `src/lib/artist-name.mjs:13` | 2026-12-11 | Logic inside the page script: not testable without a browser |
| 8 | The toolbar scrolls with the page (not sticky) | Romu — chat Claude 2026-12-12 | 2026-12-12 | Sticky: overlaps the row that `layoutDetail` scrolls to the top of the window |
| 9 | The whole search lives in the URL (`q`, plus `artist`), written with `history.replaceState` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Only `?artist=` (artist plan A20): a search could not be shared and was lost on back navigation |
| 10 | Countries mapped to ISO codes at build time (`src/lib/countries.mjs`), shown with `Intl.DisplayNames` in the page language | Romu — chat Claude 2026-12-12 | 2026-12-12 | Names as stored: `Italia`, `España` and `France` side by side on an English page |
| 11 | v1 on the street-art gallery only; everything new is gated by a `search` prop that only `StreetartPage.astro` passes to `Gallery.astro` | Romu — chat Claude 2026-12-12 | 2026-12-12 | Both galleries: benefit for fonts not established yet |
| 12 | `2024-05-25-01` and `2023-06-11-02` (wall `nantes-w004`) set to `Nantes, France`: done in #112 | Romu — chat Claude 2026-12-12 | 2026-12-12 | Reverse geocoding: blocked here; the wall file already gives the answer |
| 13 | The year searched is the year photographed (`pubDate`); the placeholder says "year" | Romu — chat Claude 2026-12-12 | 2026-12-12 | A "Year photographed" select label: no select any more (D3) |
| 14 | No Country select (covered by D3) | Romu — chat Claude 2026-12-12 | 2026-12-12 | A select for 3 values: one more control for little gain |
| 15 | Font `2025-03-02-01` set to `Orée-d'Anjou, France`: done in #113 | Romu — chat Claude 2026-12-12 | 2026-12-12 | `Champtoceaux`: the delegated commune, likely to differ from what the ingest returns for future photos there |
| 16 | The translated country appears in all three spots: thumbnail place, detail title, alt text; street-art pages only | Romu — chat Claude 2026-12-12 | 2026-12-12 | Visible text only: the alt text would mix "Italia" into an English or French sentence |
| 17 | `?artist=` takes the artist page slug or, for an artist without a page, the tag value as on the photo; the gallery tries the slug first, then a tag whose `normalizedNameKeys` match | Romu — chat Claude 2026-12-12 | 2026-12-12 | Chip fills the search field: loose (chip "No" would also show Chanoir, Shino and Unknown, see Evidence log); nothing in the URL: 142 artists could not be shared |
| 18 | The ingest never ships `City, Country`: when it finds no place, it asks Romu for the town at the batch approval step | Romu — chat Claude 2026-12-12 | 2026-12-12 | Build warning instead of failure: placeholders would reach the site again |
| 19 | Artist aliases from the artist files are part of each photo's searchable text | Romu — chat Claude 2026-12-12 | 2026-12-12 | Only the name on the photo: typing the name an artist goes by on their page would find nothing |

## 6. Out of scope

- The fonts gallery: no toolbar, no translated country, no new attributes (D11).
- Subject, technique, colour, orientation: next iteration (needs tagging or image analysis).
- Pagefind or any index file.
- Full-text search over OCR or descriptions.
- Making the place and date in the detail pane clickable as filters (candidate for v2).
- Sorting options (the gallery stays most recent first).
- Map view of the results.

## 7. PR breakdown

**PR 1 — Place rule, country table, ingest.** Add a refinement on the street-art `place` only: two non-empty parts separated by ", ", and not `City, Country`. Add `src/lib/countries.mjs` (stored name → ISO code: `France` FR, `Italia` IT, `España` ES) and fail the build on an unknown street-art country (D10). Update `.claude/skills/gallery-ingest/SKILL.md`: the two fallbacks (`.claude/skills/gallery-ingest/SKILL.md:236`, `.claude/skills/gallery-ingest/SKILL.md:252`) no longer keep `City, Country`; the photo appears in the approval table with "place?" and the skill asks Romu for the town before the entry goes into a PR (D18). Unit tests for `countries.mjs` in `test:scripts`.
Check: `npm run build` passes; the same build fails when one entry is set back to `City, Country` and when one country is set to `Germany` (both done locally, written in the PR); `npm run test:scripts` green.
Must not break: fonts entries (the rule does not apply to them); ingest runs where GPS and Nominatim work (no new question asked).

**PR 2 — Country in the page language (street art).** `Location.astro`, the detail title and the alt text (`src/components/Detail.astro:45`, `src/components/Detail.astro:46`, `src/components/Detail.astro:77`) show the city as stored and the country from `Intl.DisplayNames` in the page locale, when the gallery has `search={true}` (D11, D16). Fonts render as today.
Check: a new case in `scripts/smoke-i18n.mjs` loads a known Italian photo on `/streetart/` and `/fr/streetart/` and expects "Italy" / "Italie" in the thumbnail place, the title and the alt text, and `Spain` unchanged on `/fonts/`.
Must not break: the OSM link on the place (`src/components/Location.astro:9`); `smoke-i18n.mjs` and `check-artist-map.mjs`.

**PR 3 — Search module + data attribute (no visible change).** New `src/lib/gallery-search.mjs`: `parsePlace`, `tokenize(query)`, `matches(haystack, tokens)` (every token is a substring, D5), and `buildHaystack(entry, artistFiles)` with the artist names, their aliases (D19), the city, the stored, English and French country names, the year, and "unknown"/"inconnu" for unknown artists. New `scripts/gallery-search.test.mjs`, added to `test:scripts`. `Item.astro` gets `data-search` (the normalised haystack) only when the gallery has `search={true}`.
Check: `npm run test:scripts` green. The tests cover accents, `+` splitting, AND between words, a year word, `italie`/`italy`/`italia`, an alias, and `unknown`/`inconnu`. `rg -c 'data-search' dist/fonts/index.html` finds nothing.
Must not break: the grid looks and behaves the same; the fonts DOM is unchanged.

**PR 4 — One filter state in `Gallery.astro` (no visible change).** Replace `currentFilter`/`applyFilter(tags)` with a state object `{ q, artistTags }` and one `applyState()`. Thumbnail chips, detail-pane chips and `?artist=` write to the state. `applyArtistParam` resolves a slug first, then a tag by `normalizedNameKeys` (D17). The wall message (`src/components/Gallery.astro:242`) becomes "Filters cleared to show this photo." The `keyup` handler (`src/components/Gallery.astro:260`) returns early when the event target is an `input`, `textarea` or `select`.
Check: `scripts/check-artist-pages.mjs`, `scripts/check-artist-map.mjs` and `scripts/smoke-i18n.mjs` pass unchanged on `dist/`; a new case in `check-artist-pages.mjs` loads `/streetart/?artist=<tag of an artist without a page>` and expects that artist's count.
Must not break: chip toggling (on fonts too, where it filters by style); `#filter-label` (read by `scripts/check-artist-pages.mjs:314`); the "About <artist>" link; the artist map's link (`src/components/ArtistMap.astro:40`); keyboard navigation over visible photos.

**PR 5 — Toolbar UI.** A new `SearchBar.astro`, rendered by `Gallery.astro` above `#filter-indicator` when `search={true}`. Layout:
- Desktop (≥ 768 px): one row, centred, at most the menu width. Search field (magnifier icon, clear ×), result count to its right.
- Phone: the search field takes the full width; the count goes on the line below.
- Same visual language as the detail pane: 1 px white outline, transparent background, white text, 44 px minimum height (button rule from `docs/artist-pages-plan.md` 5.1).
- `#filter-indicator` keeps showing the artist picked from a chip, removable; the text in the field is cleared with its ×.
- The grid updates on `input`, debounced 100 ms. The visible count updates with it; a separate `aria-live="polite"` region gets the count 1 s after the last keystroke.
- Empty state in place of the grid: "No photos match." + "Clear filters".
- New strings in `src/i18n/ui.ts` (en + fr), with the script strings passed through `#i18n-strings`.
New `scripts/check-search.mjs` (Playwright on `dist/`), added to `pr-checks.yml`. It tests the criteria marked [PR 4] and [PR 5] in section 1 on the street-art gallery in both locales, and that `/fonts/` has no toolbar.
Check: `node scripts/check-search.mjs` green; screenshots at 1440 px and 390 px attached to the PR.
Must not break: the existing Chromium checks; the detail pane's position under its row.

**PR 6 — URL state (D9, D17).** Read and write `q` with `replaceState`. Chips write `?artist=<slug>` or `?artist=<tag>` (D17). `LanguageSwitcher.astro` carries only `?artist=` today (`src/components/LanguageSwitcher.astro:40`): extend it to `q`.
Check: `check-search.mjs` gains the criteria marked [PR 6]: a URL with `q`, a chip with and without an artist page, and the language switch, in both locales.

## 8. Verification

- `npm run build` → passes (CI enforces: `build` job).
- `npm run test:scripts` → all tests pass, including the `countries.mjs` tests from PR 1 and `scripts/gallery-search.test.mjs` from PR 3 (CI enforces: `plans` job).
- `node scripts/check-artist-pages.mjs`, `node scripts/check-artist-map.mjs` and `node scripts/smoke-i18n.mjs` on `dist/` → pass, with the new cases of PR 2 and PR 4 (CI enforces: `smoke` job, `.github/workflows/pr-checks.yml:67`).
- `node scripts/check-search.mjs` on `dist/` → passes. CI does not run it before PR 5, which adds it to `pr-checks.yml`.
- `npm run check-plans -- docs/search-plan.md` → no errors (CI enforces on plan PRs).
- Manual, not enforced: VoiceOver on iPhone reads the count once after typing; phone screenshot reviewed by Romu.

## 9. Risks

- **Hidden photos still loading.** `display: none` items do not load their images, but showing them again starts their downloads. Shows as a burst of requests after "Clear all". Acceptable, since lazy loading already applies (`docs/image-loading-plan.md`). Rollback: revert PR 5.
- **Detail pane misplaced.** The wide-view pane is positioned from its row (`layoutDetail`). Filtering while a pane is open would leave it at a stale position. Mechanism: `applyState()` closes the open pane first, as `applyFilter` does today. Active from PR 4.
- **Arrow keys in the field switch photos.** The `keyup` handler is on `document` (`src/components/Gallery.astro:260`). Mechanism: early return on text fields, from PR 4, before the field exists in PR 5.
- **Screen reader flooded.** A count announced on every keystroke. Mechanism: the live region is updated 1 s after the last keystroke, separately from the visible count. Active from PR 5.
- **Ingest blocked by the new rule.** A photo without GPS, or a failed lookup. Mechanism: the skill asks for the town instead of keeping the placeholder; the rule and the skill change ship together in PR 1.
- **Typing lag on phones.** 431 haystacks × number of words per keystroke. Mechanism: debounced by 100 ms. PR 5 measures the time in `check-search.mjs` with 4× CPU throttling and writes it in the PR.
- **Country table out of date (D10).** A new country at ingest fails the build. That is intended; the fix is one line in `src/lib/countries.mjs`.
- **A tag equal to another artist's slug (D17).** The slug wins, so `?artist=<tag>` would show the artist with the page. Mechanism: PR 4 adds a build-time check that no tag value normalises to the slug of a different artist.

## 10. Evidence log

```evidence
rg --files --glob '*.json' src/content/streetarts → 431
rg --files --glob '*.md' src/content/fonts → 118
rg --files --glob '*.json' src/content/artists → 22
rg -l 'City, Country' src/content → 0
rg -n 'City, Country' .claude/skills/gallery-ingest/SKILL.md → 3
rg -n '"place":' src/content/streetarts → 431
rg -n 'item.data.place' src/components → 4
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

`data-tag`: 4 hits, 2 real (`src/components/Tag.astro:14`, `src/components/Detail.astro:94`); the other 2 are comments (`src/components/Tag.astro:6`, `src/components/Detail.astro:86`).

`City, Country` in the ingest skill: 3 hits, 2 are the fallbacks (`.claude/skills/gallery-ingest/SKILL.md:236`, `.claude/skills/gallery-ingest/SKILL.md:252`); `.claude/skills/gallery-ingest/SKILL.md:241` explains why the placeholder is junk.

`item.data.place`: 4 hits, all real: the three spots of section 3 (`src/components/Detail.astro:45`, `src/components/Detail.astro:46`, `src/components/Detail.astro:77`, `src/components/Thumbnail.astro:53`).

URL state, two patterns (rule 4): `searchParams` (intent) gives 2 hits, both in `src/components/Gallery.astro`, where `dropArtistParam` deletes `?artist=` (`src/components/Gallery.astro:128`). `location.search` (syntax) gives 2 hits: the gallery reading `?artist=` (`src/components/Gallery.astro:136`) and the language switcher (`src/components/LanguageSwitcher.astro:39`). A third pattern, code that writes `?artist=` links, adds `src/components/ArtistMap.astro:40` and `src/components/LanguageSwitcher.astro:40` (both in PR 4's or PR 6's scope). `src/lib/artist-map.mjs:19` also uses `URLSearchParams`, but to parse the `geo` field, not the page URL: excluded.

D17 (computed with a script, not in the evidence block): 7 artist names are contained in another, e.g. `no` in `chanoir`, `shino` and `unknown`; `souri` in `grosse souris`.
