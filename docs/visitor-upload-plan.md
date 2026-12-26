# Implementation plan — Visitors send photos from the app

Revision 1 (2026-12-26): first version, after Romu's go to start ("propose an upload feature from the pwa to dropbox. ideally, dropbox should never be involved from the end user pov").

## 1. Goal

A visitor sends a photo of a work or of lettering from a screen of the app. The photo arrives in a private Dropbox folder of Romu's. The visitor sees neither Dropbox's name nor its screens, needs no account, and their phone never contacts Dropbox. Nothing is published by itself: Romu picks, crops, and shares the good ones to the usual inbox, so the gallery keeps its quality and `gallery-ingest` keeps its process.

A small relay is needed between the app and Dropbox: the site is static files, and a Dropbox key placed in the app could be read by anyone.

The path of a photo:

1. App: the visitor chooses or takes a photo, checks its place on a small map, agrees to publication, sends.
2. Relay (a function at Cloudflare, free plan): checks the request, then writes to Dropbox with a key only it holds.
3. Dropbox: the photo waits in a visitors' folder, with a small text file beside it (name, agreement, work concerned).
4. Romu, on the iPhone: saves a good photo, crops it, shares it to `/StreetGalleries/inbox`, and deletes the rest.
5. `gallery-ingest` as today.

Acceptance criteria (each tagged with the step of section 7 that delivers it):

- [1] The relay writes to one Dropbox folder and has no permission to read a file's content, nor to reach any other folder. Its keys are not in the repo.
- [1] The relay refuses: no valid anti-robot check, no agreement, no position, a file that is not a JPEG, a file over 25 MB, and any photo when 100 are already waiting.
- [2] A JPEG sent from the screen arrives with the same image data, and with only three kinds of information inside: shooting date, orientation, position.
- [2] The screen opened from an iPhone and an Android phone completes a real sending, both with a photo from the library and one taken on the spot.
- [2] During a sending, the browser makes no request to a Dropbox host.
- [2] When a sending fails, the photo and the fields stay, and "Send" can be pressed again.
- [3] The screen is reached from the menu, from a photo's page and from each step of the route. The privacy text says what is sent, to whom, and for how long.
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

- That an iPhone hands over a JPEG, not a HEIC, when the screen accepts JPEG only. Step 2, on Romu's iPhone.
- That a 25 MB photo stays within the 10 ms of computing. Step 1, on the deployed relay.
- That Dropbox's permissions `files.content.write` and `files.metadata.read` are enough to write a file and count the waiting ones. Step 1, first real call.
- That Turnstile sets no cookie in the chosen mode. Step 2, in the browser's storage. If it does, the privacy text says so.
- That a photo saved from Dropbox, cropped and shared from the iPhone keeps its position. Verified for Romu's own photos (`docs/dropbox-inbox-plan.md`, section 3), not for one that went through Dropbox first. Step 2.

## 4. Open questions

Romu answers these before the work starts. Mockup of the screen: `upload/send-photo-screen.png` in the project's files.

- **Q1. The relay at Cloudflare.** It needs a free Cloudflare account in Romu's name, and about 20 minutes of setup (section 7, step 1). `PROPOSED (needs Romu)`: yes. Without a relay, the only way is Dropbox's own file request page, which visitors would see.
- **Q2. The folder.** With the safest type of key, Dropbox decides where the folder is: `/Apps/<app name>/`, not beside `/StreetGalleries/inbox` as said earlier. `PROPOSED (needs Romu)`: accept that place, app name "Street Galleries Visitors". The other type of key opens Romu's whole Dropbox to the relay.
- **Q3. What the visitor gives.** `PROPOSED (needs Romu)`: the photo, its place on the map, a required agreement, and an optional name. The name is only kept in Dropbox: showing credits in the gallery waits until photos arrive, as Romu said on 2026-12-25. Asking for it now avoids having to find the first senders again.
- **Q4. Which photos.** `PROPOSED (needs Romu)`: street art and fonts, new places as well as works already in the gallery; one photo per sending, then "Send another photo".
- **Q5. Limits.** `PROPOSED (needs Romu)`: 25 MB per photo and 100 photos waiting, so at most 2.5 GB in Dropbox. Beyond, "Choose or take a photo" is disabled with the reason.
- **Q6. The texts below.**

| Where | EN | FR |
|---|---|---|
| Menu, title, photo page | Send a photo | Envoyer une photo |
| Route card, photo page of a work | Send a new photo | Envoyer une nouvelle photo |
| Intro | Seen a work or some lettering that is missing here, or that has changed? Send your photo. | Une œuvre ou un lettrage manque ici, ou a changé ? Envoyez votre photo. |
| Advice | Take it straight on, with the whole work in the frame and nobody recognisable. | Prenez-la bien en face, avec l'œuvre entière et personne de reconnaissable. |
| Choice | Choose or take a photo / Choose another photo | Choisir ou prendre une photo / Choisir une autre photo |
| Under it | Romu looks at every photo before it appears in the gallery. Not all of them are published. | Romu regarde chaque photo avant qu'elle n'apparaisse dans la galerie. Toutes ne sont pas publiées. |
| Map | Where is it? Move the map under the pin. | Où est-ce ? Déplacez la carte sous le repère. |
| Date, only when the photo has none | When was it taken? | Quand a-t-elle été prise ? |
| Name | Your name, if you want to be credited | Votre nom, si vous voulez être crédité |
| Agreement | I took this photo and I agree to its publication on Street Galleries, with the work's position. | J'ai pris cette photo et j'accepte sa publication sur Street Galleries, avec la position de l'œuvre. |
| Button, then during the sending | Send / Sending… | Envoyer / Envoi… |
| Sent | Thank you! Your photo has been sent. If it is chosen, it will appear in the gallery. | Merci ! Votre photo a été envoyée. Si elle est choisie, elle apparaîtra dans la galerie. |
| After it | Send another photo / Back to the map | Envoyer une autre photo / Retour à la carte |
| Failure | The photo could not be sent. Try again. | La photo n'a pas pu être envoyée. Réessayez. |
| Wrong file | This file cannot be sent: choose a JPEG photo of at most 25 MB. | Ce fichier ne peut pas être envoyé : choisissez une photo JPEG de 25 Mo au plus. |
| Closed or full | Photos cannot be sent at the moment. | L'envoi de photos est fermé pour le moment. |
| Home, last sentences | To share your own font or street art photos here, use “Send a photo”. | Pour partager ici vos propres photos de typographie ou de street art, utilisez « Envoyer une photo ». |
| Privacy | When you send a photo, it goes to a private folder of Romu's, stored by Dropbox, through a relay run by Cloudflare, with its date, the position you chose and the name you gave. Cloudflare also receives your IP address and browser details to block robots. A photo that is not published is deleted once looked at. To have a published photo removed, contact me on GitHub. | Quand vous envoyez une photo, elle arrive dans un dossier privé de Romu, stocké par Dropbox, à travers un relais de Cloudflare, avec sa date, la position choisie et le nom donné. Cloudflare reçoit aussi votre adresse IP et des détails sur votre navigateur, pour bloquer les robots. Une photo non publiée est effacée une fois regardée. Pour retirer une photo publiée, contactez-moi sur GitHub. |
| Changelog | You can send your own photos from the app | Vous pouvez envoyer vos photos depuis l'application |

The privacy text names Dropbox: visitors have a right to know who stores their photo. It is the only place where they can read that name.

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
| 8 | Before sending, the app replaces the information inside the photo with three kinds: date, orientation, position. The image data is not touched (Q3) | PROPOSED (needs Romu) | 2026-12-26 | Sending the position only in the text file: lost when Romu crops and shares the photo. Compressing the image again: loses quality |
| 9 | JPEG only (Q5) | PROPOSED (needs Romu) | 2026-12-26 | HEIC and PNG: the information inside is stored differently, for a case to be measured first (step 2) |
| 10 | At most 25 MB per photo and 100 photos waiting. A setting of the relay closes the sending without a deployment (Q5) | PROPOSED (needs Romu) | 2026-12-26 | No limit: a flood would fill Romu's Dropbox |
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

**Step 1 — The relay.** `relay/` (new: the function and its settings), its tests in `test:scripts` with Dropbox and Turnstile replaced by stubs. Two addresses: "open, closed or full", and "send". It checks the origin, the size, the anti-robot result, the fields, the first bytes of the file and the number of photos waiting, then writes the text file, then the photo: so no photo is stored without its agreement. Names are made by the relay (`2026-12-27-<random>.jpg` and `.json`), never taken from the visitor. No visitor sees any change.
Then Romu, once, from a computer: creates the Cloudflare account and connects it to `relay/`; creates the Dropbox app; creates the Turnstile widget; pastes the keys into Cloudflare's dashboard, following a page of instructions. No key goes through a chat, a commit or a PR.

**Step 2 — The screen.** The page in both languages, linked from nowhere and marked not to be indexed; reading and rewriting the photo's information, with its unit tests; a browser check in CI with a stub relay. Then real sendings by Romu from an iPhone and an Android phone, and one photo followed up to the approval table of `gallery-ingest`.

**Step 3 — Opening it.** Menu, photo page, route card, home text, privacy, changelog. The links from a photo page and the route carry the work's id, so the map opens on it and the text file names it.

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
- **A key leaks.** It gives writing to one folder. Romu revokes it in Dropbox and creates another.
- **A wrong position.** The visitor confirms it, and Romu sees the town in the approval table.
- **Rollback.** Close the sending with the relay's setting, at once and without a deployment; then revert step 3.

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
