# Implementation plan — Artist pages

Single, self-contained reference for implementing artist pages. Decisions taken with Romu on 2026-12-02 win over any older notes.

Revision 1 (2026-12-02): initial plan.

## 1. Goal and scope

A street-art artist gets a page at /artists/<slug> (name, bio, links, the artist's photos), reachable from the tag chips on photos. The page has a "Show in the gallery" button that opens /streetart?artist=<slug> with the gallery pre-filtered on that artist.

In scope: the artists content collection, src/lib/artists.ts, the dynamic route src/pages/artists/[...slug].astro, tag chips becoming links, and the ?artist= query param on the street art gallery.
Out of scope (phase 2, later): the /artists index page + menu entry, a map of the artist's works, stats on the artist page, per-artist RSS, artist pages for the fonts gallery. No stats are stored (decided 2026-12-02); anything countable is computed at build time if ever needed.

## 2. Decisions

| # | Decision |
|---|---|
| A1 | artists collection, one JSON per artist in src/content/artists/; the file name is the slug (ador.json -> /artists/ador), same convention as walls. |
| A2 | The tag field on street-art entries stays the source of truth for membership. Matching: split on "+", trim, compare case-insensitively and accent-insensitively against the artist's name + aliases. |
| A3 | Stored fields only: name, aliases, bio, links[], avatar?, basedIn?, visible, featured. No stats, no derived data in the files. |
| A4 | visible: false -> no page generated (404) and tag chips render as plain text, not links. |
| A5 | Consent refusal = authored message in bio; no dedicated field. |
| A6 | Routes: /artists/[...slug].astro now, /artists/index.astro later. All shared logic lives in src/lib/artists.ts from PR 1, so the index is one page later. |
| A7 | links is a generic [{ label, url }] array; the UI renders each entry as a pill button. |
| A8 | Works on the artist page reuse Gallery/Item/Thumbnail/Detail unchanged, sorted pubDate descending. |
| A9 | "Show in the gallery" button -> /streetart?artist=<slug>; the gallery's existing client-side tag filter is triggered from the query param (PR 4). |
| A10 | bio is plain text, newlines preserved; no markdown renderer dependency in v1. |
| A11 | Fonts gallery untouched. Adding an artist = a hand-written JSON file in a PR; gallery-ingest and add-items.mjs unchanged. |
| A12 | Links are BASE_URL-aware: the site is served under /galleries/ on GitHub Pages. |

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

src/lib/artists.ts:

- getArtists(), getVisibleArtists()
- normalizeName(s): lowercase, NFD + strip diacritics, trim
- getArtistBySlug(slug)
- getArtistForTag(tag): matches a single tag value against name + aliases
- getWorksForArtist(artist): street-art entries whose split tags match, pubDate descending
- checkArtists(artists): build-time errors on file name not matching /^[a-z0-9-]+$/ and on two artists with the same normalized name; warning (allowed) for a visible artist with zero works, which renders the empty state

## 4. Work packages (one PR each, in this order; each depends on the previous)

Test convention for every PR: npm run build (astro check && astro build) must pass, plus a Playwright check script modeled on scripts/measure-load.mjs (serve dist/ under /galleries/, fresh browser context per scenario). UI PRs add or extend scripts/check-artist-pages.mjs.

### PR 1 — Data model + lib (no visible change)
1. Add the artists collection to src/content.config.ts (schema in section 3).
2. Create src/lib/artists.ts (API in section 3).
3. Seed src/content/artists/ador.json (visible; the tag exists on real entries) and one more artist with visible: false to exercise the guard in later PRs.
4. scripts/check-artist-pages.mjs at this stage validates the artist JSON files (required fields, slug format, no normalized-name collisions) and asserts the built street art page still shows the same thumbnails as before (no visible change).

Done when: build passes, the validation script fails on a deliberately broken fixture, and the street art page is unchanged.

### PR 2 — Artist page route
1. src/pages/artists/[...slug].astro: getStaticPaths() over visible artists (params: { slug: artist.id }); call checkArtists there so a bad artist file fails the build.
2. The page uses the Page layout. Contents: back link to the street art gallery, h1 name, avatar if set, basedIn, bio, link buttons, a "Show in the gallery" button -> /streetart?artist=<slug> (BASE_URL-aware), then <Gallery collection={works} compare={pubDateDesc} /> reusing the existing components; empty state "No works published yet." when works is empty.
3. Invisible artists are not in getStaticPaths, so their URL 404s.

Done when (Playwright on dist): /galleries/artists/ador/ returns 200, shows the name, the button href, and exactly the thumbnails of the entries tagged Ador; the invisible artist's URL returns 404; the empty state renders for a visible artist with no works.

### PR 3 — Tag chips link to artist pages
1. Gallery.astro resolves each tag via getArtistForTag (imported from src/lib/artists.ts) and passes the artist down to Item -> Tag.
2. Tag.astro: if an artist matches and is visible, render <a class="tag" href="/artists/<slug>">; otherwise keep the current <span>. Keep the .tag class and data-tag attribute: the gallery filter listens on them.

Done when (Playwright): in a detail view, the chip of a known visible artist is a link to /artists/<slug>; chips of the invisible artist and of an unknown tag are non-links; clicking a chip still toggles the gallery filter as before.

### PR 4 — ?artist= on the street art gallery
1. Gallery.astro renders a <script type="application/json" id="artist-slug-map"> mapping slug -> tag display name for all artists.
2. Client script on DOMContentLoaded: read ?artist=; if it maps to a tag, call the existing filterByTag(tag); otherwise ignore the param. The clear button and filter indicator are unchanged.

Done when (Playwright): /galleries/streetart/?artist=ador shows only Ador-tagged thumbnails, with the filter indicator visible and the matching chip .active; ?artist=unknown shows everything; the clear button resets the filter.

## 5. Phase 2 (later, not in these PRs)

/artists index page (one page over getVisibleArtists(), alphabetical with featured first), a menu entry, per-artist RSS, a map of the artist's works (parse geo or join through wall lat/lon — no new data needed), build-time stats on the artist page if ever wanted.
