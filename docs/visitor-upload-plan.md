# Implementation plan — Visitors send photos from the app

Revision 2 (2026-12-26): corrected after a separate review, before the PR was opened. The colour profile stays in the photo; the name travels inside the photo, so there is no text file beside it; a chosen photo also leaves the visitors' folder; the privacy text is given in full; more texts and more things to test on real phones.
Revision 1 (2026-12-26): first version, after Romu's go to start ("propose an upload feature from the pwa to dropbox. ideally, dropbox should never be involved from the end user pov").

## 1. Goal

A visitor sends a photo of a work or of lettering from a screen of the app. The photo arrives in a private Dropbox folder of Romu's. The visitor sees neither Dropbox's name nor its screens, needs no account, and their phone never contacts Dropbox. Nothing is published by itself: Romu picks, crops, and shares the good ones to the usual inbox, so the gallery keeps its quality and `gallery-ingest` keeps its process.

A small relay is needed between the app and Dropbox: the site is static files, and a Dropbox key placed in the app could be read by anyone.

The path of a photo:

1. App: the visitor chooses or takes a photo, checks its place on a small map, agrees to publication, sends.
2. Relay (a function at Cloudflare, free plan): checks the request, then writes to Dropbox with a key only it holds.
3. Dropbox: the photo waits in a visitors' folder, one file per photo. The date, the position and the name are inside the photo; the work it concerns, if any, is in the file's name.
4. Romu, on the iPhone: saves a good photo, crops it, shares it to `/StreetGalleries/inbox`. Once looked at, each photo is deleted from the visitors' folder, chosen or not.
5. `gallery-ingest` as today.

Acceptance criteria (each tagged with the step of section 7 that delivers it):

- [1] The relay writes to one Dropbox folder and has no permission to read a file's content, nor to reach another folder. Its keys are not in the repo.
- [1] The relay refuses: no valid anti-robot check, no agreement, a file that is not a JPEG, a file over 25 MB, and any photo when 100 are already waiting.
- [2] A JPEG sent from the screen arrives with the same image data and colour profile, and with only this information inside: shooting date and time, orientation, position, and the name if one was given. Without a position or the agreement, "Send" is disabled and a line says why.
- [2] The screen opened from an iPhone and an Android phone completes a real sending, both with a photo from the library and one taken on the spot.
- [2] During a sending, the browser makes no request to a Dropbox host.
- [2] When a sending fails, the photo and the fields stay, and "Send" can be pressed again; a photo already received is not stored twice.
- [3] The screen is reached from the menu, from a photo's page and from each step of the route.
- [2] The privacy text says what is sent, to whom, and for how long. It ships with the screen, before anything links to it.
- [3] `gallery-ingest` still reads `/StreetGalleries/inbox` only.

## 2. Baseline

Verified against main @ e0df0d6 on 2026-12-26.

## 3. Current state

- Nothing in the site sends data: no file input and no form (Evidence log).
- The site is built and published to GitHub Pages on each push to `main` (`.github/workflows/deploy.yml:23`). It has no server part.
- The home text asks visitors to contact Romu on GitHub to share photos (`src/i18n/ui.ts:10`, `src/i18n/ui.ts:164`).
- The privacy text says the site sets no cookies, names two outside servers, and says that "Find my location" never sends the position (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:126`; French: `src/i18n/ui.ts:180`, `src/i18n/ui.ts:280`).
- `gallery-ingest` reads one Dropbox folder and never opens another (`.claude/skills/gallery-ingest/SKILL.md:13`). The place and the map position of an entry come from the position inside the photo; without it, the script writes `0, 0` (`scripts/add-items.mjs:282`, `scripts/add-items.mjs:284`). So the position must be inside the photo, not only beside it.
- The published image keeps the information of its source photo (`scripts/add-items.mjs:30`), so what a visitor's photo carries can end up public.
- `gallery-ingest` flags a photo already published when the time is the same and the position is within about 1 m (`scripts/check-originals.mjs:51`). The script reads a shooting date only with its time (`scripts/add-items.mjs:129`).
- Most published photos carry a colour profile (Display P3): 53 of 64 street art photos from May to September 2026, counted by the reviewer with ImageMagick. Without it, the colours change.
- The map code can be reused: `loadMapLibre` (`src/lib/map-loader.ts:43`). The position request of the map screen is tied to its pins (`src/lib/near-me-client.ts:147`), so the new screen makes its own.
- The route's card has its row of controls (`src/components/MapPage.astro:216`), a photo's page its row of actions (`src/components/Detail.astro:179`).
- An entry has no field for who took the photo: `rg -n "credit|photographer" src/content.config.ts` → 0.
- CI tests repo scripts without installing packages (`.github/workflows/pr-checks.yml`, plans job), so the relay's tests use Node only.

What outside sources say, read on 2026-12-26 unless noted:

- Dropbox: an app of type "App folder" reaches only its own folder, inside "Apps"; its long-lived key stays valid until it is revoked (https://docs.dropboxapi.com/dropbox-api/docs/oauth). An app not yet approved by Dropbox accepts up to 50 linked accounts without a request (https://docs.dropboxapi.com/dropbox-api/docs/developer-resources/developer-guide); this one links one.
- Cloudflare Workers, free plan: 100,000 requests a day, 10 ms of computing per request, waiting for the network not counted, 128 MB of memory, 100 MB per request (https://developers.cloudflare.com/workers/platform/limits/). Secrets are set in its dashboard and cannot be read back (https://developers.cloudflare.com/workers/configuration/secrets/). It can deploy from one folder of a GitHub repo (https://developers.cloudflare.com/workers/ci-cd/builds/configuration/).
- Cloudflare Turnstile, the anti-robot check: free, works on a site hosted elsewhere, its result is valid once and for 5 minutes and has to be checked by a server (https://developers.cloudflare.com/turnstile/get-started/). It receives the visitor's IP address and browser details, which Cloudflare also uses to improve it (https://www.cloudflare.com/turnstile-privacy-policy/).
- iPhone: a photo taken during the sending loses its position; from the library, sharing it is the visitor's choice (https://bugs.webkit.org/show_bug.cgi?id=257534, https://bugs.webkit.org/show_bug.cgi?id=207088).
- Android: one source says the position is removed from every photo chosen in a browser, and advises asking for it separately (https://www.weblineglobal.com/blog/android-exif-data-stripping-web-upload-fix/).

UNVERIFIED, each with the step that checks it:

- That an iPhone hands over a JPEG, not a HEIC, when the screen accepts JPEG only. Step 2, on Romu's iPhone. A 2022 comment on WebKit bug 207088 says that this conversion lost the shooting date: the screen then asks for it.
- That one button offers both the library and the camera on Android; if not, the screen has two buttons. Step 2.
- That the name inside the photo survives the crop and the sharing from the iPhone. Step 2. If not, Romu matches credits by hand, by date and place.
- That the closing setting takes effect at once and survives the next deployment of the relay. Step 1.
- That a 25 MB photo stays within the 10 ms of computing. Step 1, on the deployed relay.
- That Dropbox's permissions `files.content.write` and `files.metadata.read` are enough to write a file and count the waiting ones. Step 1, first real call.
- That Turnstile sets no cookie in the chosen mode. Step 2, in the browser's storage. If it does, the privacy text says so.
- That a photo saved from Dropbox, cropped and shared from the iPhone keeps its position. Verified for Romu's own photos (`docs/dropbox-inbox-plan.md`, section 3), not for one that went through Dropbox first. Step 2.

## 4. Open questions

Romu answers these before the work starts. Mockup of the screen: `upload/send-photo-screen.png` in the project's files.

- **Q1. The relay at Cloudflare.** It needs a free Cloudflare account in Romu's name, and about 20 minutes of setup (section 7, step 1). `PROPOSED (needs Romu)`: yes. Without a relay, the only way is Dropbox's own file request page, which visitors would see.
- **Q2. The folder.** With the safest type of key, Dropbox decides where the folder is: `/Apps/<app name>/`, not beside `/StreetGalleries/inbox` as said earlier. `PROPOSED (needs Romu)`: accept that place, app name "Street Galleries Visitors". The other type of key opens Romu's whole Dropbox to the relay.
- **Q3. What the visitor gives.** `PROPOSED (needs Romu)`: the photo, its place on the map, a required agreement, and an optional name. The name is written inside the photo, so it stays with it once cropped and published, where anyone can read it with the right tool. Showing credits in the gallery waits until photos arrive, as Romu said on 2026-12-25. Asking for it now avoids having to find the first senders again, as nothing else would identify them.
- **Q4. Which photos.** `PROPOSED (needs Romu)`: street art and fonts, new places as well as works already in the gallery; one photo per sending, then "Send another photo".
- **Q5. Limits.** `PROPOSED (needs Romu)`: 25 MB per photo and 100 photos waiting, so at most 2.5 GB in Dropbox. Beyond, "Choose or take a photo" is disabled with the reason.
- **Q6. The texts below.**

| Where | EN | FR |
|---|---|---|
| Menu, title | Send a photo | Envoyer une photo |
| Route card, photo page (street art and fonts) | Send a new photo | Envoyer une nouvelle photo |
| Intro | Seen a work or some lettering that is missing here, or that has changed? Send your photo. | Une œuvre ou un lettrage manque ici, ou a changé ? Envoyez votre photo. |
| Advice | Take it straight on, with the whole work in the frame and nobody recognisable. | Prenez-la bien en face, avec l'œuvre entière et personne de reconnaissable. |
| Choice | Choose or take a photo / Choose another photo | Choisir ou prendre une photo / Choisir une autre photo |
| Under it | Romu looks at every photo before it appears in the gallery. Not all of them are published. | Romu regarde chaque photo avant qu'elle n'apparaisse dans la galerie. Toutes ne sont pas publiées. |
| Map | Where is it? Move the map under the pin. | Où est-ce ? Déplacez la carte sous le repère. |
| Name of the map, for screen readers | Place of the photo | Lieu de la photo |
| Position refused or not found | Location not available (existing). Move the map instead. | Position indisponible (existing). Déplacez plutôt la carte. |
| Map not loaded | The map could not be loaded. Try again. | La carte n'a pas pu être chargée. Réessayez. |
| Date and time, only when the photo has none | When was it taken? | Quand a-t-elle été prise ? |
| Name | Your name, if you want to be credited | Votre nom, si vous voulez être crédité |
| Agreement | I took this photo and I agree to its publication on Street Galleries, with its date and position. | J'ai pris cette photo et j'accepte sa publication sur Street Galleries, avec sa date et sa position. |
| Button, then during the sending | Send / Sending… | Envoyer / Envoi… |
| Why "Send" is disabled | Show where the photo was taken. / Tick the box to agree to the publication. | Indiquez où la photo a été prise. / Cochez la case pour accepter la publication. |
| Robot check failed | The robot check did not work. Try again. | Le contrôle anti-robots n'a pas fonctionné. Réessayez. |
| Sent | Thank you! Your photo has been sent. If it is chosen, it will appear in the gallery. | Merci ! Votre photo a été envoyée. Si elle est choisie, elle apparaîtra dans la galerie. |
| After it | Send another photo / Back to the map | Envoyer une autre photo / Retour à la carte |
| Failure | The photo could not be sent. Try again. | La photo n'a pas pu être envoyée. Réessayez. |
| Wrong file | This file cannot be sent: choose a JPEG photo of at most 25 MB. | Ce fichier ne peut pas être envoyé : choisissez une photo JPEG de 25 Mo au plus. |
| Closed, or relay not reachable | Photos cannot be sent at the moment. | L'envoi de photos est fermé pour le moment. |
| Full | Many photos are waiting to be looked at. Come back in a few days. | Beaucoup de photos attendent d'être regardées. Revenez dans quelques jours. |
| Home, last sentences | To share your own font or street art photos here, use “Send a photo”. | Pour partager ici vos propres photos de typographie ou de street art, utilisez « Envoyer une photo ». |
| Privacy | The full paragraph is below | |
| Changelog | You can send your own photos from the app | Vous pouvez envoyer vos photos depuis l'application |

The About page's privacy paragraph, in full, with the changes in place:

> This site sets no cookies and does not track you. Three things are loaded from other servers, which receive your IP address as any web server does: the Inter font, from {rsms}, on every page; the map tiles on artist pages, on the map page and on the “Send a photo” screen, from {openfreemap}; and the robot check on the “Send a photo” screen, from Cloudflare, which also receives details about your browser. On the map page, the “Find my location” button uses your position only in your browser: the site never sends or stores it. The map server sees which area is displayed, as with any map. The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. When you send a photo, it goes through a relay at Cloudflare to a private folder of Romu's, stored by Dropbox, with the date, the position shown under the pin and the name you gave. The site keeps no other copy. The photo is deleted from that folder once Romu has looked at it. If it is chosen, it is published with its date, its position and your name. To have it removed, contact me on GitHub.

> Ce site ne dépose aucun cookie et ne vous suit pas. Trois éléments sont chargés depuis d'autres serveurs, qui reçoivent votre adresse IP comme tout serveur web : la police Inter, depuis {rsms}, sur toutes les pages ; les fonds de carte des pages d'artistes, de la page Carte et de l'écran « Envoyer une photo », depuis {openfreemap} ; et le contrôle anti-robots de l'écran « Envoyer une photo », depuis Cloudflare, qui reçoit aussi des détails sur votre navigateur. Sur la page Carte, le bouton « Me localiser » utilise votre position uniquement dans votre navigateur : le site ne l'envoie ni ne l'enregistre. Le serveur de cartes voit quelle zone est affichée, comme pour toute carte. Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. Quand vous envoyez une photo, elle passe par un relais chez Cloudflare et arrive dans un dossier privé de Romu, stocké par Dropbox, avec la date, la position sous le repère et le nom donné. Le site n'en garde pas d'autre copie. La photo est effacée de ce dossier une fois que Romu l'a regardée. Si elle est choisie, elle est publiée avec sa date, sa position et votre nom. Pour la retirer, contactez-moi sur GitHub.

It names Dropbox, because visitors should know who stores their photo. It is the only place where they can read that name.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Photos go from the app to Dropbox, and the visitor's journey never involves Dropbox | Romu — chat Claude 2026-12-26 ("ideally, dropbox should never be involved from the end user pov") | 2026-12-26 | A link to a Dropbox file request, proposed earlier as a first version: it opens Dropbox's page |
| 2 | Visitors' photos can be published | Romu — chat Claude 2026-12-25 (yes to publishing them, to collect more street art) | 2026-12-25 | Using them only as tips on where to go |
| 3 | They arrive in a folder of their own, which `gallery-ingest` does not read (already decided: `docs/dropbox-inbox-plan.md`, decision 2). Its place is Q2. Romu crops the good ones and shares them to the inbox | PROPOSED (needs Romu) | 2026-12-26 | Straight to the inbox: uncropped photos would reach the approval table |
| 4 | A relay on Cloudflare Workers, its code in `relay/` of this repo, no package (Q1) | PROPOSED (needs Romu) | 2026-12-26 | A one-time Dropbox upload link given to the phone: it would contact Dropbox, and nothing would check the file before it is stored |
| 5 | The key is of type "App folder", with permission to write files and list names, not to read contents (Q2) | PROPOSED (needs Romu) | 2026-12-26 | Full access: a leak of the key would open Romu's whole Dropbox |
| 6 | Turnstile checks each sending. No IP address is stored (Q1) | PROPOSED (needs Romu) | 2026-12-26 | A hidden field only: does not stop a script written for this site. A limit per IP address: phones on one network share addresses |
| 7 | The visitor confirms the place on a map: it opens on the photo's position if there is one, else on the work the visitor came from, else on the whole map, where "Send" waits for a move or "Find my location" (Q3) | PROPOSED (needs Romu) | 2026-12-26 | Refusing photos without a position, as first thought: phones remove it on the way (section 3), so it would refuse many good ones |
| 8 | Before sending, the app replaces the information inside the photo with: date and time, orientation, position, name if given. The image data and its colour profile are not touched (Q3) | PROPOSED (needs Romu) | 2026-12-26 | A text file beside the photo: lost when Romu crops and shares the photo, and a second file to delete each time. Compressing the image again: loses quality |
| 9 | JPEG only (Q5) | PROPOSED (needs Romu) | 2026-12-26 | HEIC and PNG: the information inside is stored differently, for a case to be measured first (step 2) |
| 10 | At most 25 MB per photo and 100 photos waiting. A setting of the relay closes the sending without a PR (Q5) | PROPOSED (needs Romu) | 2026-12-26 | No limit: a flood would fill Romu's Dropbox |
| 11 | Name optional, agreement required (Q3) | PROPOSED (needs Romu) | 2026-12-26 | An email address: more personal data to protect |

## 6. Out of scope

- Showing who took a photo in the gallery.
- "This work is gone" without a photo (route plan, phase 2). The relay could carry it later.
- Sharing from the phone's Photos app to Street Galleries: iPhones do not offer it (https://bugs.webkit.org/show_bug.cgi?id=194593).
- Several photos in one sending; sending later when there is no network.
- Any change to `gallery-ingest` or `scripts/add-items.mjs`.
- Telling the visitor whether the photo was chosen.

## 7. PR breakdown

Outline only: every step depends on section 4, so files and checks are detailed in revision 2, once Romu has answered (`AGENTS.md` rule 2).

**Step 1 — The relay.** `relay/` (new: the function and its settings), its tests in `test:scripts` with Dropbox and Turnstile replaced by stubs. Two addresses: "open, closed or full", and "send". It checks the origin, the size, the anti-robot result, the agreement, the first bytes of the file and the number of photos waiting, then writes the photo. The file's name is made of the day, a random code of the sending and, if the visitor came from a work, its id, each checked for its form. A second try carries the same code, so the relay answers "sent" if the photo is already there. No visitor sees any change.
Then Romu, once, from a computer: creates the Cloudflare account and connects it to `relay/`; creates the Dropbox app and allows it once on Romu's account, which gives the long-lasting key (the short one stops after some hours); creates the Turnstile widget; pastes the keys into Cloudflare's dashboard, following a page of instructions. No key goes through a chat, a commit or a PR. A test sending is made that day and the next, to see that the key lasts.

**Step 2 — The screen.** The page in both languages, linked from nowhere and marked not to be indexed; reading and rewriting the photo's information, with its unit tests; a browser check in CI with a stub relay; the texts and the privacy paragraph. Each try asks for a new anti-robot result, which is valid once. Then real sendings by Romu from an iPhone and an Android phone, and one photo followed up to the approval table of `gallery-ingest`.

**Step 3 — Opening it.** Menu, photo page, route card, home text, changelog. The links from a photo page and the route carry the work's id, so the map opens on it and the file's name says which work it is.

## 8. Verification

1. `npm run check-plans -- docs/visitor-upload-plan.md` → 0 errors (CI: `.github/workflows/pr-checks.yml`, plans job).
2. `npm run test:scripts` → all pass, the relay's tests included from step 1 (CI: plans job).
3. `npm run build` → exit 0 (CI: build job).
4. From step 2, the screen's browser check → pass (CI: smoke job, line added by step 2).
5. Not enforced by CI: the real sendings of step 2, and the relay once deployed.

## 9. Risks

- **Spam or shocking photos.** Turnstile, the limit of 100 and the closing setting, active from step 1. Nothing is published without Romu. A person sending by hand still gets through.
- **The limit of 100 is reached on purpose.** Sending then closes for everyone until Romu empties the folder. Accepted: it protects the Dropbox space. Two sendings at the same moment can pass it by a few.
- **Romu does not notice new photos.** UNVERIFIED: whether Dropbox notifies for a file written by an app. To see in step 2; if not, a weekly reminder in this project.
- **A photo of someone else's, or with a face.** The agreement and the advice reduce it; Romu's look is the real filter. A published photo is removed on request.
- **A sender who bypasses the app** can leave other information inside the photo, since the relay does not rewrite it. Romu's crop does not remove it. Accepted: it is the sender's own information.
- **The relay or its free plan changes or stops.** The screen shows "Photos cannot be sent at the moment"; the rest of the site does not depend on it.
- **A key leaks.** It gives writing to one folder, and possibly deleting the photos waiting there (UNVERIFIED). Romu revokes it in Dropbox and creates another.
- **The same photo sent twice by a visitor** is not flagged as already published when the pin was placed differently. Romu sees it when looking at the photos.
- **A wrong position.** The visitor confirms it, and Romu sees the town in the approval table.
- **Rollback.** Close the sending with the relay's setting, in Cloudflare's dashboard, without a PR; then revert step 3.

## 10. Evidence log

```evidence
rg -n 'type="file"|<form' src → 0
rg -n 'FormData|method: "POST"|sendBeacon' src → 0
rg -n 'credit|photographer' src/content.config.ts → 0
rg -n 'contact me on GitHub|contactez-moi sur GitHub' src/i18n/ui.ts → 3
rg -n 'never sends or stores' src/i18n/ui.ts → 2
rg -n 'geolocation' src/lib → 3
rg -il 'cloudflare|turnstile' src scripts .github → 0
```

The three "contact me on GitHub" lines: two are the home text (English and French), which step 3 changes; the third is the About page's line on improving the site, which stays. The French About line says "me contacter" and is not in this count.
