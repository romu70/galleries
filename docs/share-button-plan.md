# Implementation plan — Share button

Status: done (PR #153)

Revision 4 (2026-12-17): PR 2 implemented. Romu confirmed decisions 12 and 13 (chat, 2026-12-17). Six Evidence log inventories also skip `Heading.astro`, which PR 2 rewrites: at the baseline it held 1 of the 2 `navigator.clipboard` lines, 1 of the 2 `alert(` lines, 2 of the 3 `rss-button` lines and 2 of the 5 `i18n-strings` lines (the rest are in `Menu.astro` comments and `Gallery.astro` / `Page.astro`).
Revision 3 (2026-12-16): PR 1 implemented. Four Evidence log inventories skip the files PR 1 adds or changes (`share-client.ts`, `Detail.astro`, `Page.astro`), so they still describe what existed before it: at the baseline the `share` search counted 11 lines, 2 of them in `Detail.astro` and `Page.astro` comments, and the live-region search 2, one in `Detail.astro`.
Revision 2 (2026-12-16): Romu answered O1 (decision 7: system share menu first, copy as fallback, on every device) and O2 (decisions 8, 9, 14: wording as proposed).
Revision 1 (2026-12-16): initial plan, from the chat with Romu on 2026-12-16 (phase 2 of `docs/photo-pages-plan.md`, decision 10).

## 1. Goal

Let a visitor share one photo from where they see it. A "Share" button sits next to "See on the map" in the detail view, so it appears both in the gallery's panel and on the photo's own page. It shares the link to the photo's page, in the language of the page the visitor is on. Where the browser offers a share menu, the button opens it; elsewhere it copies the link and a small tooltip says so. The RSS button stops using a browser `alert()` and gives the same tooltip.

Acceptance criteria (checked on `dist/` in Chromium, both locales; the PR that makes each one testable is in brackets):

- [PR 1] Each gallery panel (`/streetart/`, `/fonts/` and their `/fr/` copies) and each photo page has one Share button, right after "See on the map", with the same look (decision 5).
- [PR 1] The button's link is the absolute URL of the photo's page in the page's locale (`https://streetgalleries.art/fr/streetart/2023-01-12-01/` from `/fr/streetart/`), and that page exists in `dist/` (decisions 3, 12).
- [PR 1] When `navigator.share` exists, a click calls it with `{ url }` and nothing else (decision 4). When it does not, a click writes the URL to the clipboard and shows the tooltip next to the button, also announced to screen readers; the tooltip goes away after 2 seconds (decision 8).
- [PR 1] The button works with the keyboard (Enter, Space) and shows the focus ring of "See on the map". In the gallery panel, using it does not close the panel or switch photos.
- [PR 1] Nothing scrolls horizontally at 390, 768, 1200 and 1440 px, on a gallery panel and on a photo page.
- [PR 2] The RSS button no longer calls `alert()`: it copies the feed URL and shows the same tooltip (decision 6).

## 2. Baseline

Verified against main @ 6eea11737de35a9a4528496854e612fd3ed6622d on 2026-12-16.

## 3. Current state

- **One detail view per photo, two places.** The gallery renders one `Detail` per entry (`src/components/Item.astro:17`); the photo page renders the same component with `variant="page"` (`src/components/PhotoPage.astro:31`). The Evidence log counts the two `<Detail` call sites. On `dist/` of the baseline build, `class="map-link"` occurs 431 times in `dist/streetart/index.html` and 118 times in `dist/fonts/index.html` (`rg -o --count-matches`), one per entry (Evidence log: 431 and 118 entries).
- **"See on the map".** A link styled as a filled pill with an icon (`src/components/Detail.astro:174`, CSS from `src/components/Detail.astro:367`, focus ring at `src/components/Detail.astro:387`). It is the last element of the metadata column, rendered in both variants, with an inline SVG icon of about 600 bytes of markup per panel (measured on the baseline build).
- **The photo's URL.** Built from the entry id with `getRelativeLocaleUrl` for wall links (`src/components/Detail.astro:51`); the absolute form is the page's canonical URL (`src/layouts/Page.astro:14`).
- **No share code.** `navigator.share` appears nowhere; `navigator.clipboard` appears in the RSS button (`src/components/Heading.astro:64`) and in commented-out code (`src/components/Menu.astro:29`). The `share` word search (Evidence log) only finds comments ("shared by", "a shared link").
- **The RSS button.** A link with `href="#"` (`src/components/Heading.astro:12`); its script copies the URL, then calls `alert()` with "RSS link copied!" and the URL (`src/components/Heading.astro:65`, strings at `src/i18n/ui.ts:47` and `src/i18n/ui.ts:145`). It does not wait for the clipboard promise.
- **Strings for scripts.** Browser scripts read their strings from the `#i18n-strings` JSON block of `Page.astro` (`src/layouts/Page.astro:66`, list at `src/layouts/Page.astro:30`).
- **Live regions.** Two exist: the wall status in the panel (`src/components/Detail.astro:171`) and the search count (`src/components/SearchBar.astro:32`).
- **Gallery keys.** A document `keyup` listener switches photos on ← → and closes the panel on Escape (`src/components/Gallery.astro:400`, `src/components/Gallery.astro:421`). Enter and Space are not handled there.
- **Browser support** (source: `@mdn/browser-compat-data` 8.1.13, fetched from npm on 2026-12-16, `api.Navigator.share` and `api.Clipboard.writeText`): `navigator.share` exists in Chrome 128+ and Edge 93+ on desktop, Safari 12.1+, Safari iOS 12.2+, Chrome Android 61+, Firefox Android 79+, Samsung Internet 8+; Firefox desktop only behind a preference; Android WebView not at all. `clipboard.writeText` exists in each of these browsers, called from a user gesture.

## 4. Open questions

None.

Answered on 2026-12-16, now in Decisions: O1 (7), O2 (8, 9, 14).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | The Share button is in both places: the gallery panel and the photo page | Romu — chat Claude 2026-12-16 | 2026-12-16 | One place only: "it's kind of a sharing button, sounds obvious" |
| 2 | On click: the browser's share menu where it has one; otherwise copy the link and show a tooltip that says so | Romu — chat Claude 2026-12-16 | 2026-12-16 | `alert()` as the RSS button does: blocks the page |
| 3 | The shared link is the photo's page in the locale of the page the visitor is on | Romu — chat Claude 2026-12-16 | 2026-12-16 | Always the English page |
| 4 | Only the link is shared (`navigator.share({ url })`): the link preview shows the rest | Romu — chat Claude 2026-12-16 | 2026-12-16 | Link plus the alt text |
| 5 | The button looks like "See on the map" (same pill, icon and text) and sits right after it; its label is decision 14 | Romu — chat Claude 2026-12-16 | 2026-12-16 | Icon only; a button among the panel's arrows |
| 6 | The RSS button gets the same tooltip instead of `alert()`, in its own PR | Romu — chat Claude 2026-12-16 | 2026-12-16 | Leaving two behaviours for "copy a link" |
| 7 | One rule on every device: share menu if `navigator.share` exists, else copy | Romu — chat Claude 2026-12-16 | 2026-12-16 | Copy on desktop by pointer detection: a guess about the device, and a second code path to test |
| 8 | Tooltip: "Link copied" / "Lien copié", next to the button, in a `role="status"` element, gone after 2 s; no animation | Romu — chat Claude 2026-12-16 | 2026-12-16 | A toast at the bottom of the screen: far from the button, and in the panel on phones it covers the photo |
| 9 | If copying fails (permission refused, no clipboard), the tooltip says "Couldn't copy the link" / "Impossible de copier le lien" | Romu — chat Claude 2026-12-16 | 2026-12-16 | Failing silently |
| 10 | The URL is absolute and built at build time from `site` (`https://streetgalleries.art/...`), as the canonical URL, and stored on the button (`data-share-url`) | Repo convention — `src/layouts/Page.astro:14` (canonical URL from `site`) | 2026-12-16 | `location.origin` at click time: a link shared from a preview build or localhost would point there |
| 11 | One browser helper, `src/lib/share-client.ts`, does share-or-copy and the tooltip for both the Share button and the RSS button; one delegated `click` listener on the document, so 549 buttons per gallery page need no listener each | Romu — chat Claude 2026-12-15 ("DRY is the king principle", photo pages plan decision 3) | 2026-12-16 | Code in `Detail.astro` and `Heading.astro`: two copies |
| 12 | The button is rendered with `hidden`; the helper removes it on load, so a visitor without JavaScript sees no button that does nothing | Romu — chat Claude 2026-12-17 | 2026-12-16 | Always visible: a dead button without JavaScript |
| 13 | A user cancelling the share menu (`AbortError`) shows nothing; any other error from `navigator.share` falls back to copy | Romu — chat Claude 2026-12-17 | 2026-12-16 | Showing an error on cancel |
| 14 | Button label: "Share" / "Partager" | Romu — chat Claude 2026-12-16 | 2026-12-16 | "Share this photo": longer than the map button's label, wraps sooner on phones |

## 6. Out of scope

- Sharing anything else than a photo (an artist page, a filtered gallery).
- Buttons for given apps (WhatsApp, X, …): the system share menu lists them.
- Writing the photo id to the gallery URL when a panel opens (photo pages plan, decision 7).
- The commented-out RSS code in `src/components/Menu.astro:23`.
- Any change to the link preview (photo pages plan, decision 14).

## 7. PR breakdown

Every PR can start once this plan is reviewed; PR 2 needs the helper of PR 1.

### PR 1 — Share button (decisions 1–5, 7–14)

- Files: `src/lib/share-client.ts` (new: delegated listener, share-or-copy, tooltip), `src/components/Detail.astro` (button after the map link in a wrapping row, `data-share-url`, `hidden`, the script import), `src/i18n/ui.ts` (button label, tooltip, failure), `src/layouts/Page.astro` (the two script strings in `#i18n-strings`), `scripts/check-photo-pages.mjs`.
- Check (`check-photo-pages.mjs`): static, on the four gallery pages and every photo page: one `.share-button` per `.map-link`, placed right after it, with a `data-share-url` equal to `https://streetgalleries.art` + the photo page path of the same locale, which exists in `dist/`. Browser (Chromium, both locales, one street-art panel, one fonts photo page): the button is visible once the script ran; with `navigator.share` stubbed by `addInitScript`, a click passes exactly `{ url }`; with it deleted and clipboard permissions granted, a click puts the URL in the clipboard and shows the tooltip text in a `role="status"` element, gone after 2 s; Enter on the focused button does the same and the panel stays open on the same photo; no horizontal scroll at 390, 768, 1200, 1440 px. The size increase of `dist/streetart/index.html` (raw and gzip) is reported in the PR.
- Must not break: the gallery panel (keys, walls, close), the photo pages checks, `smoke-i18n.mjs`, `check-search.mjs`.

### PR 2 — RSS button uses the same tooltip (decision 6)

- Files: `src/components/Heading.astro` (button with `data-share-url`-like attribute handled by the helper, copy only, no `alert()`), `src/i18n/ui.ts` (`heading.rss.copied` without the URL and line breaks), `scripts/smoke-i18n.mjs` or `scripts/check-photo-pages.mjs` (browser check on `/streetart/` and `/fr/streetart/`).
- Check: `rg -n 'alert\(' src --glob '!Menu.astro'` → 0; in Chromium, a click on the RSS button puts `https://streetgalleries.art/streetart/rss.xml` in the clipboard and shows the tooltip; no dialog event fires (`page.on("dialog")`).
- Must not break: the RSS URL copied (same as today), the heading layout.

## 8. Verification

Run locally before each PR, and in CI (`.github/workflows/pr-checks.yml`):

- `npm run build` → exit 0. CI: `build` job.
- `npm run test:scripts` → all tests pass. CI: `plans` job.
- `npm run check-plans -- docs/share-button-plan.md` → no error. CI: `plans` job, on changed plans.
- `node scripts/check-photo-ids.mjs --base origin/main` → exit 0. CI: `plans` job.
- `node scripts/smoke-i18n.mjs`, `node scripts/check-artist-pages.mjs`, `node scripts/check-artist-map.mjs`, `node scripts/check-search.mjs`, `node scripts/check-photo-pages.mjs` → exit 0. CI: `smoke` job.
- Not enforced by CI: the real share menu on a phone and on a desktop browser (a headless browser has no system share menu; the checks stub it). Checked by hand after deploy: one phone, one desktop browser, one Firefox desktop (copy path).

## 9. Risks

- **Escape closes the panel while the share menu is open.** The gallery's `keyup` listener closes the panel on Escape (`src/components/Gallery.astro:421`). UNVERIFIED: whether the key that dismisses a desktop share menu reaches the page. Shows by hand on desktop Chrome (section 8). If it does, the helper marks the time the menu was open and the gallery ignores that Escape; fix in PR 1 before merge.
- **Heavier gallery pages.** About 549 more buttons per locale with an inline icon; the street-art gallery is 2,033,832 bytes raw and 96,605 bytes gzip on the baseline build. PR 1 reports the increase; if it is large, the icon moves to the `Symbols.astro` sprite used by the panel's arrows (`src/components/Symbols.astro:6`), which the photo page would then also render.
- **Clipboard refused** (permission, in-app browsers). Shows as the failure tooltip (decision 9), from PR 1.
- **Desktop users expected a copy** (decision 7). Shows in Romu's own use after deploy; switching to decision 7's alternative touches only `share-client.ts`.
- Rollback: revert the PR; no content or URL changes.

## 10. Evidence log

Excerpts: the `share` word search hits comments only (`src/layouts/Page.astro:14`, `src/components/Gallery.astro:168`, `src/lib/photos.ts:23` and the like); 0 real hits. `navigator.(share|clipboard)`: 1 real hit (`src/components/Heading.astro:64`), 1 commented-out (`src/components/Menu.astro:29`). `alert\(`: 1 real (`src/components/Heading.astro:65`), 1 commented-out (`src/components/Menu.astro:30`). `rss-button`: 2 real in `Heading.astro`, 1 commented-out in `Menu.astro`.

```evidence
rg -n 'class="map-link"' src/components → 1
rg -n '<Detail ' src → 2
rg -n 'navigator\.(share|clipboard)' src --glob '!share-client.ts' --glob '!Heading.astro' → 1
rg -n -i 'share' src/components src/layouts src/lib --glob '!share-client.ts' --glob '!Detail.astro' --glob '!Page.astro' --glob '!Heading.astro' → 9
rg -n 'alert\(' src --glob '!Heading.astro' → 1
rg -n 'rss-button' src --glob '!Heading.astro' → 1
rg -n 'heading.rss.copied' src → 4
rg -n '"detail.map"' src/i18n/ui.ts → 2
rg -n 'role="status"|aria-live' src --glob '!Detail.astro' --glob '!share-client.ts' --glob '!Heading.astro' → 1
rg -n 'i18n-strings' src --glob '!share-client.ts' --glob '!Heading.astro' → 3
git ls-files 'src/content/streetarts/*.json' → 431
git ls-files 'src/content/fonts/*.md' → 118
```
