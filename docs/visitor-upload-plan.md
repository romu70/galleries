# Implementation plan — Visitors send photos from the app, through a Dropbox file request

Revision 5 (2026-12-28): rewritten around the Dropbox file request that Romu created for visitors. The email of revisions 3 and 4 is dropped, and so is the pin on a map: a Dropbox page has no field to receive a position.
Revisions 3 and 4 (2026-12-26): a prepared email, redirected to Dropbox.
Revisions 1 and 2 (2026-12-26): an upload screen with a relay at Cloudflare.

## 1. Goal

A visitor sends a photo of a work or of lettering from the app, without creating an account. The app explains what makes a good photo, then opens Romu's Dropbox file request, where the visitor picks the photo and sends it. Nothing new to run, no key to protect, no mailbox. Nothing is published by itself: Romu picks, crops, and shares the good photos to the usual inbox.

The path of a photo:

1. App, "Send a photo": three short tips, the conditions, and a button.
2. The button opens the Dropbox page. The visitor picks one or several photos and sends them.
3. The photos arrive in `/StreetGalleries/visitors`, and Dropbox tells Romu by email.
4. Romu crops a good photo and shares it to `/StreetGalleries/inbox`. Once looked at, each photo is deleted from the visitors' folder, chosen or not.
5. `gallery-ingest` as today.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] From the menu, two taps lead to the Dropbox page, in the installed app and in a browser.
- [PR 1] The visitor reads the conditions, publication included, before leaving the app.
- [PR 1] The privacy text says that the photo goes through Dropbox and what Romu receives.
- [PR 1] The address of the file request is written in one place in the code.
- [PR 2] The screen is also reached from a photo's page and from the route's card.
- [every PR] `gallery-ingest` does not change and does not read the visitors' folder.

## 2. Baseline

Verified against main @ 4ed4adf on 2026-12-28.

## 3. Current state

- The home text asks visitors to contact Romu on GitHub to share photos (`src/i18n/ui.ts:10`, `src/i18n/ui.ts:164`).
- The menu has the home, the two galleries, the map, the About page and GitHub (`src/components/Menu.astro:16`).
- The privacy text names the outside servers of the site, and nothing about sending photos (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:180`).
- `gallery-ingest` reads `/StreetGalleries/inbox` and never opens another folder (`.claude/skills/gallery-ingest/SKILL.md:13`), so a photo in `/StreetGalleries/visitors` cannot be published by accident.
- A photo without a position gets `place?` in the approval table, where Romu gives a town (`.claude/skills/gallery-ingest/SKILL.md:119`). Its entry has no pin on the map (`.claude/skills/gallery-ingest/SKILL.md:280`). A photo without a date takes the day of the import (`scripts/add-items.mjs:242`).
- The published image keeps the information of its source photo (`scripts/add-items.mjs:30`): date and position become public, as for Romu's own photos.
- The route's card has its row of controls (`src/components/MapPage.astro:216`), a photo's page its row of actions (`src/components/Detail.astro:179`).

The file request, seen in Romu's Dropbox on 2026-12-28 by another session of this project: open, no deadline, saves to `/StreetGalleries/visitors`. Its description is in English only and says nothing about publication. An older request saves to `/StreetGalleries/inbox`.

What outside sources say, read on 2026-12-28:

- The visitor needs no Dropbox account, and may be asked for a name and an email address (https://help.dropbox.com/share/received-file-request). Dropbox does not check them, and no other question can be added (https://filerequestpro.com/articles/dropbox-file-requests-questions).
- File requests exist on all plans, up to 2 GB per file on the personal ones. Romu gets an email for each sending, can edit the description, and can close and reopen the request (https://help.dropbox.com/share/create-file-request).
- iPhone: since iOS 17, the photo picker's "Options" let the visitor choose whether the position is shared (https://bugs.webkit.org/show_bug.cgi?id=257534). A photo taken during the sending loses its position (https://bugs.webkit.org/show_bug.cgi?id=263192).
- Android: one source says the position is removed from photos chosen in a browser (https://www.weblineglobal.com/blog/android-exif-data-stripping-web-upload-fix/).
- In an app installed on an iPhone, a link to another site opens in a browser view over the app (https://firt.dev/notes/pwa-ios/, read for `docs/route-plan.md`).

UNVERIFIED, tested by Romu (Q1):

- What the Dropbox page asks, and in which language it shows.
- Whether the photo arrives at full size, with its date and position, from an iPhone and from an Android phone.
- Whether a phone with the Dropbox app opens that app instead of the page.

## 4. Open questions

Mockup: `upload/send-photo-dropbox.png` in the project's files.

- **Q1. The test, before any code.** Send photos to the file request, from the library, from an iPhone and an Android phone. For each: size, date, position. What the result changes:

| Result | Consequence |
|---|---|
| The position arrives when the visitor follows the tips | The plan holds as written |
| The position is lost on Android only | Those photos need a place from the visitor. `PROPOSED (needs Romu)`: ask for the street and the town in the name field of the Dropbox page, the only free one, and let the import accept a position that Romu gives |
| The position is lost on both | The file request alone gives photos that cannot be placed on the map. Romu chooses: accept it and place them by hand, or go back to a version where the app knows the place |

- **Q2. The older file request** saves to the inbox that the import reads. `PROPOSED (needs Romu)`: Romu closes it before PR 1.
- **Q3. Texts of the app.**

| Where | EN | FR |
|---|---|---|
| Menu, title | Send a photo | Envoyer une photo |
| Route card, photo page | Send a new photo | Envoyer une nouvelle photo |
| Intro | Seen a work or some lettering that is missing here, or that has changed? Send me your photo. | Une œuvre ou un lettrage manque ici, ou a changé ? Envoyez-moi votre photo. |
| Tip 1 | Take it straight on, with the whole work in the frame and nobody recognisable. | Prenez-la bien en face, avec l'œuvre entière et personne de reconnaissable. |
| Tip 2 | Take it first with your camera, with location on, then choose it from your library. A photo taken on the sending page loses its location. | Prenez-la d'abord avec votre appareil photo, localisation activée, puis choisissez-la dans votre photothèque. Une photo prise depuis la page d'envoi perd sa localisation. |
| Tip 3 | On iPhone, when choosing the photo, tap “Options” and keep “Location” on. | Sur iPhone, au moment de choisir la photo, touchez « Options » et laissez « Localisation » activé. |
| Conditions | By sending a photo, you confirm that you took it and agree to its publication on Street Galleries, with its date and location. | En envoyant une photo, vous confirmez en être l'auteur et acceptez sa publication sur Street Galleries, avec sa date et sa localisation. |
| Button | Choose my photos | Choisir mes photos |
| Under it | Opens a Dropbox page. No account needed. | Ouvre une page Dropbox. Aucun compte nécessaire. |
| At the bottom | I look at every photo before it appears in the gallery. Not all of them are published. | Je regarde chaque photo avant qu'elle n'apparaisse dans la galerie. Toutes ne sont pas publiées. |
| Home, last sentences | To share your own font or street art photos here, use “Send a photo” in the menu. Thanks for visiting! | Pour partager ici vos propres photos de typographie ou de street art, utilisez « Envoyer une photo » dans le menu. Merci de votre visite ! |
| Changelog | You can send your own photos | Vous pouvez envoyer vos photos |

The words "Options" and "Location" of tip 3 are checked on an iPhone in each language during the test.

Text for the description of the file request, that Romu pastes in Dropbox, in both languages because one page serves both:

> Street art and lettering for streetgalleries.art. Full-size photos, with their location, and nobody recognisable. By sending a photo, you confirm that you took it and agree to its publication on the site, with its date and location.
>
> Street art et lettrages pour streetgalleries.art. Des photos en taille réelle, avec leur localisation, et personne de reconnaissable. En envoyant une photo, vous confirmez en être l'auteur et acceptez sa publication sur le site, avec sa date et sa localisation.

The About page's privacy paragraph, in full; only its end is new:

> This site sets no cookies and does not track you. Two things are loaded from other servers, which receive your IP address as any web server does: the Inter font, from {rsms}, on every page, and the map tiles on artist pages and on the map page, from {openfreemap}. The map's “Find my location” button uses your position only in your browser: the site never sends or stores it. The map server sees which area is displayed, as with any map. The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. To send a photo, you leave this site for a Dropbox page, which has its own privacy rules and cookies and may ask for your name and email address. Romu receives your photo, with the date and position it contains, and that name and address. If the photo is chosen, it is published with its date and position, never with your email address. Otherwise it is deleted once looked at. To have a published photo removed, contact me on GitHub.

> Ce site ne dépose aucun cookie et ne vous suit pas. Deux éléments sont chargés depuis d'autres serveurs, qui reçoivent votre adresse IP comme tout serveur web : la police Inter, depuis {rsms}, sur toutes les pages, et les fonds de carte des pages d'artistes et de la page Carte, depuis {openfreemap}. Le bouton « Me localiser » de la carte utilise votre position uniquement dans votre navigateur : le site ne l'envoie ni ne l'enregistre. Le serveur de cartes voit quelle zone est affichée, comme pour toute carte. Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. Pour envoyer une photo, vous quittez ce site pour une page de Dropbox, qui a ses propres règles de confidentialité et ses cookies, et peut demander votre nom et votre adresse e-mail. Romu reçoit votre photo, avec la date et la position qu'elle contient, ainsi que ce nom et cette adresse. Si la photo est choisie, elle est publiée avec sa date et sa position, jamais avec votre adresse e-mail. Sinon, elle est effacée une fois regardée. Pour retirer une photo publiée, contactez-moi sur GitHub.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Visitors send photos through a Dropbox file request, opened from the app. This replaces Romu's wish of 2026-12-26 that visitors never see Dropbox | Romu — chat Claude 2026-12-28 ("here is the link for the dropbox file request for visitors") | 2026-12-28 | An upload screen with a relay: a service, an account and keys to maintain. A prepared email: photos and position travel apart, and Dropbox drops the email's text |
| 2 | Photos arrive in `/StreetGalleries/visitors`, which the import does not read. Romu crops the good ones and shares them to the inbox | Romu — chat Claude 2026-12-28 (the folder Romu chose for the request); `docs/dropbox-inbox-plan.md`, decision 2 | 2026-12-28 | One folder for everyone: a photo could be published without being processed first |
| 3 | A screen of the app comes before the Dropbox page (Q3) | PROPOSED (needs Romu) | 2026-12-28 | A direct link in the menu: the tips on location and the conditions would come too late, on a page with one text for both languages |
| 4 | No position asked in the app: it comes with the photo (Q1) | PROPOSED (needs Romu) | 2026-12-28 | "Find my location" and a pin, as in revision 3: the Dropbox page cannot receive them |
| 5 | Sending counts as agreeing, said on the screen and on the Dropbox page (Q3) | PROPOSED (needs Romu) | 2026-12-28 | A box to tick: leaves no trace, as the app sends nothing |
| 6 | The address enters the repo with PR 1 only | Repo convention — `AGENTS.md` (the repo is public) | 2026-12-28 | Writing it in this plan: anyone could send photos before the conditions are online |

## 6. Out of scope

- Uploading inside the app; a map or a GPS button on this screen; saying which work a photo is about.
- Showing credits in the gallery.
- "This work is gone" without a photo (route plan, phase 2).
- Any change to `gallery-ingest`, unless the test leads to the second result of Q1.

## 7. PR breakdown

Outline only: both PRs depend on section 4, and are detailed in the next revision (`AGENTS.md` rule 2).

**Before any code — Romu.** The test of Q1; closes the older request (Q2); pastes the new description.

**PR 1 — The screen.** The page in both languages, the menu, the home text, the privacy paragraph, the changelog, and the address in one constant. The link is an ordinary one, so it works without JavaScript. Check: the page exists in both languages, its link leads to the file request, no text of one language in the other, no horizontal scroll at 375 px. The menu gets one more entry: its row is checked at 768 px in both languages. After the merge, Romu sends one photo from the installed app on an iPhone.

**PR 2 — From a work.** "Send a new photo" on a photo's page and on the route's card. Check: the card still covers no numbered place when the route opens (`scripts/check-route.mjs`), and coming back finds the route at the same place.

## 8. Verification

1. `npm run check-plans -- docs/visitor-upload-plan.md` → 0 errors (CI: `.github/workflows/pr-checks.yml`, plans job).
2. `npm run build` → exit 0 (CI: build job).
3. `node scripts/smoke-i18n.mjs` → pass, with the new page added to its lists by PR 1 (CI: smoke job).
4. `node scripts/check-route.mjs` → pass (CI: smoke job).
5. Not enforced by CI: the test of Q1, and the sending from the installed app after PR 1.

## 9. Risks

- **The position is lost**: the main risk. Tested before any code (Q1); tips 2 and 3 from PR 1.
- **Visitors leave at the Dropbox page**, because it is another site, may ask for a name and an email address, or shows another language. Accepted for a first version; the number of photos received will tell.
- **Anyone with the address can send files**, and it is public. They count in Romu's Dropbox space, up to 2 GB each or more depending on the plan, and nothing limits their number. Romu gets an email each time and closes the request in Dropbox at once, without a PR. The import cannot read them.
- **The older request receives visitors' photos in the inbox.** Closed before PR 1 (Q2).
- **Someone else's photo, or a face.** The conditions and tip 1 reduce it; Romu's look is the real filter. A published photo is removed on request.
- **The request is closed, deleted or replaced.** The app still shows its button, and the visitor finds a closed page. A deleted request cannot be reopened: a new address then needs a small PR.
- **Personal data.** Names and email addresses stay in Dropbox and in its emails to Romu; they never go in the repo, an entry or a PR.
- **Rollback.** Close the request, then revert PR 2 and PR 1.

## 10. Evidence log

```evidence
rg -n 'dropbox' -i src → 0
rg -n 'type="file"|<form' src → 0
rg -n 'contact me on GitHub|contactez-moi sur GitHub' src/i18n/ui.ts → 3
rg -n '"about.privacy"' src/i18n/ui.ts → 2
rg -n 'StreetGalleries/visitors' .claude/skills → 0
```

The three "contact me on GitHub" lines: two are the home text (English and French), which PR 1 changes; the third is the About page's line on improving the site, which stays.
