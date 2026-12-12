# Implementation plan — Gallery search, v1 (existing data only)

Revision 3 (2026-12-12): implemented by #121 (PR 1), #122 (PR 2), #123 (PR 3), #125 (PR 4), #126 (PR 5) and #128 (PR 6), plus #127 (one-word field label, D20), all merged. Re-baselined on main @ ade738d (AGENTS.md rule 5): Current state now describes the built search, references point at the implemented code, and the Evidence log counts that moved are explained. Decisions D20–D23 record what the PRs settled. The `Barcelona, Spain` example in section 1 is corrected: no fonts entry has that place.
Revision 2 (2026-12-12): answers to the `plan-review` findings on PR #120, decisions D16–D19.
Revision 1 (2026-12-12): initial plan.

## 1. Goal

Let a visitor narrow the street-art gallery by **artist, city, country and year**, using only fields that already exist (`place`, `pubDate`, `tag`) and the artist files. No new content fields, no tagging, no server. Subjects, technique and colour are a later iteration.

Acceptance criteria (checked on `dist/` in Chromium, both locales). The PR that makes each one testable is in brackets. Each one is now tested by `scripts/check-search.mjs` or `scripts/smoke-i18n.mjs` (section 8).

- [PR 2] On street-art pages, the country is shown in the page language in the place under each thumbnail, in the detail title and in the image alt text: "Napoli, Italy" on `/streetart/`, "Napoli, Italie" on `/fr/streetart/`. City names stay as stored. Fonts pages keep the stored place (`Pamplona, Spain`, `Napoli, Italia`).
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

Verified against main @ ade738dbe820579a514d2d4faf5b2280ba3c6893 on 2026-12-12, after #128. Earlier revisions were verified against 66345cb3c83bdc498788d81de46a63dd8e8e1f66.

## 3. Current state

The search is built. What exists on the baseline:

- **Data rule.** A street-art `place` must be `City, Country` with a known country and is never the ingest placeholder: `src/content.config.ts:26` calls `streetartPlaceError` (`src/lib/countries.mjs:53`). The table of stored countries is `COUNTRY_CODES` (`src/lib/countries.mjs:17`: `France`, `Italia`, `España`). Fonts keep a free `place`.
- **Ingest.** A photo with no GPS shows `place?` in the approval table and the skill asks for its town (`.claude/skills/gallery-ingest/SKILL.md:106`, `.claude/skills/gallery-ingest/SKILL.md:111`); a failed reverse geocode asks before commit (`.claude/skills/gallery-ingest/SKILL.md:260`); an unknown country is confirmed with Romu and added to the table (`.claude/skills/gallery-ingest/SKILL.md:165`). `scripts/add-items.mjs` still writes the placeholder; the skill replaces it and the build rejects it.
- **Street art only.** `src/components/StreetartPage.astro:33` passes `search={true}` to `Gallery.astro`; `FontsPage.astro` does not (D11).
- **Country in the page language.** `Item.astro` computes the shown place once (`src/components/Item.astro:11`, `localizePlace` at `src/lib/countries.mjs:77`) and hands it to the thumbnail (`src/components/Thumbnail.astro:53`), the detail title (`src/components/Detail.astro:79`) and the alt text (`src/components/Detail.astro:47`, `src/components/Detail.astro:48`).
- **Searchable text.** `Gallery.astro` builds each photo's haystack with `buildHaystack` (`src/components/Gallery.astro:58`, `src/lib/gallery-search.mjs:71`), aliases from visible artist files only (`src/components/Gallery.astro:25`, D23); `Item.astro` renders it as `data-search` (`src/components/Item.astro:15`). Query side: `tokenize` and `matches` (`src/lib/gallery-search.mjs:34`, `src/lib/gallery-search.mjs:45`).
- **One filter state.** `FilterState` (`src/components/Gallery.astro:78`) holds `q`, the artist tags, the label and the `?artist=` value; `applyState` (`src/components/Gallery.astro:237`) is the only place that hides items, and closes the open pane first (`src/components/Gallery.astro:238`). Chips write the artist (`src/components/Gallery.astro:143`), `clearArtist` and `clearAll` remove it (`src/components/Gallery.astro:216`, `src/components/Gallery.astro:224`).
- **`?artist=`.** `applyArtistParam` (`src/components/Gallery.astro:186`) tries an artist page slug, then tag values by normalised name (D17). `checkTagSlugCollisions` (`src/lib/artists.ts:107`, run at `src/components/StreetartPage.astro:13`) fails the build on a tag that normalises to another artist's slug.
- **Toolbar.** `SearchBar.astro`, rendered at `src/components/Gallery.astro:30`: one field and the count. Input debounced 100 ms (`src/components/Gallery.astro:281`); count and empty state after every `applyState` (`src/components/Gallery.astro:318`); live region 1 s after the last keystroke (`src/components/Gallery.astro:328`); empty state at `src/components/Gallery.astro:46`. Strings at `src/i18n/ui.ts:40` (en) and `src/i18n/ui.ts:136` (fr); script strings at `src/layouts/Page.astro:24`.
- **Keyboard and walls.** The `keyup` handler ignores text fields (`src/components/Gallery.astro:404`). A wall jump to a hidden photo clears every filter and says so (`src/components/Gallery.astro:382`).
- **URL.** `syncUrl` (`src/components/Gallery.astro:171`) writes `?q=` and `?artist=` with `replaceState` after every change; `?q=` is read at load (`src/components/Gallery.astro:274`). The language switcher carries both (`src/components/LanguageSwitcher.astro:42`). The artist map still links with `?artist=<slug>` (`src/components/ArtistMap.astro:40`).
- **Tests.** Unit tests `scripts/countries.test.mjs` and `scripts/gallery-search.test.mjs` run in `test:scripts` (`package.json:15`). `scripts/check-search.mjs` runs in the `smoke` job (`.github/workflows/pr-checks.yml:74`), after `smoke-i18n.mjs`, `check-artist-pages.mjs` and `check-artist-map.mjs`.
- **Data today** (Evidence log): 431 street-art entries, 118 fonts, 22 artist files, none with `"visible": false`; no entry carries `City, Country`.

**Engine.** In an earlier chat I suggested Pagefind. For v1 it is the wrong tool: Pagefind indexes pages, and a photo here is not a page, it is an `.item` on the gallery page (`src/components/Item.astro:15`). Every value to search is already on that page. v1 filters the DOM in `applyState`. Pagefind becomes relevant once there is text to index (OCR) and one URL per photo.

## 4. Open questions

None.

Answered on 2026-12-11/12, now in Decisions: D2–D5, D8–D23.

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
| 20 | The search field's label (screen readers) is one word: "Search" / "Rechercher" | Romu — chat Claude Code 2026-12-12 | 2026-12-12 | "Search photos" / "Rechercher des photos" (shipped in #126): no need for the longer label |
| 21 | A highlighted chip turns the artist filter off | Implementation choice flagged for review in https://github.com/romu70/galleries/pull/125, merged | 2026-12-12 | The chip whose tag equals the stored key only (before #125): a chip highlighted by `?artist=` for another spelling narrowed the filter instead |
| 22 | A chip of an artist with a page filters on all that artist's tag values | Repo convention — criterion [PR 6] in section 1 ("both reload to the same grid"); implemented in https://github.com/romu70/galleries/pull/128 | 2026-12-12 | Only the clicked tag value: `?artist=<slug>` would reload to more photos than the click showed |
| 23 | Aliases in the searchable text come from visible artist files only | Implementation choice flagged in https://github.com/romu70/galleries/pull/123, merged | 2026-12-12 | Every artist file: would put an alias of an artist without a page in the page. No effect today: no artist file has `"visible": false` (Evidence log) |


## 6. Out of scope

- The fonts gallery: no toolbar, no translated country, no new attributes (D11).
- Subject, technique, colour, orientation: next iteration (needs tagging or image analysis).
- Pagefind or any index file.
- Full-text search over OCR or descriptions.
- Making the place and date in the detail pane clickable as filters (candidate for v2).
- Sorting options (the gallery stays most recent first).
- Map view of the results.

## 7. PR breakdown

All seven PRs are merged. Each entry says what shipped and where it departs from revision 2.

**PR 1 — Place rule, country table, ingest. Done: #121.** `src/lib/countries.mjs` (table, `splitPlace`, `streetartPlaceError`), the street-art `place` rule in `src/content.config.ts`, the ingest skill change (D18), `scripts/countries.test.mjs`. Departure: the place splitter lives in `countries.mjs` as `splitPlace`; PR 3's `parsePlace` wraps it. Checked: the build fails with an entry set to `City, Country` and with a country set to `Germany` (written in #121).

**PR 2 — Country in the page language. Done: #122.** `localizePlace`; `Item.astro` computes the shown place for `Thumbnail.astro` and `Detail.astro`. New case in `scripts/smoke-i18n.mjs` (Napoli and Zaragoza on both street-art pages; Pamplona and Napoli unchanged on fonts).

**PR 3 — Search module and `data-search`. Done: #123.** `src/lib/gallery-search.mjs`, `scripts/gallery-search.test.mjs`. Departure: aliases from visible artist files only (D23).

**PR 4 — One filter state. Done: #125.** State object and `applyState`, D17 resolution, generalised wall message, keyboard guard, `checkTagSlugCollisions`, a `?artist=Shino` case in `scripts/check-artist-pages.mjs`. Departure: a highlighted chip turns the filter off (D21).

**PR 5 — Toolbar UI. Done: #126.** `SearchBar.astro`, count, live region, empty state, strings, `scripts/check-search.mjs` in CI. Label shortened afterwards by #127 (D20).

**PR 6 — URL state. Done: #128.** `syncUrl`, `?q=` at load, chips writing `?artist=<slug>` or `?artist=<tag>`, the language switcher carrying both, [PR 6] cases in `check-search.mjs`. Departure: a chip of an artist with a page filters on all its tag values (D22).

## 8. Verification

- `npm run build` → passes (CI enforces: `build` job).
- `npm run test:scripts` → all tests pass, including `scripts/countries.test.mjs` and `scripts/gallery-search.test.mjs` (CI enforces: `plans` job, `.github/workflows/pr-checks.yml:48`).
- `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/check-artist-map.mjs` and `node scripts/check-search.mjs` on `dist/` → pass (CI enforces: `smoke` job, `.github/workflows/pr-checks.yml:74` for the last one).
- `npm run check-plans -- docs/search-plan.md` → no errors (CI enforces on plan PRs).
- Manual, not enforced, not done yet: VoiceOver on iPhone reads the count once after typing; phone review by Romu.

## 9. Risks

- **Hidden photos still loading.** `display: none` items do not load their images, but showing them again starts their downloads: a burst of requests after "Clear filters". Accepted, since lazy loading already applies (`docs/image-loading-plan.md`). Rollback: revert #126.
- **Detail pane misplaced.** Filtering with a pane open would leave it at a stale position. Mechanism: `applyState` closes the pane first (`src/components/Gallery.astro:238`).
- **Arrow keys in the field switch photos.** Mechanism: early return on text fields (`src/components/Gallery.astro:404`); tested by `check-search.mjs`.
- **Screen reader flooded.** Mechanism: the live region is written 1 s after the last keystroke (`src/components/Gallery.astro:328`), separately from the visible count; tested by `check-search.mjs`.
- **Ingest blocked by the place rule.** Mechanism: the skill asks for the town instead of keeping the placeholder (`.claude/skills/gallery-ingest/SKILL.md:111`).
- **Typing lag on phones.** Mechanism: 100 ms debounce (`src/components/Gallery.astro:281`). `check-search.mjs` prints the cost with 4× CPU throttling: 9–27 ms after the debounce in the runs for #126 and #128.
- **Country table out of date (D10).** A new country at ingest fails the build, by design; the fix is one line in `COUNTRY_CODES` (`src/lib/countries.mjs:17`).
- **A tag equal to another artist's slug (D17).** Mechanism: `checkTagSlugCollisions` (`src/lib/artists.ts:107`) fails the build.

## 10. Evidence log

```evidence
rg --files --glob '*.json' src/content/streetarts → 431
rg --files --glob '*.md' src/content/fonts → 118
rg --files --glob '*.json' src/content/artists → 22
rg -l '"visible": false' src/content/artists → 0
rg -l 'City, Country' src/content → 0
rg -n 'City, Country' .claude/skills/gallery-ingest/SKILL.md → 9
rg -n '"place":' src/content/streetarts → 431
rg -n 'item.data.place' src/components → 2
rg -n '"tag": "unknown"' src/content/streetarts → 197
rg -n 'Spain' src/content → 8
rg -n 'España' src/content → 1
rg -n 'Italy' src/content/streetarts src/content/fonts → 0
rg -n 'data-tag' src/components → 5
rg -n 'data-search' src/components → 1
rg -n 'searchParams' src/components/Gallery.astro → 4
rg -n 'location.search' src → 3
rg -n 'getFullYear|getUTCFullYear' src → 4
rg -n 'gallery\.' src/i18n/ui.ts → 20
```

Counts that moved since revision 2, all from the PRs above:

- `City, Country` in the ingest skill: 3 → 9 (#121). The 9 hits describe the rule, the `place?` question, the patch step and the build check; none keeps the placeholder as a value to ship (`.claude/skills/gallery-ingest/SKILL.md:259`, `.claude/skills/gallery-ingest/SKILL.md:260`).
- `item.data.place`: 4 → 2 (#122). Both hits are in `src/components/Item.astro:12` and `src/components/Item.astro:13`, where the shown place is computed; the three display spots use it.
- `data-tag`: 4 → 5 (#125). The new hit is the D17 lookup over thumbnail chips (`src/components/Gallery.astro:198`). Real hits: `src/components/Tag.astro:14`, `src/components/Detail.astro:96`, `src/components/Gallery.astro:198`; the other 2 are comments (`src/components/Tag.astro:6`, `src/components/Detail.astro:88`).
- `searchParams` in `Gallery.astro`: 2 → 4 (#128). All four are in `syncUrl` (`src/components/Gallery.astro:175` to `src/components/Gallery.astro:178`).
- `location.search`: 2 → 3 (#128: the read of `?q=` at load, `src/components/Gallery.astro:274`). The others: `src/components/Gallery.astro:187` (`?artist=`) and `src/components/LanguageSwitcher.astro:40`.
- `getFullYear|getUTCFullYear`: 3 → 4 (#123): the year in the haystack, UTC (`src/lib/gallery-search.mjs:84`, D6).
- `gallery\.` in `ui.ts`: 6 → 20 (#126): 7 search strings per locale (`src/i18n/ui.ts:40`, `src/i18n/ui.ts:136`).
- New lines: `"visible": false` → 0 files (Gaëts got a page in #124); `data-search` → 1 (`src/components/Item.astro:15`).

D17 (computed with a script in revision 2, not in the evidence block): 7 artist names are contained in another, e.g. `no` in `chanoir`, `shino` and `unknown`; `souri` in `grosse souris`.
