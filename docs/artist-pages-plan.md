# Implementation plan — Artist pages

Single, self-contained reference for implementing artist pages. Decisions taken with Romu on 2026-12-02 and 2026-12-04 win over any older notes.

Revision 2 (2026-12-04): navigation reworked. Artist chips always filter, everywhere; the artist page is reached through separate "Name →" links (detail view, filter bar). PR 3 rewritten (it changed Tag.astro, which only the thumbnails use, and asked for chips that both link and filter). PR 4 (?artist= and "Show in the gallery") dropped: the artist page already shows exactly the photos that filter would show. The wall section is hidden on artist pages. Back link added.
Revision 1 (2026-12-02): initial plan.

## 1. Goal and scope

A street-art artist gets a page at /artists/<slug> (name, bio, links, the artist's photos).

Visitor journey:
1. **Gallery grid**: tapping an artist chip on a thumbnail filters the gallery in place, as today. While the filter is on, the filter bar shows `Ador ✕ · About Ador →`; the link appears only when that artist has a page.
2. **Detail view**: the artist chips keep filtering, as today. Under them, one text link per artist that has a page: `Ador →`.
3. **Artist page**: `← Street art` back link, name, avatar, basedIn, bio, link pills, then the artist's photos with the usual thumbnails and detail view. On this page, chips filter within the page and `Name →` links go to other artists' pages (collaborators).
4. **Artist without a page** (no file, visible: false) or unknown: the chip filters, no link is shown. Nothing changes behaviour depending on context.

In scope: the artists content collection, src/lib/artists.ts, the route src/pages/artists/[slug].astro, the `Name →` links in the detail view, the `About <name> →` link in the filter bar, the back link, hiding the wall section on artist pages.
Out of scope (phase 2, later): the /artists index page + menu entry, a map of the artist's works, stats on the artist page, per-artist RSS, artist pages for the fonts gallery, a ?artist= query param on the gallery. No stats are stored (decided 2026-12-02); anything countable is computed at build time if ever needed.

## 2. Decisions

| # | Decision |
|---|---|
| A1 | artists collection, one JSON per artist in src/content/artists/; the file name is the slug (ador.json -> /artists/ador), same convention as walls. |
| A2 | The tag field on street-art entries stays the source of truth for membership. Matching: split on "+", trim, compare case-insensitively and accent-insensitively against the artist's name + aliases. |
| A3 | Stored fields only: name, aliases, bio, links[], avatar?, basedIn?, visible, featured. No stats, no derived data in the files. |
| A4 | visible: false -> no page generated (404) and no `Name →` / `About <name> →` link anywhere. The chip still filters. |
| A5 | Consent refusal = authored message in bio; no dedicated field. |
| A6 | Routes: /artists/[slug].astro now, /artists/index.astro later. All shared logic lives in src/lib/artists.ts from PR 1, so the index is one page later. |
| A7 | links is a generic [{ label, url }] array; the UI renders each entry as a pill button. |
| A8 | Works on the artist page reuse Gallery/Item/Thumbnail/Detail, sorted pubDate descending. Gallery gets two optional props, both defaulting to today's behaviour: showWalls (false on artist pages) and currentArtist (the page's slug, to hide links to the page itself). |
| A9 | One control, one meaning: an artist chip (thumbnail or detail view) always filters and never navigates. Navigation to an artist page is a separate text link, `Name →`. Supersedes rev 1 A9 ("Show in the gallery" + ?artist=), dropped. |
| A10 | bio is plain text, newlines preserved; no markdown renderer dependency in v1. |
| A11 | Fonts gallery untouched. Adding an artist = a hand-written JSON file in a PR; gallery-ingest and add-items.mjs unchanged. |
| A12 | Links are BASE_URL-aware: the site is served under /galleries/ on GitHub Pages. Every href in this plan is written relative to import.meta.env.BASE_URL. |
| A13 | Detail view: under the chips, one `Name →` link per artist of the photo that has a visible page, in the order of the tag. Not shown for the artist of the current artist page. |
| A14 | Filter bar: `About <name> →` link after the clear button, shown only when the filtered artist has a visible page and is not the current artist page. |
| A15 | Artist page: no "This wall over time" section. On a one-artist page it would either show other artists' photos or a timeline with gaps. |
| A16 | Back link `← Street art`: href to the street art gallery; on click, if document.referrer is the street art gallery of this site, history.back() instead, so the browser can restore the gallery state. |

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
- getArtistLinksByTag(entries): for every distinct single tag value in the entries, the visible artist it matches, as { tag -> { slug, name } }. Used by the detail view and the filter bar.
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
1. Gallery.astro: add the optional props showWalls (default true) and currentArtist (default undefined). With showWalls false, Gallery does not compute or pass wall data, so Detail renders no wall section.
2. src/pages/artists/[slug].astro: getStaticPaths() over visible artists (params: { slug: artist.id }); call checkArtists there so a bad artist file fails the build.
3. The page uses the Page layout. Contents, top to bottom: `← Street art` back link (A16), h1 name, avatar if set, basedIn, bio, link pills, then <Gallery collection={works} compare={pubDateDesc} showWalls={false} currentArtist={slug} />; empty state "No works published yet." when works is empty.
4. Invisible artists are not in getStaticPaths, so their URL 404s.

Done when (Playwright on dist): /galleries/artists/ador/ returns 200, shows the name and exactly the thumbnails of the entries tagged Ador; no detail view on the page contains a wall section, including for a photo whose wall has ≥ 2 photos in the main gallery; the invisible artist's URL returns 404; the empty state renders for a visible artist with no works; the back link's href is /galleries/streetart/. The script also records, without failing, whether going back from the artist page to the gallery restores the scroll position and the open detail view; the result goes in the PR description.

### PR 3 — Links to artist pages (detail view + filter bar)
Chips are not touched: Tag.astro and the detail view's `<button class="tag artist">` keep their markup, class and data-tag, and keep filtering.
1. Gallery.astro: build the map with getArtistLinksByTag(sorted), drop the entry of currentArtist, pass it to Item -> Detail, and render it as <script type="application/json" id="artist-links"> for the client script.
2. Detail.astro: after the Artist `<dd class="artists">`, add `<dd class="artist-pages">` holding one `<a href="<base>artists/<slug>/">Name →</a>` per artist of the photo found in the map, in tag order. Not rendered when none matches. The links have no .tag class and no data-tag, so the gallery's filter handler ignores them.
3. Gallery.astro filter bar: add `<a id="filter-artist-link" hidden>` after #filter-clear. filterByTag() looks the tag up in #artist-links: if found, set href and text `About <name> →` and show it; otherwise hide it. clearFilter() hides it.
4. Style: text link in --main-color, 0.85rem, arrow included in the text, underline on hover and focus-visible; a 44 px minimum tap height on phone. It must not look like a chip (no background, no border, no radius).

Done when (Playwright):
- In the detail view of an Ador photo, the `Ador →` link exists and points to /galleries/artists/ador/; tapping it opens that page.
- In the detail view of an unknown photo, and of a photo by the invisible artist, there is no artist link.
- On a photo by two artists, only the artists with a visible page get a link, in tag order.
- Tapping a chip on a thumbnail and in the detail view still filters the gallery exactly as before (no navigation).
- With the Ador filter on, the filter bar shows `About Ador →` pointing to the page; with a filter on an artist without a page, no link; after clearing, no link.
- On /galleries/artists/ador/, no `Ador →` link and no `About Ador →` link appear; a collaborator with a visible page gets its link.

## 5. Phase 2 (later, not in these PRs)

/artists index page (one page over getVisibleArtists(), alphabetical with featured first), a menu entry, per-artist RSS, a map of the artist's works (parse geo or join through wall lat/lon — no new data needed), build-time stats on the artist page if ever wanted, a ?artist=<slug> query param on the street art gallery if links from outside the site ever need a pre-filtered gallery.
