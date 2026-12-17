# Implementation plan — Artist pages

Single, self-contained reference for implementing artist pages. Decisions taken with Romu on 2026-12-02 and 2026-12-04 win over any older notes. Section 5 is the visual spec; it is complete without the design canvas. The canvas ("Galleries — Artist pages UI", Romu's claude.ai artifacts) is background only.

Revision 5 (2026-12-11): section 4, PR 4 item 3: the previous / next arrows stay as they render, 42 px, not the 48 px optical match that PR 4 aimed for (Romu — chat claude 2026-12-11, #103). No change to the site.
Revision 4 (2026-12-04): O1 decided yes. The artist page gets a filled "See <name>'s photos →" button that opens the street art gallery filtered on the artist through ?artist=<slug> (A19, A20). Both are added to PR 3. O2 confirmed.
Revision 3 (2026-12-04): design review. The artist page has no photo grid; it shows a figures line instead (photo count, date of the last photo). In the detail view, each artist is a small button: "Ador →" opens the artist page when the artist has one, a plain "Gaëts" filters the gallery otherwise; label "Artist" / "Artists". "About <name> →" is right-aligned in the filter bar. A site-wide button rule (section 5.1) is added, with its own PR for the components that already exist. Dropped: Gallery reuse on the artist page, the showWalls and currentArtist props, the wall-section rule (rev 2 A8, A15).
Revision 2 (2026-12-04): chips always filter; artist page reached through separate links; ?artist= dropped; back link added.
Revision 1 (2026-12-02): initial plan.

## 1. Goal and scope

A street-art artist gets a page at /artists/<slug>: name, based in, figures, bio, links.

Visitor journey:
1. **Gallery grid**: tapping an artist chip on a thumbnail filters the gallery in place, as today. While the filter is on, the filter bar shows `Ador ✕` on the left and the text link `About Ador →` on the right; the link appears only when that artist has a visible page.
2. **Detail view**: the Artist row shows one small button per artist. An artist with a visible page: `Ador →`, a link to the page. Any other artist: `Gaëts`, a button that filters the gallery, as today.
3. **Artist page**: `← Street art` back link, then the header. No photos: the visitor comes from the gallery and goes back to it. The space below the header is kept free for a map (phase 2).
4. **Artist without a page** (no file, visible: false) or unknown: chips and detail-view buttons filter; no link anywhere.

In scope: the artists collection, src/lib/artists.ts, the route src/pages/artists/[slug].astro, the detail-view artist buttons, the filter-bar link, the back link, the button rule on existing components (PR 4).
Out of scope (phase 2): a map of the artist's works (in the space below the header), the /artists index + menu entry, per-artist RSS, artist pages for the fonts gallery.

## 2. Decisions

| # | Decision |
|---|---|
| A1 | artists collection, one JSON per artist in src/content/artists/; the file name is the slug (ador.json -> /artists/ador), same convention as walls. |
| A2 | The tag field on street-art entries stays the source of truth for membership. Matching: split on "+", trim, compare case-insensitively and accent-insensitively against the artist's name + aliases. |
| A3 | Stored fields only: name, aliases, bio, links[], avatar?, basedIn?, visible, featured. No stats stored; the figures (A17) are computed at build time. |
| A4 | visible: false -> no page generated (404) and no link to it anywhere. The artist's chips and buttons still filter. |
| A5 | Consent refusal = authored message in bio; no dedicated field. |
| A6 | Routes: /artists/[slug].astro now, /artists/index.astro later. Shared logic lives in src/lib/artists.ts. |
| A7 | links is a generic [{ label, url }] array; each renders as a large outlined button with a ↗ icon (they leave the site). |
| A8 | The artist page shows no photos. Gallery/Item/Thumbnail/Detail are not used on it. Supersedes rev 2 A8 and A15. |
| A9 | Thumbnail chips always filter and never navigate. In the detail view, an artist with a visible page is a link, any other artist is a filter button (A13). |
| A10 | bio is plain text, newlines preserved; no markdown renderer in v1. Empty bio, basedIn or links: the element is not rendered. |
| A11 | Fonts gallery untouched. Adding an artist = a hand-written JSON file in a PR; gallery-ingest and add-items.mjs unchanged. |
| A12 | Every href is built from import.meta.env.BASE_URL (site served under /galleries/). |
| A13 | Detail view, Artist row: label "Artist" for one artist, "Artists" for several. One small button per artist, in tag order. Visible page -> `<a>` "Name →" to the page, aria-label "About <name>", no .tag class, no data-tag. Otherwise -> the existing filter `<button class="tag artist" data-tag>`, restyled as a small button. "Unknown" keeps today's italic text. |
| A14 | Filter bar: `About <name> →` text link, pushed to the right end of the bar (margin-left: auto), shown only when the filtered artist has a visible page. |
| A16 | Back link `← Street art`: href to the street art gallery; on click, if document.referrer is the street art gallery of this site, history.back() instead, so the browser restores the gallery state. |
| A17 | Figures line on the artist page: "<n> photos · Last photo <date>" ("1 photo" when n = 1), date en-GB long (20 June 2026), UTC, from the latest pubDate among the artist's works. n = 0: the line reads "No photos published yet." |
| A18 | Button rule (section 5.1) applies site-wide. Existing components are brought in line in a separate PR (PR 4). |
| A19 | Artist page: "See <name>'s photos →" button, right after the figures line. Large filled button (the page's one filled button, 5.1), arrow icon. href <base>streetart/?artist=<slug>. Not rendered when the artist has no photos. "Photos", not "works": it matches the figures line, and several photos can show one artwork. |
| A20 | ?artist=<slug> on the street art gallery: on load, if the slug belongs to a visible artist, the gallery is filtered on that artist. An item matches when one of its chips' data-tag is one of the tag values that map to the slug (inverse of getArtistLinksByTag). The filter bar shows the artist's name, matching chips get .active, and `About <name> →` appears as in A14. Unknown or invisible slug: the param is ignored. The clear button resets the filter; the URL is left as is. |
| → / ↗ | → = a page on this site; ↗ = a link that leaves the site. |

Decided after review:
- **O1** yes: "See <name>'s photos →" on the artist page, for visitors arriving from a shared link or a search engine (A19, A20).
- **O2** ador.json is seeded in PR 1 with name only (empty bio, basedIn, links → not rendered). Romu supplies real content in later PRs.

## 3. Data model

src/content/artists/<slug>.json — schema added in src/content.config.ts, same glob + zod style as the other collections:

```json
{
  "name": "Ador",
  "aliases": ["ADOR"],
  "bio": "...or the artist's refusal message...",
  "links": [{ "label": "Website", "url": "https://example.com" }],
  "avatar": "./images/ador.jpg",
  "basedIn": "Nantes",
  "visible": true,
  "featured": false
}
```

zod schema: name string; aliases string[] default []; bio string default ""; links array of { label: string, url: string().url() } default []; avatar image() optional; basedIn string optional; visible boolean default true; featured boolean default false.

avatar is in the schema but not rendered in v1 (no design for it yet).

src/lib/artists.ts:

- getArtists(), getVisibleArtists()
- normalizeName(s): lowercase, NFD + strip diacritics, trim
- getArtistBySlug(slug)
- getArtistForTag(tag): matches a single tag value against name + aliases
- getWorksForArtist(artist): street-art entries whose split tags match, pubDate descending
- getArtistFigures(artist): { count, lastPubDate | null }, from getWorksForArtist
- getArtistLinksByTag(entries): for every distinct single tag value in the entries, the visible artist it matches, as { tag -> { slug, name } }. Used by the detail view and the filter bar.
- checkArtists(artists): build-time errors on file name not matching /^[a-z0-9-]+$/ and on two artists with the same normalized name; warning (allowed) for a visible artist with zero works.

## 4. Work packages (one PR each)

PR 1 → 2 → 3 in this order. PR 4 is independent and can be merged before or after them.

Test convention for every PR: npm run build (astro check && astro build) must pass, plus a Playwright check script modeled on scripts/measure-load.mjs (serve dist/ under /galleries/, fresh browser context per scenario). UI PRs add or extend scripts/check-artist-pages.mjs. Sizes are checked with getBoundingClientRect / getComputedStyle against section 5.

### PR 1 — Data model + lib (no visible change)
1. Add the artists collection to src/content.config.ts (section 3).
2. Create src/lib/artists.ts (section 3).
3. Seed src/content/artists/ador.json (name only, visible) and one artist with visible: false, both matching real tags.
4. scripts/check-artist-pages.mjs validates the artist files (required fields, slug format, no normalized-name collisions) and asserts the street art page is unchanged.

Done when: build passes; the validation script fails on a deliberately broken fixture; getArtistFigures(ador) returns the count of entries tagged Ador and their latest pubDate; the street art page is unchanged.

### PR 2 — Artist page
1. src/pages/artists/[slug].astro: getStaticPaths() over visible artists (params: { slug: artist.id }); call checkArtists there.
2. Page layout, section 5.2: back link (A16), eyebrow, h1, basedIn, figures line (A17), bio, link buttons. Elements with empty data are not rendered (A10). No photos, no Gallery.
3. Invisible artists are not in getStaticPaths, so their URL 404s.

Done when (Playwright on dist): /galleries/artists/ador/ returns 200 and shows the name and the figures line with the right count and date; with an empty bio, no bio element exists; an artist with links renders one 44 px button per link with target="_blank" rel="noopener"; the invisible artist's URL returns 404; an artist with zero works shows "No photos published yet."; the back link's href is /galleries/streetart/ and, when the page was opened from the gallery, clicking it returns to the gallery. The script also records, without failing, whether the gallery's scroll position is restored; the result goes in the PR description.

### PR 3 — Detail view buttons, filter bar link, ?artist= and "See photos" button
1. Gallery.astro: build getArtistLinksByTag(sorted); pass it to Item -> Detail; render it as <script type="application/json" id="artist-links"> for the client script.
2. Detail.astro, Artist row (A13, section 5.3): dt text "Artist" or "Artists"; each artist rendered as a small button. With a visible page: `<a class="artist-link" href="<base>artists/<slug>/" aria-label="About <name>">Name <arrow icon></a>`. Without: the existing `<button type="button" class="tag artist" data-tag>`, restyled. Update the comment on line 76.
3. Gallery.astro filter bar (A14, section 5.4): `<a id="filter-artist-link" hidden>` after #filter-clear, margin-left: auto. filterByTag() looks the tag up in #artist-links: found → set href and text `About <name> →`, show; else hide. clearFilter() hides it.
4. Gallery.astro client script (A20): on DOMContentLoaded, read ?artist=; invert #artist-links to slug -> [tag values]; if found, filter on those tag values (generalise filterByTag to a list of tags plus a display label, or add filterByArtist). Otherwise do nothing.
5. src/pages/artists/[slug].astro (A19, section 5.2): add the "See <name>'s photos →" button after the figures line, only when the artist has at least one photo. It lands in this PR, not PR 2, so it never points at an unfiltered gallery.

Done when (Playwright):
- Detail view of an Ador photo: one link "Ador" with an arrow, href /galleries/artists/ador/, height 32 px; clicking it opens the page.
- Detail view of a two-artist photo where one has no page: the label reads "Artists"; the artist without a page is a button; clicking it filters the gallery (no navigation).
- Detail view of an unknown photo: unchanged italic "Unknown".
- Thumbnail chips still filter exactly as before.
- Filter on Ador: the bar shows `About Ador →`, its right edge aligned with the bar's right padding; filter on an artist without a page: no link; after clearing: no link.
- /galleries/streetart/?artist=ador shows exactly the thumbnails tagged Ador (multi-artist entries included), the filter bar reads Ador with `About Ador →`, and the clear button shows everything again; ?artist=nobody and the invisible artist's slug show the unfiltered gallery.
- On /galleries/artists/ador/, the "See Ador's photos →" button is 44 px high, filled white, and leads to the filtered gallery above; for a visible artist with no photos, the button is absent.

### PR 4 — Button rule on existing components (independent)
Brings the existing UI in line with section 5.1. No behaviour change.
1. Wall date buttons (.wall-button in Detail.astro): border-radius 8px → 22px (fully rounded); their arrow icons 16 → 18 px.
2. Map link (.map-link): icon 16 → 18 px.
3. Close button: icon 16 → 18 px. Previous / next: their arrow symbols render at 24 px today; bring them to the same optical size as the close icon (18 px if the symbol has no inner padding; check side by side). As built: the arrow SVG is 48 px (`src/components/Detail.astro:58,63`) but renders at 42 px, shrunk inside the 44 px button with its 1 px border, so the chevron is slightly smaller than the optical match. Romu prefers it at 42 px (Romu — chat claude 2026-12-11, #103); `scripts/check-artist-pages.mjs` asserts 42 px.
4. Filter clear (#filter-clear in Gallery.astro): 1.4rem → 32 px circle; replace the "✕" character with a 14 px stroke icon (same drawing as the close icon).

Done when (Playwright): every element listed above has the size and radius of section 5.1; the "This wall over time" states still render as in docs/wall-design/ apart from the corner radius; keyboard use unchanged.

## 5. Visual spec

Since 2026-12-17, section 5.1 is the rule for actions only: inputs, filters and navigation follow `docs/controls-plan.md`, which replaces 5.3 and 5.4 where they differ.

Existing tokens: --main-color (white), --active-background-color (#464646), page background #303030, Inter for UI text, Montserrat (light) for page titles.

### 5.1 Button rule

One shape, two sizes, two styles.

| | Large | Small |
|---|---|---|
| Use | Main actions of a screen: previous / next / close, See on the map, wall date buttons, artist external links | Inside the metadata: detail-view artist buttons, filter clear |
| Height | 44 px (icon-only: 44 px circle) | 32 px (icon-only: 32 px circle) |
| Corners | fully rounded (radius = height / 2) | fully rounded |
| Text | 15 px, weight 500 | 14 px, weight 500 |
| Side padding | 18 px | 14 px |
| Icon | 18 px, 2 px stroke | 14 px, 2 px stroke |
| Gap text–icon | 10 px | 6 px |
| Tap area | 44 px | 44 px: the visible button stays 32 px; extend the hit area with a transparent ::before inset -6px 0 |

Styles:
- **Filled**: background white, text #464646. At most one per screen, its main action (See on the map).
- **Outlined**: 1 px solid white border, transparent background, white text. Everything else.
- Hover: background #5a5a5a on outlined buttons. Focus-visible: 2 px white outline, 2 px offset.

Not buttons, unchanged: thumbnail tag chips (12 px, 4 px radius, white at 70 %), and text links (underline at 45 % white, 0.25em offset, → in the text).

### 5.2 Artist page

Background #303030, white text.
- Back link: top left, `← Street art` (arrow icon 16 px + text), 15 px weight 500, min-height 44 px, no underline (underline on hover). Container max-width 1440 px, 32 px side padding (16 px on phone).
- Header: centered column, max-width 680 px, 14 px gap (12 px on phone):
  - eyebrow "ARTIST": 12 px, uppercase, letter-spacing 0.08em, white 70 %;
  - h1 name: Montserrat 300, 48 px (40 px on phone), line-height 1.1;
  - "Based in <basedIn>": 15 px, white 80 %;
  - figures line (A17): 13 px, white 70 %;
  - "See <name>'s photos →" (A19): large filled button, text #303030 on white, 18 px arrow icon after the label, 4 px extra space above;
  - bio: 15 px, line-height 1.6, white 88 %, left-aligned, white-space: pre-line;
  - links: large outlined buttons with a ↗ icon after the label, centered, wrapping, 10 px gap, 18 px extra space above (separates them from the bio).
- Below the header: nothing in v1 (space kept for the phase 2 map). Bottom padding 80 px.

### 5.3 Detail view, Artist row

- dt: "Artist" or "Artists", existing .fields dt style; padding-top adjusted so the label lines up with the middle of the 32 px buttons.
- dd: flex, wrap, 8 px gap.
- Each artist: small outlined button (5.1). With a page: name + → icon (14 px), whole button is the link. Without: name only, filters.

### 5.4 Filter bar

- Left: filtered name (weight 500) + clear button (small icon-only, 32 px circle, 14 px icon).
- Right (margin-left: auto): `About <name> →` text link, 14 px weight 500, min-height 44 px.
