# Implementation plan — French language (i18n)

## 1. Goal

Serve the site in French in addition to English, without breaking any existing URL or feature. English stays the default with its current unprefixed URLs; French is served under `/fr/`.

Acceptance criteria (observable, checkable by a reviewer):

- `npm run build` (`astro check && astro build`) passes locally and in CI on every implementation PR.
- Every pre-existing URL (`/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, both RSS feeds) returns the same content as before in English.
- The same pages exist under `/fr/` with French UI strings, `<html lang="fr">`, and hreflang alternates.
- No internal link rendered on a `/fr/` page points outside `/fr/`.
- An automated smoke test asserts all of the above; the site remains manually usable in both languages.

## 2. Baseline

Verified against `main @ d5ee2a30b892c94bfc41604ba5fb7951584e265b` on 2026-12-07 (PR #88, AGENTS.md, merged). This branch is based on `f66c9cd`; `git diff f66c9cd..origin/main --stat` shows only `AGENTS.md` added, so all `src/` evidence below still holds on current `main`. Per AGENTS.md rule 5, re-run the Evidence log commands before starting each PR and update this plan if counts differ.

## 3. Current state

Each line carries its evidence; commands and hit counts are in section 10.

- Astro 7 (`package.json`, astro `^7.4.14`), single language: `rg -n "i18n" astro.config.mjs` → 0 hits; `<html lang="en">` hardcoded at `src/layouts/Page.astro:11`.
- UI strings hardcoded in components/pages: 10 `aria-label` attributes in `src/components` (`rg -n "aria-label" src/components` → 10), menu labels at `src/components/Menu.astro:12-14`, detail-view labels in `src/components/Detail.astro`, page bodies in `src/pages/*.astro` (full inventory in section 10).
- Browser-side scripts set user-facing text: `rg -n "textContent = |alert\(" src/components` → `Gallery.astro:142,161,216,230`, `Heading.astro:57` (`Menu.astro:28` is commented out).
- Dates: `rg -n "toLocaleDateString|toISOString" src` → 4 hits: `src/lib/walls.ts:39,44` and `src/components/Detail.astro:20,21` hardcode `en-GB`/ISO; `src/components/Date.astro` renders ISO `YYYY-MM-DD`.
- Internal links built as `base + "…"` / `` `${base}/…` ``: `rg -n 'base \+ "|\$\{base\}/' src/pages src/components` → 12 hits in `Menu.astro`, `index.astro`, `Detail.astro`, `Heading.astro`, plus the `artist-links` JSON payload in `Gallery.astro`. None is locale-aware today.
- Content (`place`, `tag`, image `alt`, artist `bio`) is authored data in its original language — not translated (decision F5).
- No test suite: `rg -l "\.test\.|playwright"` (excluding node_modules) hits only `scripts/measure-load.mjs`, `scripts/check-artist-pages.mjs`, `package.json`. `playwright` is already a devDependency (`package.json:23`). UNVERIFIED: that those two scripts are the only consumers of playwright — verify with `rg -n "playwright" scripts src` before PR 4.
- CI: `.github/workflows/deploy.yml` triggers only on `push: main` (`deploy.yml:6`) and `workflow_dispatch` (`:9`) — `rg pull_request` → 0 hits. Nothing builds on PRs today; PR 0 below adds it.
- No sitemap integration: `rg -ln "sitemap" astro.config.mjs package.json` → 0 hits.
- Outdated test base path: `scripts/measure-load.mjs:19` and `scripts/check-artist-pages.mjs:21` still serve `dist/` under `BASE_PATH = "/galleries/"`; the site has been served from the root since PR #84. New tests must serve `dist/` at `/`.

## 4. Open questions

- **OQ1 — French wording of UI strings** (menu, buttons, aria-labels, about page). Visible on the site, so it belongs to Romu. PROPOSED (needs Romu): I draft the French strings in PR 2/3; Romu reviews the wording in the PR. Alternative: Romu writes them himself.
- **OQ2 — Localized RSS feeds**: F6 keeps them English in phase 1. PROPOSED (needs Romu): keep English-only feeds; revisit after phase 1.
- **OQ3 — `/fr/` routing mechanism** (F8): locale-segmented routes vs per-locale wrappers, decided during PR 1 implementation. Constraint F1 is fixed; the mechanism is not.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected |
|---|---|---|---|---|
| F1 | Astro built-in i18n, `defaultLocale: "en"`, `locales: ["en","fr"]`, `prefixDefaultLocale: false`: English URLs unchanged, French under `/fr/`. | Romu (PR #87 review) | 2026-12-07 | Prefixing English too (`/en/…`) — would break every existing link. Third-party i18n lib — unnecessary dependency. |
| F2 | Dictionaries in `src/i18n/ui.ts` (new file, added by PR 1 of this plan) with `useTranslations(locale)`; `fr` typed as `Record<keyof typeof en, string>` so a missing key fails `astro check`. | Romu (PR #87 review) | 2026-12-07 | Silent English fallback (Astro's default pattern) — hides missing translations. |
| F3 | `<html lang>` from current locale + hreflang alternates (`en`, `fr`, `x-default`) in `Page.astro`. ISO `YYYY-MM-DD` in `Date.astro` stays byte-identical in both languages (universal format). Long/short dates (`walls.ts:39,44`, `Detail.astro:21`) become locale-aware: `fr-FR` / `en-GB`. | Romu (explicit request) | 2026-12-07 | Localizing YYYY-MM-DD — rejected: universal, not language-dependent. |
| F4 | Every internal link locale-aware from PR 1 via a helper built on `getRelativeLocaleUrl` (12 link sites + `artist-links` payload, section 3). Links on `/fr/` must stay under `/fr/`. | Romu (PR #87 review) | 2026-12-07 | Switcher-only localization — leaves French readers bounced back to English. |
| F5 | Photo content (`place`, `tag`, `alt` values, artist `bio`) is data, never machine-translated. Exception: the `alt` *templates* in `Detail.astro` ("Photo taken in …", "Work by …") are UI and get translated; names inside stay as authored. | Romu (PR #87 review) | 2026-12-07 | Translating place names — they are proper nouns. |
| F6 | RSS feeds keep current English URLs/content in phase 1. | PROPOSED (needs Romu, OQ2) | 2026-12-07 | Localized feeds now — extra scope before the core works. |
| F7 | Browser-script strings (`Gallery.astro:161,216`, `Heading.astro:57`) receive text via a `<script type="application/json" id="i18n-strings">` block rendered by the layout (pattern of the existing `#artist-links` payload). | Romu (PR #87 review) | 2026-12-07 | data-* attributes per element — messier; server-side helper only — impossible, scripts can't call it. |
| F8 | Exact `/fr/` routing mechanism finalized in PR 1; constraint is F1 (default-locale URLs unchanged). | PROPOSED (needs Romu, OQ3) | 2026-12-07 | — |
| F9 | French pluralisation in `artists/[slug].astro` figures line: singular for 0 and 1 (`0 photo`, `1 photo`), plural otherwise. | Romu (PR #87 review) | 2026-12-07 | English plural rule — wrong in French for 0. |
| F10 | Language switcher (EN/FR) shipped only in the last PR, so `/fr/` never goes live half-English between merges. | Romu (PR #87 review) | 2026-12-07 | Shipping it in PR 1 — intermediate deploys would expose half-translated pages. |
| F11 | Small PRs, each independently built, tested in PR CI, and not breaking the site. | Repo convention | 2026-12-07 | One big PR — unreviewable, breaks the site on any mistake. |

## 6. Out of scope

- Translating photo content, place names, artist bios, image alt values.
- Localized RSS feeds (OQ2).
- Installing a sitemap integration (none exists today, section 3).
- A `/fr/` sitemap entry beyond what Astro generates natively.

## 7. PR breakdown

| PR | Files touched | Check that proves it works | Must not break |
|---|---|---|---|
| PR 0 — CI hardening | `.github/workflows/build-pr.yml` (new) | Green `pull_request` workflow run on the PR itself | Deploy on `main` unchanged |
| PR 1 — i18n foundation | `astro.config.mjs`, `src/i18n/ui.ts` (new), `src/lib/i18n.ts` (new helper), `src/layouts/Page.astro`, `src/components/Menu.astro`, `src/components/Heading.astro`, `src/components/Gallery.astro`, `src/components/Detail.astro`, `src/pages/index.astro`, `src/pages/artists/[slug].astro`, `/fr/` routes | `npm run build` green; smoke test: English pages byte-behavior identical, `/fr/` routes 200, links from `/fr/` stay under `/fr/` | All existing English URLs and content |
| PR 2 — page content | `src/pages/index.astro`, `src/pages/about.astro`, `src/pages/fonts.astro`, `src/pages/streetart.astro`, `src/components/Detail.astro` (alt templates) | `npm run build`; `/fr/` pages show French strings; OQ1 wording reviewed by Romu | English pages unchanged |
| PR 3 — detail, artists, dates, switcher | `src/components/Detail.astro`, `src/components/Gallery.astro`, `src/pages/artists/[slug].astro`, `src/lib/walls.ts`, `src/components/Menu.astro` (switcher) | `npm run build`; French detail/artist pages correct incl. F9 pluralisation; switcher links point at same page in other locale | `Date.astro` ISO dates untouched; filter/keyboard nav work in both locales |
| PR 4 — tests + docs | `scripts/smoke-i18n.mjs` (new, Playwright, serves `dist/` at `/`), `src/pages/about.astro` changelog, this plan | Smoke test green in PR CI; changelog entry visible on `/about` and `/fr/about` | Existing scripts untouched |

## 8. Verification

Exact commands and expected results; CI gates named explicitly (AGENTS.md rule 6).

1. `npm run build` (= `astro check && astro build`) — must pass locally before each PR is opened and in the PR 0 `pull_request` workflow in CI. Expected: exit 0. ENFORCED BY CI after PR 0; before that, only manual.
2. Smoke test (PR 4): `npm run build && node scripts/smoke-i18n.mjs` — serves `dist/` on loopback at `/` (NOT `/galleries/`; see section 3). Expected assertions:
   - 200 + French strings on `/fr/`, `/fr/streetart`, `/fr/fonts`, `/fr/about`, one `/fr/artists/<slug>`;
   - 200 + English strings on `/`, `/streetart`, `/fonts`, `/about`, `/artists/<slug>`, `/fonts/rss.xml`, `/streetart/rss.xml`;
   - crawl from each locale's home: no 404, and links on `/fr/` pages stay under `/fr/`;
   - `<html lang>` is `fr` on `/fr/`, `en` on `/`; hreflang alternates present;
   - switcher (once shipped) points at the same page in the other locale.
3. Manual usability before merge: navigation, tag filter, detail open/next/previous/close, keyboard nav, `?artist=` filter — once in English, once in French.
4. CI gates: `deploy.yml` builds on push to `main` (verified, `deploy.yml:6,9`); PR 0 adds the `pull_request` build gate.

## 9. Risks

| Risk | How it would show | Rollback |
|---|---|---|
| A `/fr/` route missed in PR 1 | smoke test 404 on `/fr/…` | Fix in the same PR before merge |
| Internal link left non-locale-aware | link crawl finds a `/fr/` page linking to `/` | Fix in PR 1; test asserts the invariant |
| Missing French key slips through | would be silent with fallback — prevented by F2 typing; `astro check` fails | Add the key, rebuild |
| Half-English `/fr/` goes live between PRs | switcher absent until PR 3 (F10) mitigates | Revert the offending PR |
| Playwright test flaky in CI | intermittent red on `pull_request` workflow | Retry logic + loopback-only serving; investigate before merge |
| `main` moves under the plan | Evidence log counts differ on re-run | Per AGENTS.md rule 5: stop, update plan, say what changed |

## 10. Evidence log

Commands run on this branch (base `f66c9cd`, 2026-12-07), with hit counts:

```
rg -n "i18n" astro.config.mjs                          → 0
rg -n 'lang="en"' src                                  → src/layouts/Page.astro:11
rg -n "aria-label" src/components                      → 10
rg -n "toLocaleDateString|toISOString" src             → 4 (walls.ts:39,44; Detail.astro:20,21)
rg -n "textContent = |alert\(" src/components          → Gallery.astro:142,161,216,230; Heading.astro:57; Menu.astro:28 (commented)
rg -n 'base \+ "|\$\{base\}/' src/pages src/components → 12
rg -n '>(Street Art Gallery|Fonts Gallery|About)<' src/components/Menu.astro → Menu.astro:12,13,14
rg -l "\.test\.|playwright" (excl. node_modules)      → scripts/check-artist-pages.mjs, scripts/measure-load.mjs, package.json
rg -n '"playwright"' package.json                      → package.json:23
rg -n "on:|push:|pull_request|workflow_dispatch" .github/workflows/deploy.yml → push: main (6), workflow_dispatch (9), no pull_request
rg -ln "sitemap" astro.config.mjs package.json         → 0
rg -n 'BASE_PATH = ' scripts/*.mjs                     → measure-load.mjs:19, check-artist-pages.mjs:21 ("/galleries/")
git diff f66c9cd..origin/main --stat                   → AGENTS.md only (67 insertions)
```

Per AGENTS.md rule 4, re-run these before each implementation PR and diff the counts; update this plan first if they differ.
