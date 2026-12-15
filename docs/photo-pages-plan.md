# Implementation plan — One page per photo

Revision 1 (2026-12-15): initial plan, from the chat with Romu on 2026-12-15.

## 1. Goal

Give every photo, street art and fonts, its own permanent page, so that Romu can send a link to one photo and the recipient sees that photo, in the link preview and on the page. The page reuses the gallery's detail view. A photo that is later removed keeps a page that says so.

Acceptance criteria (checked on `dist/` in Chromium, both locales; the PR that makes each one testable is in brackets):

- [PR 3] Every street-art entry has a page at `/streetart/<id>/` and `/fr/streetart/<id>/`, every fonts entry at `/fonts/<id>/` and `/fr/fonts/<id>/`, where `<id>` is the entry's file name without extension (`src/content/streetarts/2023-01-12-01.json` → `/streetart/2023-01-12-01/`).
- [PR 3] The page shows the detail view's content: the photo (a link to the full-size file), the place as the page's only `h1`, the artist(s) or the font category, the date, "See on the map", and, for a street-art photo on a wall of 2 or more photos, "This wall over time". It shows no previous, next or close button, and is not a dialog.
- [PR 3] On the page, the wall timeline's dots and its Earlier / Later buttons are links to the other photos' pages, in the same locale.
- [PR 3] On the page, an artist with a visible page is a link to it, as in the gallery; an artist without a page is plain text (decision 12, PROPOSED).
- [PR 3] Nothing scrolls horizontally at 390, 768, 1200 and 1440 px.
- [PR 1] The gallery is unchanged: `dist/streetart/index.html`, `dist/fonts/index.html` and their `/fr/` copies are byte-identical before and after PR 1, and the existing smoke checks pass.
- [PR 4] Each photo page's `<head>` carries `og:title`, `og:description`, `og:url`, `og:type`, an absolute `og:image` URL whose file exists in `dist/`, `twitter:card`, and a `<link rel="canonical">`.
- [PR 2, PR 3] A removed photo's URL, in both locales, shows a page that says the photo was removed, with `<meta name="robots" content="noindex">`. A pull request that deletes or renames a photo entry without listing it as removed fails CI.

## 2. Baseline

Verified against main @ 1702911baaf887c50b82510246993d0d5dcfb1ef on 2026-12-15.

## 3. Current state

- **No URL per photo.** The routes are `git ls-files src/pages` (Evidence log): two gallery pages per locale, about, home, RSS feeds, and `artists/[slug].astro`, the only dynamic route besides its `/fr/` copy (`src/pages/artists/[slug].astro:5`). The detail view is a panel inside the gallery page: `role="dialog"` (`src/components/Detail.astro:51`), fixed over the page on phones (`src/components/Detail.astro:176`), sized by `--detail-pane-height` on desktop (`src/components/Detail.astro:594`, `src/styles/gallery.css:14`). The gallery writes only `?q=` and `?artist=` to the URL (`src/components/Gallery.astro:171`).
- **Entries.** 431 street-art JSON files and 118 fonts Markdown files (Evidence log). File names are dates with a counter (`2023-01-12-01`, `2020-03-28-1`). UNVERIFIED: that the Astro glob loader's `entry.id` equals the file name for each of them; PR 3's check asserts one page per file, which verifies it.
- **Detail view, parts that depend on the gallery.**
  - Artist without a visible page: a filter button `class="tag artist" data-tag` (`src/components/Detail.astro:96`), handled by the gallery script (`src/components/Gallery.astro:145`).
  - Wall timeline: dots and Earlier / Later buttons carry `data-wall-target={index}`, the gallery position (`src/components/Detail.astro:117`, `src/components/Detail.astro:131`, `src/components/Detail.astro:142`), handled at `src/components/Gallery.astro:360`. `WallMember` also carries the entry `id` (`src/lib/walls.ts:16`).
  - Title is an `h2` (`src/components/Detail.astro:79`); the full-size link uses `getImage` (`src/components/Detail.astro:18`).
- **Head.** `Page.astro` takes `title`, `rss`, `heading` only (`src/layouts/Page.astro:9`) and already writes hreflang alternates for the current path in every locale (`src/layouts/Page.astro:16`, `src/layouts/Page.astro:33`). No `og:` or `property=` tag in `src` (Evidence log: 0 and 0). `site` is `https://streetgalleries.art` (`astro.config.mjs:4`).
- **Removing photos.** No skill or script deletes a photo entry. The deletions found are: the inbox repo reset in `gallery-ingest` (`.claude/skills/gallery-ingest/SKILL.md:204`), temporary files in `scripts/add-items.mjs:193`, wall files in `scripts/walls.mjs:394` (Evidence log, two patterns; the 11 `delete|remove` hits in skills are about the inbox, walls and bio cleanup). Removing a photo is a manual change today.
- **CI.** `.github/workflows/pr-checks.yml` runs `npm run build`, `npm run test:scripts`, `check-plan.mjs --changed` (with `fetch-depth: 0`), and in the `smoke` job `smoke-i18n.mjs`, `check-artist-pages.mjs`, `check-artist-map.mjs`, `check-search.mjs` on the built site.
- **Build.** `npx astro build` on the baseline: 52 pages in 51.8 s in this session's container.

### Existing bugs found while inventorying (not caused by this plan)

- **Fonts labelled as artists.** The detail view labels the tag "Artist" whatever the collection (`src/components/Detail.astro:81`, strings `src/i18n/ui.ts:52`, `src/i18n/ui.ts:148`). On `dist/fonts/index.html` the panel reads `Artist` / `Sans-Serif`, and the alt text reads `Work by Sans-Serif, Nantes, France`. A photo page would copy both. See question O3.
- **RSS items.** Each item's title is `data.image.alt + ", " + place` (`src/pages/streetart/rss.xml.js:12`, `src/pages/fonts/rss.xml.js:12`), a field the schema does not have: `dist/streetart/rss.xml` shows `<title>undefined, Nantes, France</title>`. Every item links to the home page (`src/pages/streetart/rss.xml.js:14`, `src/pages/fonts/rss.xml.js:14`). See question O5.

### Information architecture (Romu asked for it on 2026-12-15)

| Level | Today | Added by this plan |
|---|---|---|
| Menu | Home · Street art · Fonts · About | unchanged |
| Collections | `/streetart/`, `/fonts/` (filters `?q=`, `?artist=` on street art) | unchanged |
| Entities | `/artists/<slug>/` (no index page) | `/streetart/<id>/`, `/fonts/<id>/` |
| Not addressable | photos, walls, places | walls, places |

The new routes sit next to `streetart/rss.xml.js` and `fonts/rss.xml.js`; ids are dates, so no id equals `rss.xml`. Inconsistencies noted, not addressed here: an artist is either an entity with a page or a name that filters; walls and places have no URL; no artist index.

## 4. Open questions

- **O1 — Artist without a page, on the photo page.** There is no gallery to filter. PROPOSED (needs Romu): plain text. Alternative: a link to `/streetart/?artist=<name>`.
- **O2 — Who maintains the removed list.** Romu chose "the skills" (decision 9), but no skill removes photos today (section 3). PROPOSED (needs Romu): (a) the CI check of PR 2, which fails a PR that deletes or renames an entry without listing it, whoever made the change; plus (b) a new skill, `gallery-remove`, that deletes the entry and its image, appends to the list and opens the PR. (a) alone is enough to keep links from breaking silently; (b) makes the removal itself a one-liner.
- **O3 — Fonts category label.** Fix "Artist" / "Work by" for fonts before the photo pages copy it (AGENTS.md rule 8: a known bug is fixed in its own PR). PROPOSED (needs Romu): label `Style` (en) / `Style` (fr); alt text `{style} lettering, {place}` / `Lettrage {style}, {place}`. Wording is Romu's.
- **O4 — Page title and description.** PROPOSED (needs Romu): `<title>` and `og:title` = the photo's alt text followed by ` · Galleries` (` · Galeries` in French), e.g. `Work by Ador, Nantes, France · Galleries`; `og:description` = place and long date, e.g. `Nantes, France · 7 September 2025`.
- **O5 — RSS.** Once photos have pages, each RSS item can link to its photo page and use the alt text as title. PROPOSED (needs Romu): yes, as PR 5 of this plan.
- **O6 — Preview image.** PROPOSED (needs Romu): `og:image` is a JPEG, 1200 px wide, generated at build time with `getImage`. UNVERIFIED: which messaging apps accept WebP previews; JPEG avoids the question. Cost: 549 more images per build.
- **O7 — Removed page wording.** PROPOSED (needs Romu): heading `This photo has been removed.` / `Cette photo a été retirée.`, then a link to the gallery it belonged to.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | One static page per photo, street art and fonts, in both locales | Romu — chat Claude 2026-12-15 | 2026-12-15 | Deep link only (`/streetart/?photo=<id>`): link previews read the HTML without running scripts, so the recipient would see the generic site card; kept as a possible later addition |
| 2 | URL = file id only: `/streetart/<id>/`, `/fonts/<id>/`, `/fr/…` | Romu — chat Claude 2026-12-15 | 2026-12-15 | `/streetart/<artist>/<id>/`: 197 entries are `unknown` and 40 have several artists (Evidence log), and a re-attribution changes the URL and breaks sent links. `/fonts/<category>/<id>/`: one rule for both collections; a category can be reclassified. A readable segment can be added later with redirects; removing one cannot |
| 3 | The page is built from the detail view, with one shared component (`Detail.astro` gets a `variant`) | Romu — chat Claude 2026-12-15 | 2026-12-15 | A copy of the detail view: two components to keep in step ("DRY is the king principle") |
| 4 | v1 has no share button, no "see in gallery" link, no previous / next | Romu — chat Claude 2026-12-15 | 2026-12-15 | Shipping them now: v1 kept basic |
| 5 | Open Graph tags so a sent link shows the photo | Romu — chat Claude 2026-12-15 | 2026-12-15 | None |
| 6 | A removed photo keeps a page that says so | Romu — chat Claude 2026-12-15 | 2026-12-15 | Generic 404: GitHub Pages cannot tell a removed photo from a URL that never existed |
| 7 | The gallery's URL and Back behaviour are unchanged: opening a panel does not change the URL | Romu — chat Claude 2026-12-15 (listed in the decision summary, not contested) | 2026-12-15 | Writing the photo id to the URL when a panel opens: a later iteration |
| 8 | Wall timeline on the page: dots and Earlier / Later are links to the other photos' pages | Romu — chat Claude 2026-12-15 | 2026-12-15 | Hiding the block in v1 |
| 9 | The removed list is maintained by the skills | Romu — chat Claude 2026-12-15 | 2026-12-15 | By hand only. See O2: no skill removes photos today |
| 10 | Share button: phase 2 | Romu — chat Claude 2026-12-15 | 2026-12-15 | In v1 (decision 4) |
| 11 | No site-wide information architecture overhaul before this plan; an inventory only (section 3) | Romu — chat Claude 2026-12-15 | 2026-12-15 | Overhaul first: mixes URL changes with the introduction of permanent URLs |
| 12 | Artist without a page: plain text on the photo page | PROPOSED (needs Romu) | 2026-12-15 | See O1 |
| 13 | CI check on removed entries, plus a `gallery-remove` skill | PROPOSED (needs Romu) | 2026-12-15 | See O2 |
| 14 | `og:image` JPEG 1200 px wide | PROPOSED (needs Romu) | 2026-12-15 | See O6 |

## 6. Out of scope

- Share button (phase 2, decision 10), "see in gallery", previous / next on the page (decision 4).
- Writing the photo id to the gallery URL when a panel opens (decision 7).
- URLs for walls and places, an artist index, any menu change (decision 11).
- A sitemap.
- Redirects for readable URLs (decision 2).

## 7. PR breakdown

PRs 2 to 5 wait for the open questions they name. PR 0 and PR 1 can start once O3 is answered and this plan is reviewed.

### PR 0 — Fonts label and alt text (O3)

- Files: `src/components/Detail.astro`, `src/i18n/ui.ts`, and the gallery's collection passed down through `src/components/Item.astro` so the detail view knows it shows fonts.
- Check: on `dist/fonts/index.html` and `dist/fr/fonts/index.html` no `Artist` / `Artiste` label and no `Work by` / `Œuvre de` alt text; street-art pages unchanged; `check-artist-pages.mjs` and `check-search.mjs` pass.
- Must not break: street-art labels, alt texts and filters.

### PR 1 — `Detail.astro` variant, no visible change

- Files: `src/components/Detail.astro` only. A `variant: "pane" | "page"` prop, default `"pane"`. In `"page"`: no `role="dialog"`, no controls or divider, `h1` title, static layout (no fixed position, no `--detail-pane-height`), photo loaded eagerly, artist without page as decided in O1, wall links built from `WallMember.id` with `getRelativeLocaleUrl`. No route uses `"page"` yet.
- Check: build `main` and the branch; the four gallery HTML files are byte-identical (`cmp`); the four smoke scripts pass.
- Must not break: the gallery panel, its keyboard handling and wall navigation.

### PR 2 — Removed list and CI check (O2, O7)

Lands before any photo URL exists, so that no URL published by PR 3 can disappear unnoticed.

- Files: `src/data/removed-photos.json` (`[{ "collection": "streetarts" | "fonts", "id": "...", "removed": "YYYY-MM-DD" }]`, empty), `scripts/check-removed-photos.mjs` and its unit test (added to `test:scripts` in `package.json`), a step in the `plans` job of `.github/workflows/pr-checks.yml`. The script compares `git ls-files` of the two content folders between the PR base and HEAD and fails when an id disappears without an entry in the list, or when a listed id still exists. If O2(b): `.claude/skills/gallery-remove/SKILL.md`.
- Check: unit test with fixtures (deleted and listed → pass; deleted and not listed → fail; renamed and not listed → fail; listed and still present → fail); the CI step runs green on this PR.
- Must not break: the other `plans` job steps.

### PR 3 — Photo pages and removed pages

- Files: `src/lib/photos.ts` (`getPhotoStaticPaths(collection)`: one path per entry, plus one per removed id of that collection), `src/components/PhotoPage.astro`, `src/pages/streetart/[id].astro`, `src/pages/fonts/[id].astro`, `src/pages/fr/streetart/[id].astro`, `src/pages/fr/fonts/[id].astro`, `src/layouts/Page.astro` (a `noindex` prop), `scripts/check-photo-pages.mjs`, a step in the `smoke` job. The build fails when an id is both live and listed as removed.
- Check (`check-photo-pages.mjs`): one page per content file in both locales (count from `git ls-files`); each has one `h1`, no `role="dialog"`, no `.controls`; every wall link resolves to a file in `dist/`; the hreflang alternates point to the same photo in the other locale; a removed id from a fixture build has its page with `noindex`; no horizontal scroll at 390, 768, 1200, 1440 px on one street-art page with a wall and one fonts page; the gallery panel still has `role="dialog"`. Build time reported in the PR.
- Must not break: the gallery pages, the RSS routes in the same folders, `smoke-i18n.mjs` (internal links stay in their locale).

### PR 4 — Open Graph and canonical (O4, O6)

- Files: `src/layouts/Page.astro` (props `description`, `image`, `canonical`), `src/components/PhotoPage.astro`, `src/i18n/ui.ts` if O4 adds strings, `scripts/check-photo-pages.mjs`.
- Check: the tags of section 1 on every photo page; `og:image` starts with `https://streetgalleries.art/` and its path exists in `dist/`. Manual: after deploy, paste one link in two messaging apps and attach the screenshots to the PR (not automatable).
- Must not break: the head of the other pages (hreflang, title).

### PR 5 — RSS items (O5)

- Files: `src/pages/streetart/rss.xml.js`, `src/pages/fonts/rss.xml.js`.
- Check: no `undefined` in `dist/streetart/rss.xml` and `dist/fonts/rss.xml`; each `<link>` is a photo page that exists in `dist/`.
- Must not break: feed validity (one `<item>` per entry, as today).

## 8. Verification

Run locally before each PR, and in CI (`.github/workflows/pr-checks.yml`):

- `npm run build` → exit 0. CI: `build` job.
- `npm run test:scripts` → all tests pass; from PR 2 it includes the removed-photos test. CI: `plans` job.
- `npm run check-plans -- docs/photo-pages-plan.md` → no error. CI: `plans` job, on changed plans.
- `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/check-artist-map.mjs`, `node scripts/check-search.mjs` → exit 0. CI: `smoke` job.
- From PR 2: `node scripts/check-removed-photos.mjs --base origin/main` → exit 0. CI: added to the `plans` job by PR 2.
- From PR 3: `node scripts/check-photo-pages.mjs` → exit 0. CI: added to the `smoke` job by PR 3.
- PR 1 only: build the baseline and the branch into two folders, then `cmp` the four gallery HTML files → no output. Not in CI: run by hand, result pasted in the PR.
- Not enforced by CI: the link preview in messaging apps (PR 4), checked by hand after deploy.

## 9. Risks

- **The refactor changes the gallery panel.** Shows as a diff in the gallery HTML or a failing smoke check. Mechanism: the byte comparison of PR 1, and the `role="dialog"` assertion in `check-photo-pages.mjs` from PR 3. Rollback: revert the PR.
- **A photo URL breaks after being shared** (entry deleted or renamed). Mechanism: the CI check, active from PR 2, merged before PR 3 publishes any photo URL.
- **Build time.** 1098 photo pages (549 entries × 2 locales) on top of 52 pages, and 549 preview images from PR 4. Shows in the build time reported in PRs 3 and 4 and in the CI job durations. Rollback: revert; or generate the preview image once per photo, shared by both locales.
- **Previews do not show the photo in some app.** Shows only by hand (PR 4 manual check). The page itself still works. Fix in a follow-up PR (size, format).
- **Duplicate content between locales.** Mechanism: hreflang alternates, already written by `Page.astro` for every path, and the canonical tag from PR 4.

## 10. Evidence log

Excerpts: `rg -n 'data-wall-target' src/components` → Detail lines 117, 131, 142 and Gallery line 360. `rg -n 'git rm|unlink|rmSync' .claude/skills scripts` → `.claude/skills/gallery-ingest/SKILL.md:204` (inbox repo reset), `scripts/add-items.mjs:193` (temp dir), `scripts/walls.mjs:394` (wall files); none removes a photo entry. `rg -n 'image\.alt' src` → the two RSS routes, plus `src/lib/artist-map-client.ts:175`, a DOM property, excluded. The two `rg -l` lines on `"tag"` count files; each entry has one `tag` field.

```evidence
git ls-files src/pages → 12
rg -l getStaticPaths src/pages → 2
git ls-files 'src/content/streetarts/*.json' → 431
git ls-files 'src/content/fonts/*.md' → 118
rg -l '"tag": "unknown"' src/content/streetarts → 197
rg -l '"tag": ".*\+' src/content/streetarts → 40
rg -n 'og:' src → 0
rg -n 'property=' src → 0
rg -n 'role="dialog"' src/components → 1
rg -n 'data-wall-target' src/components → 4
rg -n 'wallTarget' src/components → 1
rg -n 'class="tag artist"' src/components → 1
rg -n 'detail.artists.one' src → 3
rg -n 'git rm|unlink|rmSync' .claude/skills scripts → 3
rg -n -i 'delete|remove' .claude/skills → 11
rg -n 'link: context.site.href' src/pages → 2
rg -n 'image\.alt' src → 3
rg -n 'detail-pane-height' src → 4
```
