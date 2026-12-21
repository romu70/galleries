# Implementation plan — Install the site as an app (PWA)

Status: done (PR #185)

Revision 6 (2026-12-21): PR 2 merged as PR #185, the last PR of this plan: marked done (AGENTS.md rule 5). The plan keeps its baseline d563210. Still to do outside CI: Romu installs the app on his phones (Verification 6) and may revisit the home-screen label (D12).
Revision 5 (2026-12-21): PR 1 merged as PR #184; re-baselined at d563210 before PR 2 (AGENTS.md rule 5). Current state describes the manifests and icons; five Evidence log counts moved, all from PR 1 (notes under the log); `file:line` references updated. Where PR 1 differs from section 7's wording: `smoke-i18n.mjs` does not skip `/manifest.webmanifest` (the manifests are per locale, so a French page linking the root manifest must fail, as the review of PR #184 showed), and `.gitignore` lets in the six icons and their source by name. No decision changed.
Revision 4 (2026-12-21): Romu answered Q1–Q3: keep "Street Galleries" as the home-screen label (to be decided again later, after use), `#303030` for the app colours, and the About and changelog wording as proposed. D8, D11, D12 decided; D4's text decided; no open question left.
Revision 3 (2026-12-21): answers to the separate review of PR #183. PR 1 now waits for Q1 and Q2 and updates `scripts/smoke-i18n.mjs`, which would reject French pages linking root icons (`scripts/smoke-i18n.mjs:190`). The check names the full Chromium build. Two manifests: new risks (second install offer, `id` fixed once shipped). PR 1 commits Romu's source PNG. The local servers of the checks get the manifest MIME type.
Revision 2 (2026-12-21): Romu sent the app icon, a PNG of his own, for the installed app and the browser tab (D5, D6). The icon options A, B and C of revision 1 are dropped. First version committed to the repo (revision 1 was not pushed).
Revision 1 (2026-12-20): from the chat with Romu on 2026-12-20: name, start page, install how-to on the About page, app-like display (D1–D4).

## 1. Goal

Let a visitor install Street Galleries on a phone or a computer, so it opens from the home screen like an app: its own icon and name, no browser bars, on the home page in the language the visitor installed it from. The browser tab shows the same icon. The About page says how to install it. No offline mode.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] Headless Chromium reports no installability error (`Page.getInstallabilityErrors` returns an empty list) on `/`, `/fr/`, `/map/` and `/fr/about/` of the built site, and `Page.getAppManifest` reports no manifest error.
- [PR 1] English pages link `/manifest.webmanifest` (start page `/`), French pages link `/fr/manifest.webmanifest` (start page `/fr/`); both are named "Street Galleries", open as `standalone`, and keep the whole site in scope, so the language switcher stays inside the app (D2, D3, D7).
- [PR 1] Every page has Romu's icon as the tab icon (PNG, 32 and 48 px) and the iPhone home-screen icon (`apple-touch-icon`, 180 px, opaque); the manifests list 192 and 512 px icons and a 512 px maskable icon. Each icon file exists in `dist/` and its pixel size equals the size it declares. No page refers to `favicon.svg` any more (D5, D6).
- [PR 2] The About page, in both languages, has a paragraph saying how to install the site on iPhone, Android and a computer (D4). The changelog has one line (D11).
- [every PR] `npm run build`, `npm run test:scripts` and the browser checks of `pr-checks.yml` still pass. Nothing scrolls horizontally at 390, 768, 1200 and 1440 px on the About page.

## 2. Baseline

Verified against main @ d563210 on 2026-12-21.

## 3. Current state

- One layout: `src/layouts/Page.astro` holds the `<head>` (`src/layouts/Page.astro:45`). The 7 page components import it (Evidence log: Home, Artist, Photo, About, Map, Street art and Fonts pages).
- App install (PR 1, #184): each page links its locale's manifest (`src/layouts/Page.astro:23`, `src/layouts/Page.astro:52`), the PNG tab icons (`src/layouts/Page.astro:49`, `src/layouts/Page.astro:50`), the `apple-touch-icon` (`src/layouts/Page.astro:51`), `theme-color` (`src/layouts/Page.astro:53`) and `apple-mobile-web-app-title`. `public/manifest.webmanifest` and `public/fr/manifest.webmanifest` hold D1–D3, D7, D8 and D12; the icons of D5 and D6 are in `public/`, Romu's source in `src/assets/app-icon-source.png`; `public/favicon.svg` is gone (`git ls-files public` → 9: `CNAME`, the six icons, the two manifests). `.gitignore` ignores `*.png` outside the gallery folders and lets these files in by name.
- Install check: `scripts/check-pwa.mjs`, run in CI's smoke job (`.github/workflows/pr-checks.yml:88`).
- No service worker: `rg -n serviceWorker src` → 0 (Evidence log).
- Locales: English at the root, French under `/fr/` (`astro.config.mjs:7`, `astro.config.mjs:8`); `/` never redirects to a locale (`astro.config.mjs:13`). Site URL `https://streetgalleries.art` (`astro.config.mjs:4`), served by GitHub Pages (`.github/workflows/deploy.yml`).
- Page background: `#303030` (`src/styles/gallery.css:32`).
- About page: `src/components/AboutPage.astro`, privacy paragraph at `src/components/AboutPage.astro:34`, then `about.p6` (`src/components/AboutPage.astro:42`) and the changelog. Strings in `src/i18n/ui.ts` (`about.privacy` at `src/i18n/ui.ts:26` and `src/i18n/ui.ts:149`; changelog `about.changelog.2026-12` at `src/i18n/ui.ts:30` and `src/i18n/ui.ts:153`).
- The i18n smoke test collects every root-relative `href` of each page, `<link>` tags included, and fails a French page that links outside `/fr/`; it skips `/_astro/` and, since PR 1, the three root icon files (`scripts/smoke-i18n.mjs:192`); the manifests stay checked per locale. Its local server serves `.webmanifest` since PR 1. Its About markers are on `/about` and `/fr/about` (`scripts/smoke-i18n.mjs:86`, `scripts/smoke-i18n.mjs:107`).
- Browser checks in CI: `smoke-i18n.mjs` (`.github/workflows/pr-checks.yml:73`) to `check-photo-pages.mjs` (`.github/workflows/pr-checks.yml:85`), in Chromium installed by Playwright.

External facts (checked 2026-12-20 and 2026-12-21, not repo evidence):

- Chromium 158 headless, with a persistent profile, on a page served on 127.0.0.1 that links a manifest (`id`, `name`, `start_url`, `scope`, `display: standalone`, 192 and 512 px PNG icons) and has no service worker: `Page.getInstallabilityErrors` → `[]`, for both a `/` and a `/fr/` manifest (probe of 2026-12-21). Without a manifest it reports `no-manifest` (probe of 2026-12-20). An incognito context reports `in-incognito`, so the check needs a persistent profile.
- Chrome dropped the service worker requirement for installing from the menu (https://developer.chrome.com/blog/update-install-criteria).
- iPhone: Safari opens a home-screen site full screen from the manifest's `display`; the home-screen icon is the PNG `apple-touch-icon`, SVG is ignored (https://firt.dev/notes/pwa-ios/, https://web.dev/learn/pwa/enhancements).
- Romu's icon (`sg.png`, sent in chat 2026-12-21): 592 × 574 px, RGBA, a dark navy rounded square (corner radius about 40 px, transparent outside) with a white letter and a pink and blue paint splash. The opaque icons use its 546 px square at (23, 14)–(569, 560), inside the rounded corners; the maskable icon scales that square to 72 % on the same navy gradient extended, so the splash stays in the 80 % safe circle; the tab icons keep the rounded square on a transparent background.

## 4. Open questions

None. Answered by Romu in chat on 2026-12-21: Q1, the home-screen label ("keep it, I'll live and decide later": D12); Q2, the app colours ("ok": D8); Q3, the About paragraph and the changelog line ("ok": D4, D11).

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | The installed app is named "Street Galleries" | Romu — chat Claude 2026-12-20 | 2026-12-20 | "Galleries", the site's `<title>`: the domain and the brand are Street Galleries |
| 2 | The app opens on the home page in the language it was installed from: one manifest per locale, `/manifest.webmanifest` with `start_url` `/`, `/fr/manifest.webmanifest` with `start_url` `/fr/`; each page links its locale's manifest | Romu — chat Claude 2026-12-20 | 2026-12-20 | One manifest starting at `/`: a French visitor would open on the English home page. A redirect by browser language: `/` never redirects (`astro.config.mjs:13`) |
| 3 | `display: standalone`: no browser bars; leaving a page relies on the site's own menu, present on every page through the one layout (Current state) | Romu — chat Claude 2026-12-20 | 2026-12-20 | `minimal-ui` or `browser`: browser bars kept, the app looks like a bookmark |
| 4 | The About page gets an install paragraph, after the privacy paragraph, as `about.install`. Text: EN "To install the site as an app: on iPhone, in Safari, tap Share then “Add to Home Screen”. On Android, in Chrome, open the ⋮ menu then “Add to Home screen” or “Install app”. On a computer, in Chrome or Edge, click the install icon in the address bar." FR « Pour installer le site comme une application : sur iPhone, dans Safari, touchez Partager puis « Sur l'écran d'accueil ». Sur Android, dans Chrome, ouvrez le menu ⋮ puis « Ajouter à l'écran d'accueil » ou « Installer l'application ». Sur ordinateur, dans Chrome ou Edge, cliquez sur l'icône d'installation dans la barre d'adresse. » | Placement: Romu — chat Claude 2026-12-20. Text: Romu — chat Claude 2026-12-21 ("ok", Q3) | 2026-12-20 | An install button on the site: Safari on iPhone offers no install prompt to pages, so the how-to is needed anyway |
| 5 | The app icon is Romu's PNG (`sg.png`): 192 and 512 px (`purpose: any`), 512 px maskable, 180 px `apple-touch-icon`, made as in Current state | Romu — chat Claude 2026-12-21 ("Here is the png to be used for the PWA as well as browser tab icon.") | 2026-12-21 | Options A, B and C of revision 1 (an "SG" monogram, or a street-art photo): Romu supplied his own icon |
| 6 | The same icon replaces Astro's logo in the browser tab: PNG 32 and 48 px, rounded corners kept; `public/favicon.svg` is deleted | Romu — chat Claude 2026-12-21 (same message as D5) | 2026-12-21 | Keep `favicon.svg`: it is Astro's logo |
| 7 | Both manifests have `scope` `/` and their own `id` (`/` and `/fr/`), so switching language stays inside the app | Follows from D2 and D3: the language switcher (`src/components/LanguageSwitcher.astro`) links every page to the other locale | 2026-12-21 | `scope` `/fr/` for French: the language switcher to English would leave the app and show browser bars |
| 8 | `theme_color` and `background_color` `#303030`, the site's background | Romu — chat Claude 2026-12-21 ("ok", Q2) | 2026-12-21 | The icon's navy: the status bar would not match the pages |
| 9 | No service worker and no offline mode | https://developer.chrome.com/blog/update-install-criteria (not needed to install) | 2026-12-20 | A service worker caching the pages: offline is not asked for, and a cache can serve stale pages after each photo ingest |
| 10 | A new browser check `scripts/check-pwa.mjs`, run in CI after the other browser checks: installability (persistent profile), manifest fields per locale, icon files and their pixel sizes, the `<head>` links on every built page | Repo convention — `AGENTS.md` rule 6 (a gate the plan relies on is added by a PR) | 2026-12-21 | A manual check on a phone: not repeatable, and CI would not catch a broken manifest |
| 11 | One changelog line, in PR 2. Text: EN "The site can be installed as an app, with its own icon" / FR « Le site peut s'installer comme une application, avec sa propre icône » | Romu — chat Claude 2026-12-21 ("ok", Q3) | 2026-12-21 | A line in PR 1: the how-to that tells visitors how to install comes in PR 2 |
| 12 | The home-screen label is "Street Galleries": `name`, `short_name` and `apple-mobile-web-app-title`, even if some home screens cut it. Romu may change it after using the app | Romu — chat Claude 2026-12-21 ("keep it, I'll live and decide later", Q1) | 2026-12-21 | A shorter label such as "Galleries": Romu keeps the name and will decide after use |

## 6. Out of scope

- Offline mode, a service worker, push notifications (D9).
- An install button or banner on the site (D4).
- A link preview image for pages other than the photo pages.
- The discovery journey (`docs/map-phase2-plan.md`, D2), planned after this.

## 7. PR breakdown

**PR 1 — Manifests and icons.** Done: PR #184. As merged, `smoke-i18n.mjs` skips the root icon files but not `/manifest.webmanifest`, which stays checked per locale (revision 5).
Files: `public/icon-192.png`, `public/icon-512.png`, `public/icon-maskable-512.png`, `public/apple-touch-icon.png`, `public/favicon-32.png`, `public/favicon-48.png` (new, from Romu's PNG, D5, D6); `public/favicon.svg` (deleted); `src/assets/app-icon-source.png` (Romu's `sg.png`, kept so the icons can be made again; not served); `public/manifest.webmanifest`, `public/fr/manifest.webmanifest` (new, D1–D3, D7, D8); `src/layouts/Page.astro` (the locale's manifest link, the PNG tab icons, `apple-touch-icon`, `theme-color`, `apple-mobile-web-app-title`); `scripts/check-pwa.mjs` (new, launched with `channel: "chromium"`, the full build that the probe used, and a persistent profile; its server serves `.webmanifest` as `application/manifest+json`); `scripts/smoke-i18n.mjs` (skip the root icon files and `/manifest.webmanifest` in the French-link rule, as `/favicon.svg` is skipped today); `.github/workflows/pr-checks.yml` (one step after `check-photo-pages.mjs`).
Check: `node scripts/check-pwa.mjs` on the built site, served on 127.0.0.1: installability errors `[]` and no manifest error on `/`, `/fr/`, `/map/`, `/fr/about/`; each manifest's `name`, `id`, `start_url`, `scope`, `display`, colours; each icon in `dist/` with its declared pixel size, the maskable one declared `maskable`; on every HTML page of `dist/`, exactly one manifest link, of its locale, the two PNG icon links and the `apple-touch-icon`, and no `favicon.svg`. The check is run once against a build without the manifest links, and must fail.
Must not break: `smoke-i18n.mjs` and the other browser checks; `npm run build`.

**PR 2 — How to install, on the About page.** Done: PR #185.
Files: `src/i18n/ui.ts` (`about.install` and the changelog line, EN + FR), `src/components/AboutPage.astro` (the paragraph after the privacy one, `id="about-install"`), `scripts/smoke-i18n.mjs` (markers for the paragraph and the changelog line in both locales).
Check: `node scripts/smoke-i18n.mjs` finds the paragraph and the changelog line on `/about/` and `/fr/about/`; no horizontal scroll on the About page at 390, 768, 1200 and 1440 px (screenshot for Romu).
Must not break: the other About markers of `smoke-i18n.mjs`.

## 8. Verification

1. `npm run build` → exit 0 (CI: `pr-checks.yml`, build job).
2. `npm run test:scripts` → all pass (CI: plans job).
3. `npm run check-plans -- docs/pwa-plan.md` → 0 errors (CI: plans job, on PRs that change the plan).
4. `node scripts/check-pwa.mjs` → OK (CI: smoke job, from PR 1).
5. `node scripts/smoke-i18n.mjs` → OK (CI: smoke job).
6. Not enforced by CI: installing on a real iPhone and an Android phone. Romu checks after the deploy of PR 1 that the icon, the name and the start page are right, and that the app opens with no browser bars.

## 9. Risks

- The label is cut on small home screens ("Street Galle…"). Shows on Romu's phone after PR 1. Accepted by Romu (D12); changing `short_name` and `apple-mobile-web-app-title` is a one-line change per manifest.
- Browsers cache the old tab icon. Shows as Astro's logo in tabs after the deploy; it goes away when the browser refreshes its icon cache. No action.
- An icon made from a 592 px source looks soft at 512 px: the 512 px icons are downscaled from 546 px, never upscaled.
- A visitor who installs from an English page gets the English app, even if they read French. Mitigation: the language switcher works inside the app (D7); installing again from a French page gives the French app.
- Two installs: a visitor with the English app is offered a second install on `/fr/`, and on Android two installed apps with the same scope can make the system ask which one opens a link. Shows on Romu's phones after PR 1. Mitigation: the how-to (D4) says to install from the language you read; if it bothers, a single manifest is a revert of the French one.
- A manifest `id` cannot change once shipped without browsers seeing a new app: `/` and `/fr/` are final from PR 1.
- Rollback: revert PR 1; the site goes back to `favicon.svg` and is no longer installable. Nothing is cached on visitors' devices, since there is no service worker (D9).

## 10. Evidence log

```evidence
rg -n favicon src astro.config.mjs → 2
rg -n -i manifest src public astro.config.mjs → 3
rg -n 'apple-touch-icon|theme-color' src → 2
rg -n serviceWorker src → 0
rg -l layouts/Page.astro src → 7
git ls-files public → 9
rg -n 'about\.privacy' src → 3
rg -n favicon scripts → 7
rg -n webmanifest scripts → 6
```

Excerpts and notes:

- `rg -n favicon src astro.config.mjs` → 2: the two PNG tab icon links (`src/layouts/Page.astro:49`, `src/layouts/Page.astro:50`). Before PR 1: the comment and the path of `favicon.svg`.
- PR 1 moved five counts (baseline 0c7e7ac → d563210): `manifest` 0 → 3 (the D2 comment, the manifest path and its link in `src/layouts/Page.astro`; the manifests' own text does not contain the word); `apple-touch-icon|theme-color` 0 → 2 (`src/layouts/Page.astro:51`, `src/layouts/Page.astro:53`); `git ls-files public` 2 → 9; `favicon` in `scripts/` 2 → 7 (the root icon set in `smoke-i18n.mjs` and six lines of `check-pwa.mjs`); `webmanifest` in `scripts/` 0 → 6 (the MIME entries of both scripts and the manifest paths in `check-pwa.mjs`).
- `rg -l layouts/Page.astro src`: `HomePage`, `ArtistPage`, `PhotoPage`, `AboutPage`, `MapPage`, `StreetartPage` and `FontsPage` in `src/components/`.
- `rg -n 'about\.privacy' src`: the two strings (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:149`) and the About page (`src/components/AboutPage.astro:35`).
