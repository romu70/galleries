# Implementation plan — Visitors send photos from the app, through a Dropbox file request

Revision 11 (2026-12-28): Romu approved the mockup, where the modal opens from and its texts. The PRs are detailed. The phone test becomes a check to pass before the code, and no longer holds this plan.
Revision 10 (2026-12-28): the texts speak of photos in the plural, as Romu asked: the Dropbox page takes several files at once.
Revision 9 (2026-12-28): Q3 is answered. Romu wants the hidden information removed from new photos and from those already published; that work has its own thread, "Remove hidden photo information", and is a prerequisite of PR 1.
Revision 8 (2026-12-28): "Send a photo" becomes a modal over the current screen, on Romu's idea ("perhaps this could be a kind of modal"), instead of a page. No menu entry, so the menu does not change (Q4).
Revision 7 (2026-12-28): Romu closed the two earlier file requests and opened a new one, with a description in both languages. Q2 is answered; a photo without a location can carry its street and town in the file's name.
Revision 6 (2026-12-28): corrected after a separate review: the import removes the hidden information of photos (Q3), the menu row is too narrow for one more entry (Q4), and the test also covers the date.
Revision 5 (2026-12-28): rewritten around the Dropbox file request that Romu created for visitors. The email of revisions 3 and 4 is dropped, and so is the pin on a map: a Dropbox page has no field to receive a position.
Revisions 3 and 4 (2026-12-26): a prepared email, redirected to Dropbox.
Revisions 1 and 2 (2026-12-26): an upload screen with a relay at Cloudflare.

## 1. Goal

A visitor sends a photo of a work or of lettering from the app, without creating an account. The app explains what makes a good photo, then opens Romu's Dropbox file request, where the visitor picks the photo and sends it. Nothing new to run, no key to protect, no mailbox. Nothing is published by itself: Romu picks, crops, and shares the good photos to the usual inbox.

The path of a photo:

1. App: a "Send photos" button opens a modal over the current screen: three short tips, the conditions, and a button. Closing it leads back to the same place.
2. The button opens the Dropbox page. The visitor picks one or several photos and sends them.
3. The photos arrive in `/StreetGalleries/visitors`, and Dropbox tells Romu by email.
4. Romu crops a good photo and shares it to `/StreetGalleries/inbox`. Once looked at, each photo is deleted from the visitors' folder, chosen or not.
5. `gallery-ingest` as today.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] From the home screen, two taps lead to the Dropbox page, in the installed app and in a browser.
- [PR 1] The modal closes by "Close", a tap outside, Escape and the phone's back gesture, and leaves the screen as it was.
- [PR 1] On a phone held upright, with 375 × 667 or more of visible page, the whole modal shows without scrolling. On a smaller height, the tips scroll, and the conditions and the button stay in view.
- [PR 1] The Dropbox page opens over the app or in a new tab, never in place of the app: on coming back, the modal is still open and the screen, or the route, is as it was. A route more than 3 hours old ends, as today.
- [PR 1] The visitor reads the conditions, publication included, before leaving the app.
- [PR 1] The privacy text says that the photo goes through Dropbox and what Romu receives.
- [PR 1] The address of the file request is written in one place in the code.
- [PR 2] The modal also opens from a photo, in the gallery and on its page, and from the route's card, without ending the route.
- [every PR] `gallery-ingest` does not read the visitors' folder.

## 2. Baseline

Verified against main @ 4ed4adf on 2026-12-28.

## 3. Current state

- The home text asks visitors to contact Romu on GitHub to share photos (`src/i18n/ui.ts:10`, `src/i18n/ui.ts:164`).
- The menu has the home, the two galleries, the map, the About page and GitHub (`src/components/Menu.astro:16`).
- The privacy text names the outside servers of the site, and nothing about sending photos (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:180`).
- `gallery-ingest` reads `/StreetGalleries/inbox` and never opens another folder (`.claude/skills/gallery-ingest/SKILL.md:13`), so a photo in `/StreetGalleries/visitors` cannot be published by accident.
- A photo without a position gets `place?` in the approval table, where Romu gives a town (`.claude/skills/gallery-ingest/SKILL.md:119`). Its entry has no pin on the map (`.claude/skills/gallery-ingest/SKILL.md:280`). A photo without a date takes the day of the import (`scripts/add-items.mjs:242`).
- The published image keeps the information of its source photo (`scripts/add-items.mjs:30`): not only date and position, also the phone model and, when the camera writes them, the owner's name and serial number.
- The menu becomes a row from 768 px wide. The reviewer measured, with a fallback font: with "Envoyer une photo" added, the French row ends at 760 px, and the language switcher starts at 661 px on a 768 px screen, 713 px on an 820 px one. They would overlap, and `scripts/smoke-i18n.mjs` checks it.
- The route already opens a photo in a sheet over the map. `src/lib/photo-sheet.ts:45` closes it in the four ways above, through a history step of its own; it is written for the photo and used by the route only (`src/lib/route-client.ts:115`).
- The gallery's photo view closes with Escape by its own code (`src/components/Gallery.astro:440`).
- The route's card has its row of controls (`src/components/MapPage.astro:216`), a photo's page its row of actions (`src/components/Detail.astro:179`).

The file request, seen in Romu's Dropbox on 2026-12-28 by another session of this project: a third request, open, saves to `/StreetGalleries/visitors`, no file yet. The two earlier ones, one of which saved to `/StreetGalleries/inbox`, are closed. Its description, in English and French, asks for full-size photos with their location, for the street and town in the file's name when the location is missing, and for the agreement to publication. It does not ask the sender to be the author, nor to avoid recognisable people.

What outside sources say, read on 2026-12-28:

- The visitor needs no Dropbox account, and may be asked for a name and an email address (https://help.dropbox.com/share/received-file-request). Dropbox does not check them, and no other question can be added (https://filerequestpro.com/articles/dropbox-file-requests-questions).
- File requests exist on all plans, up to 2 GB per file on the personal ones. Romu gets an email for each sending, can edit the description, and can close and reopen the request (https://help.dropbox.com/share/create-file-request).
- iPhone: since iOS 17, the photo picker's "Options" let the visitor choose whether the position is shared (https://bugs.webkit.org/show_bug.cgi?id=257534). A photo taken during the sending loses its position (https://bugs.webkit.org/show_bug.cgi?id=263192).
- Android: one source says the position is removed from photos chosen in a browser (https://www.weblineglobal.com/blog/android-exif-data-stripping-web-upload-fix/).
- In an app installed on an iPhone, a link to another site opens in a browser view over the app (https://firt.dev/notes/pwa-ios/, read for `docs/route-plan.md`).

UNVERIFIED, tested by Romu (Q1):

- What the Dropbox page asks, and in which language it shows.
- Whether the photo arrives at full size, with its date and position, from an iPhone and from an Android phone.
- Whether Dropbox puts the sender's name in the file's name. If it does, Romu's crop and sharing from the iPhone must not carry it to the inbox.
- Whether a visitor can name a file on a phone before sending it. A photo picked from the library keeps the name the phone gave it, as far as known, so the fallback of the description may only serve on a computer.
- Whether a phone with the Dropbox app opens that app instead of the page.

## 4. Open questions

Mockup, drawn over the built site: `upload/send-photos-modal.png` in the project's files.

No question holds the PRs below. Q1 is a check to pass before the code; if it fails, this plan is revised first.

- **Q1. The test, before any code.** Send photos to the file request, from the library, from an iPhone and an Android phone. For each: size, date, position. First result, 2026-12-28: Romu sent a photo through the request "without problem", then removed it. Still to know: the phone used, and whether size, date and position were kept. What the result changes:

| Result | Consequence |
|---|---|
| The position arrives when the visitor follows the tips | The plan holds as written |
| The position is lost on one kind of phone only | `PROPOSED (needs Romu)`: open anyway. When the file's name gives the street, or Romu recognises the place, the import accepts a position typed at approval: a change of `gallery-ingest`, in a PR of its own. Otherwise the photo is only a tip |
| The date is lost | The import would publish it under the day of the import. Same PR: it accepts a date typed at approval |
| The position is lost on both | The file request alone gives photos that cannot be placed on the map. Romu chooses: accept it and place them by hand, or go back to a version where the app knows the place |

- **Q2. The older file requests.** Answered: Romu closed them on 2026-12-28.
- **Q3. Hidden information.** Answered by Romu on 2026-12-28: "we need to remove all metadata but dates and locations. And this needs to be done for all images already published." Done in its own thread, not in this plan; PR 1 waits for the import part (section 7).
- **Q4. Where the modal opens from.** Answered by Romu on 2026-12-28 ("ok with the mockups"): a button under the introduction of the home screen (PR 1), then on each photo and on the route's card (PR 2). No menu entry: it would not fit on an upright tablet (section 3), and the modal belongs to no page. The cost: from the galleries' lists and the map, a visitor who has no photo open goes through the home screen.
- **Q5. Texts of the app.** Answered by Romu on 2026-12-28 ("ok with the mockups") for the texts of the mockup: the home button and sentence, and the whole modal. The others were not in it: "Send new photos", the line without JavaScript, the changelog, the privacy paragraph. `PROPOSED (needs Romu)`: they are pointed out to Romu when this plan is ready, and merging it approves them.

| Where | EN | FR |
|---|---|---|
| Home button, title of the modal | Send photos | Envoyer des photos |
| Button on a photo and on the route card | Send new photos | Envoyer de nouvelles photos |
| Intro | Seen a work or some lettering that is missing here, or that has changed? Send me your photos: I pick the ones that join the gallery. | Une œuvre ou un lettrage manque ici, ou a changé ? Envoyez-moi vos photos : je choisis celles qui rejoignent la galerie. |
| Tip 1 | Take them straight on, with the whole work in the frame and nobody recognisable. | Prenez-les bien en face, avec l'œuvre entière et personne de reconnaissable. |
| Tip 2 | Take them first with your camera, with location on, then choose them from your library. | Prenez-les d'abord avec votre appareil photo, localisation activée, puis choisissez-les dans votre photothèque. |
| Tip 3 | On iPhone, when choosing them, tap “Options” and keep “Location” on. | Sur iPhone, au moment de les choisir, touchez « Options » et laissez « Localisation » activé. |
| Conditions | By sending photos, you confirm that you took them and agree to their publication on Street Galleries, with their dates and locations. | En envoyant des photos, vous confirmez en être l'auteur et acceptez leur publication sur Street Galleries, avec leur date et leur localisation. |
| Button | Choose my photos | Choisir mes photos |
| Under it | Opens a Dropbox page. No account needed. | Ouvre une page Dropbox. Aucun compte nécessaire. |
| Closing | Close (existing) | Fermer (existing) |
| Without JavaScript, in place of the button | To send photos, contact me on GitHub. | Pour envoyer des photos, contactez-moi sur GitHub. |
| Home, last sentences | To share your own font or street art photos here, use “Send photos”. Thanks for visiting! | Pour partager ici vos propres photos de typographie ou de street art, utilisez « Envoyer des photos ». Merci de votre visite ! |
| Changelog | You can send your own photos | Vous pouvez envoyer vos photos |

The words "Options" and "Location" of tip 3 are checked on an iPhone in each language during the test.

Description of the file request, changed by Romu in Dropbox, so no PR depends on it. `PROPOSED (needs Romu)`: add to the current one that the sender took the photo and that nobody is recognisable. In full:

> Street art and lettering for streetgalleries.art. Full-size photos, with their location, and nobody recognisable. If the location is missing, put the street and the town in the file's name. By sending photos, you confirm that you took them and agree to their publication on the site, with their dates and locations.
>
> Street art et lettrages pour streetgalleries.art. Des photos en taille réelle, avec leur localisation, et personne de reconnaissable. Si la localisation manque, indiquez la rue et la ville dans le nom du fichier. En envoyant des photos, vous confirmez en être l'auteur et acceptez leur publication sur le site, avec leur date et leur localisation.

The About page's privacy paragraph, in full; only its end is new:

> This site sets no cookies and does not track you. Two things are loaded from other servers, which receive your IP address as any web server does: the Inter font, from {rsms}, on every page, and the map tiles on artist pages and on the map page, from {openfreemap}. The map's “Find my location” button uses your position only in your browser: the site never sends or stores it. The map server sees which area is displayed, as with any map. The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. To send photos, you leave this site for a Dropbox page, which has its own privacy rules and cookies and may ask for your name and email address. I receive your photos, with the information they contain, and that name and address. The photos I choose are published with their dates and positions, without your name or email address. Once looked at, every photo received is deleted from Dropbox, which keeps deleted files for a limited time. To have a published photo removed, contact me on GitHub.

> Ce site ne dépose aucun cookie et ne vous suit pas. Deux éléments sont chargés depuis d'autres serveurs, qui reçoivent votre adresse IP comme tout serveur web : la police Inter, depuis {rsms}, sur toutes les pages, et les fonds de carte des pages d'artistes et de la page Carte, depuis {openfreemap}. Le bouton « Me localiser » de la carte utilise votre position uniquement dans votre navigateur : le site ne l'envoie ni ne l'enregistre. Le serveur de cartes voit quelle zone est affichée, comme pour toute carte. Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. Pour envoyer des photos, vous quittez ce site pour une page de Dropbox, qui a ses propres règles de confidentialité et ses cookies, et peut demander votre nom et votre adresse e-mail. Je reçois vos photos, avec les informations qu'elles contiennent, ainsi que ce nom et cette adresse. Les photos que je choisis sont publiées avec leur date et leur position, sans votre nom ni votre adresse e-mail. Une fois regardée, chaque photo reçue est effacée de Dropbox, qui garde les fichiers effacés pendant un temps limité. Pour retirer une photo publiée, contactez-moi sur GitHub.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Visitors send photos through a Dropbox file request, opened from the app. This replaces Romu's wish of 2026-12-26 that visitors never see Dropbox | Romu — chat Claude 2026-12-28 ("here is the link for the dropbox file request for visitors") | 2026-12-28 | An upload screen with a relay: a service, an account and keys to maintain. A prepared email: photos and position travel apart, and Dropbox drops the email's text |
| 2 | Photos arrive in `/StreetGalleries/visitors`, which the import does not read. Romu crops the good ones and shares them to the inbox | Romu — chat Claude 2026-12-28 (the folder Romu chose for the request); `docs/dropbox-inbox-plan.md`, decision 2 | 2026-12-28 | One folder for everyone: a photo could be published without being processed first |
| 3 | The tips and the conditions show in a modal over the current screen, before the Dropbox page | Romu — chat Claude 2026-12-28 ("perhaps this could be a kind of modal") | 2026-12-28 | A page of its own: needs a place in the menu, and leaves the map during a route. A direct link to Dropbox: the tips and the conditions would come too late |
| 4 | No position asked in the app: it comes with the photo (Q1) | Romu — chat Claude 2026-12-28 ("ok with the mockups") | 2026-12-28 | "Find my location" and a pin, as in revision 3: the Dropbox page cannot receive them |
| 5 | Sending counts as agreeing, said in the modal and on the Dropbox page (Q5) | Romu — chat Claude 2026-12-28 ("ok with the mockups") | 2026-12-28 | A box to tick: leaves no trace, as the app sends nothing |
| 6 | Published photos keep only their date and position (Q3). Done outside this plan, before PR 1 | Romu — chat Claude 2026-12-28 | 2026-12-28 | Leaving it: a visitor's name or phone could be published without their knowing |
| 7 | The modal opens from the home screen, a photo and the route's card, not from the menu (Q4) | Romu — chat Claude 2026-12-28 ("ok with the mockups") | 2026-12-28 | A menu entry, with the hamburger menu up to about 900 px: changes the whole site's menu for one entry |
| 8 | The address enters the repo with PR 1 only | Repo convention — `AGENTS.md` (the repo is public) | 2026-12-28 | Writing it in this plan: anyone could send photos before the conditions are online |
| 9 | On a phone, a sheet rising from the bottom, as for the route's photos; from 768 px wide, a centred panel. The conditions and the button stay in view (Q4) | Romu — chat Claude 2026-12-28 ("ok with the mockups") | 2026-12-28 | Full screen on phones: looks like a page, and hides where closing leads |
| 10 | The texts that the mockup does not show: "Send new photos", without JavaScript, changelog, privacy (Q5) | PROPOSED (needs Romu) | 2026-12-28 | Leaving the privacy text as it is: it would say nothing of Dropbox |

## 6. Out of scope

- Uploading inside the app; a map or a GPS button in the modal; saying which work a photo is about.
- Showing credits in the gallery.
- Removing the hidden information of photos, new or already published: thread "Remove hidden photo information" (D6).
- "This work is gone" without a photo (route plan, phase 2).
- Any change to `gallery-ingest`, unless the test shows that the position or the date is lost (Q1).

## 7. PR breakdown

Two PRs, in this order, each merged by Romu.

**Before any code.**
- Romu: the test of Q1, and, if wanted, the two additions to the description (Q5).
- The thread "Remove hidden photo information": the import removes the hidden information of new photos (D6). PR 1 is not merged before it: a visitor's name or phone model could be published.

**PR 1 — The modal, from the home screen.**
Files: `src/lib/sheet.ts` (new: opening and closing, taken out of `src/lib/photo-sheet.ts`), `src/lib/photo-sheet.ts` (keeps the photo's content only), `src/components/SendPhotos.astro` (new: the modal, its styles, its script, and the address of the file request, in one constant), `src/components/HomePage.astro` (the button, the line without JavaScript, the modal), `src/i18n/ui.ts` (Q5, except "Send new photos"), `src/components/AboutPage.astro` (only if the month of the merge is not yet in its list, line 8), `scripts/check-send-photos.mjs` (new) and its step in `.github/workflows/pr-checks.yml`, `scripts/smoke-i18n.mjs`, `scripts/check-route.mjs` (reads the name of the history mark).
Two commits: first the shared closing code with no visible change, then the modal.
Behaviour:
- `sheet.ts` holds what `photo-sheet.ts` does today: one history step, marked, left by each of the ways to close; the rest of the screen made inert; the focus given back; taps ignored for 0.4 s after closing; a marked step with nothing open, reached by "forward" or a reload, left at once. One sheet is open at a time, for the whole page, so there is one state and one Escape listener. The mark in the history is renamed from `photoSheet` to `sheet`.
- What each sheet decides for itself: what counts as "outside", and whether a part of it scrolls. In the modal, the tips scroll when they do not fit; the screen behind does not move, by wheel or by finger, whether they fit or not. The photo sheet does not change.
- The buttons that open the modal carry one attribute, `data-send-photos`, and one listener on the document serves them, as in `src/lib/share-client.ts`. They are rendered hidden and shown by the script. On the home screen, a `noscript` line takes the button's place.
- Home screen: the button is outlined and sits right under the introduction. "Continue your route", white, stays below it when a route is kept.
- "Choose my photos" is a plain link, `target="_blank"` and `rel="noopener noreferrer"`. The modal stays open behind it. The app sends nothing and saves nothing.
- The modal has the role `dialog`, named by its title; the focus goes to "Close" on opening.
Check (`check-send-photos.mjs`, both locales, at 390 × 800, 375 × 667, 375 × 553, 800 × 375, 820 × 1180 and 1440 × 900): the conditions and the button are in view and nothing scrolls sideways; at 375 × 667 the whole modal shows; at 800 × 375, and at 375 × 553 if they do not fit, the tips scroll by wheel and by finger, and the screen behind stays where it was; the targets are at least 44 px high; the link has the address of the constant, which begins with `https://www.dropbox.com/request/`, opens a new page, and the modal is still open in the first one (the address is answered by the test itself: Dropbox is not contacted); each of the four ways to close gives back the focus and the history, so that one more "back" leaves the home screen; a double tap on "Close" and a repeated Escape go back only once; "forward" and a reload leave no empty step; with a route kept, both buttons show and work; without JavaScript, the line shows and the button does not.
Must not break: `check-route.mjs`, whose photo sheet uses the shared code; `check-pwa.mjs`.
After the merge, Romu sends one photo from the installed app on an iPhone, and looks at what the app shows on coming back.

**PR 2 — From a photo and the route.**
Files: `src/components/Detail.astro` (the button, after "Share" and its status), `src/components/Gallery.astro` and `src/components/PhotoPage.astro` (the modal, once per page), `src/components/MapPage.astro` (the modal, and the button on the route's card), `src/lib/sheet.ts` (the keys), `src/i18n/ui.ts` ("Send new photos"), `scripts/check-send-photos.mjs`, `scripts/check-photo-pages.mjs`, `scripts/check-route.mjs`, `scripts/smoke-i18n.mjs`.
Behaviour:
- On a photo, the button is outlined like "Share", and the row wraps when it is too narrow. "Share" and its status stay next to each other: `src/lib/share-client.ts` relies on it.
- On the route's card, it is a text link in the look of "All places", on the same line if it fits, so that the card grows as little as possible.
- Keys: the gallery listens to the release of a key (`src/components/Gallery.astro:419`), the sheet to its press. While a sheet is open, and for the release of the key that closed it, the releases of Escape and of the arrows do not reach the gallery.
- If the route ends while the visitor is on Dropbox (3 hours after its last step), its card is hidden: closing the modal then gives the focus to the map, not to a hidden button.
- The PR shows screenshots of the photo and of the card on a phone, in both languages: the mockup did not show them.
Check: `check-send-photos.mjs`, in the gallery's photo view: the button opens the modal; Escape closes the modal and leaves the photo open; the arrows do not change the photo behind; closing gives the focus back to the button; a second Escape then closes the photo, as today. On a photo's page: the modal opens and closes, the focus comes back to the button and the address does not change. `check-route.mjs`: during a route, opening then closing leaves the same step and the same route; the card still covers no numbered place when the route opens, phone held sideways included. The same with a route that ends while the modal is open: the focus goes to the map. `check-photo-pages.mjs`: "Share" works as before. Two of its checks look for `role="dialog"` anywhere in the page (`scripts/check-photo-pages.mjs:109`, `scripts/check-photo-pages.mjs:154`), where the modal now has one: they are narrowed to the photo's own element, which has no such role on its page and keeps it in the gallery.
Must not break: `check-map.mjs` and its limit of 50,000 bytes for the map page, compressed (29,654 today); `check-search.mjs`; `check-artist-pages.mjs`.

## 8. Verification

1. `npm run check-plans -- docs/visitor-upload-plan.md` → 0 errors (CI: `.github/workflows/pr-checks.yml`, plans job).
2. `npm run build` → exit 0 (CI: build job).
3. `node scripts/smoke-i18n.mjs` → pass, with the modal's texts added by PR 1 to the home page's lines of `EN_PAGES` and `FR_PAGES` (CI: smoke job).
4. `node scripts/check-route.mjs`, `node scripts/check-photo-pages.mjs`, `node scripts/check-map.mjs` and `node scripts/check-pwa.mjs` → pass (CI: smoke job).
5. `node scripts/check-send-photos.mjs` → pass. The script and its CI step are both added by PR 1.
6. Not enforced by CI: the test of Q1, and the sending from the installed app after PR 1.

## 9. Risks

- **The position is lost**: the main risk. Tested before any code (Q1); tips 2 and 3 from PR 1.
- **Visitors leave at the Dropbox page**, because it is another site, may ask for a name and an email address, or shows another language. Accepted for a first version; the number of photos received will tell.
- **Anyone with the address can send files**, and it is public. They count in Romu's Dropbox space, up to 2 GB each or more depending on the plan, and nothing limits their number. A full Dropbox would also stop Romu's own inbox. A password exists, but it would have to be shown in the app, so it stops nobody. Romu opens only image files. Romu gets an email each time and closes the request in Dropbox at once, without a PR. The import cannot read them.
- **Someone else's photo, or a face.** The conditions and tip 1 reduce it; Romu's look is the real filter. A published photo is removed on request.
- **The request is closed, deleted or replaced.** The app still shows its button, and the visitor finds a closed page. A deleted request cannot be reopened: a new address then needs a small PR. The address changed twice before the start: PR 1 takes the one open that day.
- **Personal data.** Names and email addresses stay in Dropbox and in its emails to Romu. The prerequisite of PR 1 removes a name written inside the photo (D6); one written in the file's name is looked at in the test (section 3).
- **The modal breaks the route's photo sheet**, as they share their closing code. `scripts/check-route.mjs` covers the sheet's four ways to close in CI.
- **The button is not noticed** on the home screen, as it is not in the menu. PR 2 puts it where a visitor thinks of it; the menu stays possible later.
- **Rollback.** Close the request, then revert PR 2 and PR 1.

## 10. Evidence log

```evidence
rg -n 'dropbox' -i src → 0
rg -n 'keydown|keyup' src → 7
rg -n 'pushState|popstate' src → 2
rg -n 'createPhotoSheet|photo-sheet-close' src → 7
rg -n 'class="share-button"' src → 1
rg -n 'type="file"|<form' src → 0
rg -n 'contact me on GitHub|contactez-moi sur GitHub' src/i18n/ui.ts → 3
rg -n '"about.privacy"' src/i18n/ui.ts → 2
rg -n 'StreetGalleries/visitors' .claude/skills → 0
```

Keys: of the 7 lines, two listeners can meet a sheet: `src/lib/photo-sheet.ts:100` and `src/components/Gallery.astro:419`. The others belong to the search field (`src/components/Gallery.astro:303`) and to the popups of the two maps. An open popup closes when a route opens (route plan, PR 3), and the artist page's map has no button for the modal.

The three "contact me on GitHub" lines: two are the home text (English and French), which PR 1 changes; the third is the About page's line on improving the site, which stays.
