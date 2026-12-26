# Implementation plan — Visitors send photos from the app, by email

Revision 4 (2026-12-26): corrected after a separate review. Romu will test an email alias that redirects straight to Dropbox, with no mailbox in between: the plan now says what each result of that test changes (Q2). The credit line is gone from the email; no code starts before the test.
Revision 3 (2026-12-26): rewritten. Romu chose the email version, to keep the system as simple as possible: the app prepares an email, the visitor attaches the photo and sends it, and the email is redirected to Dropbox. The relay at Cloudflare of revisions 1 and 2 is dropped.
Revision 2 (2026-12-26): upload screen with a relay, corrected after a separate review.
Revision 1 (2026-12-26): first version.

## 1. Goal

A visitor sends a photo of a work or of lettering, starting from a screen of the app, with their own mail app. They need no new account and never meet Dropbox. The site stays static: nothing new to run, and no key to protect. Nothing is published by itself: Romu picks, crops, and shares the good photos to the usual inbox.

The path of a photo:

1. App, "Send a photo": the visitor presses "Find my location", and moves the map if the photo was taken elsewhere. A position found by GPS says where the phone is now, not where the photo was taken (Romu, 2026-12-26), so the pin can always be moved.
2. "Write the email" opens the mail app on a message already addressed, with the position and the agreement. The visitor attaches the photo and sends.
3. The address redirects the email to Dropbox, which saves the photo in its "Email Attachments" folder, and sends a copy to Romu (Q2).
4. Romu crops a good photo and shares it to `/StreetGalleries/inbox`.
5. `gallery-ingest` as today. If the photo has lost its position on the way, Romu copies the line of the email into the approval answer.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] In the approval step, `gallery-ingest` accepts a position and a shooting date given by Romu, and the entry gets its pin on the map, its town and its date from them.
- [PR 2] From the screen, one tap opens a message with the address, the subject, the position shown under the pin, the agreement and the lines to fill in, in the language of the app.
- [PR 2] The site sends the position nowhere: it is only in the message, which the visitor sends.
- [PR 2] Without a mail app, the address and the text can be copied.
- [PR 2] The privacy text says who receives and stores the photo and the email address.
- [PR 3] The screen is reached from the menu, from a photo's page and from each step of the route.

## 2. Baseline

Verified against main @ e0df0d6 on 2026-12-26.

## 3. Current state

- Nothing in the site sends data, and no page has a mail link (Evidence log).
- The home text asks visitors to contact Romu on GitHub to share photos (`src/i18n/ui.ts:10`, `src/i18n/ui.ts:164`).
- The privacy text says that "Find my location" never sends the position (`src/i18n/ui.ts:26`, `src/i18n/ui.ts:180`). With an email written on the phone, this stays true of the site.
- `gallery-ingest` reads one Dropbox folder and never opens another (`.claude/skills/gallery-ingest/SKILL.md:13`), so forwarded photos cannot be published by accident.
- A photo without a position gets `place?` in the approval table, where Romu gives a town only (`.claude/skills/gallery-ingest/SKILL.md:119`, `.claude/skills/gallery-ingest/SKILL.md:132`). Its entry keeps `geo: "0, 0"` (`.claude/skills/gallery-ingest/SKILL.md:280`), so it has no pin on the map. A missing date becomes the day of the import (`scripts/add-items.mjs:242`).
- The map code can be reused: `loadMapLibre` (`src/lib/map-loader.ts:43`). The position request of the map screen is tied to its pins (`src/lib/near-me-client.ts:147`), so the new screen makes its own.
- The route's card has its row of controls (`src/components/MapPage.astro:216`), a photo's page its row of actions (`src/components/Detail.astro:179`).
- An entry has no field for who took the photo: `rg -n "credit|photographer" src/content.config.ts` → 0.

What outside sources say, read on 2026-12-26:

- "Email to Dropbox" needs a paid Dropbox plan. It gives a private address; the attachments of an email sent to it, 20 MB in total, are saved in the "Email Attachments" folder. Anyone who knows that address can send files to it, and photos embedded in the message instead of attached are not supported (https://help.dropbox.com/create-upload/email-files-to-dropbox).
- iPhone: a Dropbox user reports that photos sent from the iPhone's Mail are embedded in the message and not saved, and Dropbox's staff answer that this is not supported (https://dropboxforum.com/discussions/101001019/email-to-dropbox-iphone-embedded-images/745316, read by the reviewer; its date is unclear).
- Android: its photo picker removes the position (https://www.androidauthority.com/android-photo-picker-location-3683074/, read by the reviewer). So for many Android photos, the position written in the email is the only one.
- That address keeps only the attachments. The text of the email is lost, and Gmail's forwarding cannot be set up to it, because Gmail first sends a confirmation message that nobody can read there. A script inside Gmail works around it, says one user (https://community.dropbox.com/en/discussion/611820/how-can-i-forward-emails-with-attachments-from-gmail-to-dropbox).
- iCloud Mail forwards everything, or some messages with a rule, and keeps a copy by default (https://support.apple.com/guide/icloud-iphone/automatically-forward-email-mm6b1a3960/icloud). The page mentions no confirmation message.
- iPhone's Mail keeps the photo's position when it is sent in "Actual Size"; the smaller sizes remove it. Other mail apps vary (https://getphotofind.com/when-does-email-strip-photo-location/, which reports no test of its own).
- A mail link can fill in the address, the subject and the text, on iPhone too, but the documentation gives no way to attach a file (https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MailLinks/MailLinks.html).

UNVERIFIED, on an iPhone and an Android phone. The first two are tested by Romu before any code, the last two with PR 2:

- That a photo sent to the alias reaches Dropbox, at full size, with its date and position.
- That the email's text reaches Dropbox (the source above says it does not).
- That the installed app opens the mail app, and comes back afterwards.
- That a photo without a date, saved and cropped on the iPhone, does not receive the date of that day.

## 4. Open questions

Mockup of the screen: `upload/send-photo-email.png` in the project's files.

- **Q1. The public address.** It will be readable on the site and in this public repo, so it will receive spam. `PROPOSED (needs Romu)`: an address made for this, not Romu's own.
- **Q2. The redirection.** Romu tests an alias that redirects straight to Dropbox, without a mailbox (2026-12-26). It needs a paid Dropbox plan. What the result changes:

| Result of the test | Consequence |
|---|---|
| The photo arrives with its position, the email's text does not | The position and the agreement written in the email are lost, and photos that lose their position on the way cannot be placed. `PROPOSED (needs Romu)`: the alias redirects to two addresses, Dropbox and Romu's usual one. Still no mailbox to create, and each email remains readable |
| Photos sent from an iPhone do not arrive | Dropbox cannot be the way in. The alias redirects to Romu's usual address only, and Romu saves the photos from there |
| Photo and text both arrive | The alias to Dropbox alone is enough |

  Spam sent to the alias also reaches Dropbox, if it has attachments.
- **Q3. Which photos.** `PROPOSED (needs Romu)`: street art and fonts, new places as well as works already in the gallery.
- **Q4. The texts below**, and what the email holds: position, date if not today, agreement. No credit line, since the gallery cannot show one yet: with a copy of the email, Romu can ask the sender later.
- **Q5. Two rules.** `PROPOSED (needs Romu)`: "Write the email" waits until a place is set (D7); a photo's own position wins over the email's, unless Romu gives one at approval (D9).

| Where | EN | FR |
|---|---|---|
| Menu, title | Send a photo | Envoyer une photo |
| Route card, photo page (street art and fonts) | Send a new photo | Envoyer une nouvelle photo |
| Intro | Seen a work or some lettering that is missing here, or that has changed? Send me your photo by email. | Une œuvre ou un lettrage manque ici, ou a changé ? Envoyez-moi votre photo par e-mail. |
| Advice | Take it straight on, with the whole work in the frame and nobody recognisable. | Prenez-la bien en face, avec l'œuvre entière et personne de reconnaissable. |
| Step 1 | 1. Show where the work is: press “Find my location” if you are in front of it, or move the map under the pin. | 1. Indiquez où est l'œuvre : appuyez sur « Me localiser » si vous êtes devant, ou déplacez la carte sous le repère. |
| Name of the map, for screen readers | Place of the work | Lieu de l'œuvre |
| Step 2 | 2. Write the email, attach your photo in its actual size, and send. | 2. Écrivez l'e-mail, joignez votre photo en taille réelle, et envoyez. |
| Button | Write the email | Écrire l'e-mail |
| Why it is disabled | Show where the work is first. | Indiquez d'abord où est l'œuvre. |
| Position refused or not found | Location not available (existing). Move the map instead. | Position indisponible (existing). Déplacez plutôt la carte. |
| Map not loaded | The map could not be loaded. You can still use “Find my location”, or describe the place in the email. | La carte n'a pas pu être chargée. Vous pouvez utiliser « Me localiser », ou décrire le lieu dans l'e-mail. |
| Without a mail app | No email opened? Write to {address}. | Aucun e-mail ne s'ouvre ? Écrivez à {address}. |
| Copy, then done, then failed | Copy the address and the text / Copied / Couldn't copy | Copier l'adresse et le texte / Copié / Impossible de copier |
| At the bottom | I look at every photo before it appears in the gallery. Not all of them are published. | Je regarde chaque photo avant qu'elle n'apparaisse dans la galerie. Toutes ne sont pas publiées. |
| Email, subject | Street Galleries: a photo | Street Galleries : une photo |
| Email, text | (Attach your photo here, in its actual size.)<br>Position: 47.21840, -1.55360<br>Work: {link, if it comes from one}<br>Taken on, if not today:<br>I took this photo and I agree to its publication on Street Galleries, with its date and position. | (Joignez votre photo ici, en taille réelle.)<br>Position : 47.21840, -1.55360<br>Œuvre : {link}<br>Prise le, si ce n'est pas aujourd'hui :<br>J'ai pris cette photo et j'accepte sa publication sur Street Galleries, avec sa date et sa position. |
| Email, position line when none is set | Place (address or description): | Lieu (adresse ou description) : |
| Below the map | The privacy sentence on “Find my location” (existing, reworded as in the paragraph below) | (same) |
| Home, last sentences | To share your own font or street art photos here, use “Send a photo”. Thanks for visiting! | Pour partager ici vos propres photos de typographie ou de street art, utilisez « Envoyer une photo ». Merci de votre visite ! |
| Changelog | You can send your own photos, by email | Vous pouvez envoyer vos photos, par e-mail |

The About page's privacy paragraph, in full, with the changes in place:

> This site sets no cookies and does not track you. Two things are loaded from other servers, which receive your IP address as any web server does: the Inter font, from {rsms}, on every page, and the map tiles on artist pages, on the map page and on the “Send a photo” screen, from {openfreemap}. The “Find my location” button uses your position only in your browser: the site never sends or stores it. On the “Send a photo” screen, the position under the pin is written in the email that you send yourself. The map server sees which area is displayed, as with any map. The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. When you send a photo, your email is received by Romu, and the photo is also stored by Dropbox. If the photo is chosen, it is published with its date and position, never with your email address, and the email is kept as proof of your agreement. Otherwise, the email and the photo are deleted once looked at. To have a photo removed, write to {address}.

> Ce site ne dépose aucun cookie et ne vous suit pas. Deux éléments sont chargés depuis d'autres serveurs, qui reçoivent votre adresse IP comme tout serveur web : la police Inter, depuis {rsms}, sur toutes les pages, et les fonds de carte des pages d'artistes, de la page Carte et de l'écran « Envoyer une photo », depuis {openfreemap}. Le bouton « Me localiser » utilise votre position uniquement dans votre navigateur : le site ne l'envoie ni ne l'enregistre. Sur l'écran « Envoyer une photo », la position sous le repère est écrite dans l'e-mail que vous envoyez vous-même. Le serveur de cartes voit quelle zone est affichée, comme pour toute carte. Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. Quand vous envoyez une photo, votre e-mail est reçu par Romu, et la photo est aussi stockée par Dropbox. Si la photo est choisie, elle est publiée avec sa date et sa position, jamais avec votre adresse e-mail, et l'e-mail est gardé comme preuve de votre accord. Sinon, l'e-mail et la photo sont effacés une fois regardés. Pour retirer une photo, écrivez à {address}.

This wording assumes a copy to Romu; it follows the result of Q2. It names Dropbox, because visitors should know who stores their photo. It is the only place where they can read that name.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | The app prepares an email with the position and the agreement; the visitor attaches the photo and sends it | Romu — chat Claude 2026-12-26 ("Sounds great", on this version) | 2026-12-26 | An upload screen with a relay at Cloudflare (revision 2): smoother for the visitor, but a service, an account and keys to maintain. It can come later if many photos arrive |
| 2 | The visitor never goes through Dropbox | Romu — chat Claude 2026-12-26 ("ideally, dropbox should never be involved from the end user pov") | 2026-12-26 | A Dropbox file request link; giving visitors the "Email to Dropbox" address, which Dropbox says to share only with people one trusts |
| 3 | The public address is an alias that redirects to Dropbox, without a mailbox of its own, if the test succeeds | Romu — chat Claude 2026-12-26 ("an email alias which will redirect the emails to Dropbox directly without using an intermediate mailbox") | 2026-12-26 | Saving each photo by hand from Romu's mail: remains the fallback (Q2) |
| 4 | The alias also sends a copy to Romu's usual address (Q2) | PROPOSED (needs Romu) | 2026-12-26 | Dropbox alone: position and agreement would be lost if it drops the text |
| 5 | Visitors' photos can be published. `gallery-ingest` does not read the "Email Attachments" folder: Romu crops the good ones and shares them to the inbox | Romu — chat Claude 2026-12-26 (step 4 of the version Romu agreed to) | 2026-12-26 | Importing that folder: uncropped photos and spam would reach the approval table |
| 6 | The place comes from "Find my location" or from moving the map under a fixed pin. Coming from a work, the map opens on it and the place is already set | Romu — chat Claude 2026-12-26 (the GPS button, and the pin moved if needed). Coming from a work: application of it | 2026-12-26 | GPS only: wrong when the photo is sent later from elsewhere, as Romu pointed out |
| 7 | "Write the email" is disabled, with the reason, until a place is set; if the map cannot load, it is enabled without one (Q5) | PROPOSED (needs Romu) | 2026-12-26 | Always enabled: photos would arrive without a place |
| 8 | The agreement is a line of the email, not a box to tick on the screen (Q4) | PROPOSED (needs Romu) | 2026-12-26 | A box on the screen: leaves no trace of the agreement |
| 9 | When a photo carries its own position, it wins over the one in the email, unless Romu gives another at approval (Q5) | PROPOSED (needs Romu) | 2026-12-26 | The email's: it can be where the visitor was when writing |

## 6. Out of scope

- Uploading inside the app; showing credits in the gallery; reading the emails automatically.
- "This work is gone" without a photo (route plan, phase 2).
- Answering visitors: Romu does it from their own mail, if at all.
- Changing `scripts/add-items.mjs`.

## 7. PR breakdown

Outline only: PRs 2 and 3 depend on section 4, so their files and checks are detailed in the next revision, once Romu has answered (`AGENTS.md` rule 2).

**Before any code — Romu's test (Q2).** From an iPhone and, if possible, an Android phone, one email with a photo to the alias. To look at in Dropbox: whether the photo is there, its size, its date and position, and whether the text is anywhere.

**PR 1 — The import accepts a position and a date.** `.claude/skills/gallery-ingest/SKILL.md`: the approval answer also takes `geo=<lat>, <lon>` and `date=<YYYY-MM-DD>`, which replace what the file says. The position gives the entry's `geo`, in the script's format, and its town through Nominatim, as the script does; the date gives the entry's name and `pubDate`. The steps that already repair an entry (rename it and its image, rewrite its fields) are reused. Four passages that forbid it today are changed: "Leave `geo` as the script wrote it", "Only use values actually read from the file", "leave the fallback date in place" and "keep `geo: "0, 0"`". Useful for Romu's own photos too.
Check: a photo without information inside, in a throwaway copy of the repo, gives an entry with its pin, town and date, and the build passes.

**PR 2 — The screen.** The page in both languages, linked from nowhere and marked not to be indexed; the texts and the privacy paragraph; a small module that writes the message, with unit tests; a browser check in CI (position set by the button and by moving the map, the exact mail link in both languages, no request carrying the visitor's position other than map tiles, button disabled and enabled, copy, position refused, map not loaded).
The address exists and is tested before this PR, which publishes it. Then Romu sends photos from the installed app, on an iPhone and an Android phone, taken on the spot and from the library, and takes one up to the approval table.

**PR 3 — Opening it.** Menu, photo page, route card, home text, changelog. The links from a photo page and the route carry the work's id.

## 8. Verification

1. `npm run check-plans -- docs/visitor-upload-plan.md` → 0 errors (CI: `.github/workflows/pr-checks.yml`, plans job).
2. `npm run test:scripts` → all pass, the message's tests included from PR 2 (CI: plans job).
3. `npm run build` → exit 0 (CI: build job).
4. From PR 2, the screen's browser check → pass (CI: smoke job, line added by PR 2).
5. Not enforced by CI: the real emails of PR 2.

## 9. Risks

- **Visitors give up** because they must attach the photo themselves. Accepted for a first version (D1). The number of emails received will tell.
- **The photo arrives smaller, or without its date and position.** Advice on the screen and in the email, from PR 2; position and date can be given at import, from PR 1.
- **Romu cannot tell which email a photo in Dropbox came from**, since Dropbox drops the text and the file name is often of the `IMG_1234` kind. The copy of the email shows the photo and its text together: Romu starts from it when the position is needed. Without a copy, such a photo cannot be placed.
- **Photos sent from an iPhone do not reach Dropbox**, because its Mail embeds them. Tested before any code; the consequence is in Q2.
- **A copy is published twice.** `scripts/check-originals.mjs` finds copies by the shooting time inside the photo; without it, Romu compares by eye.
- **Over 20 MB**, Dropbox does not take the email's photos. Romu's copy of the email remains, if there is one (Q2).
- **Spam on the public address.** An address of its own (Q1), which can be replaced with a small PR.
- **Personal data.** Romu receives visitors' email addresses. They stay in Romu's mail and never go in the repo, an entry or a PR. Emails and Dropbox copies of photos not chosen are deleted once looked at; the emails of published photos are kept as proof of the agreement.
- **A wrong position.** The visitor sees the pin, and Romu sees the town in the approval table.
- **Rollback.** Revert PR 3: the screen is no longer reachable. PR 1 can stay.

## 10. Evidence log

```evidence
rg -n 'type="file"|<form' src → 0
rg -n 'FormData|method: "POST"|sendBeacon' src → 0
rg -n 'mailto' src/components src/layouts src/lib src/i18n src/pages → 0
rg -n 'credit|photographer' src/content.config.ts → 0
rg -n 'contact me on GitHub|contactez-moi sur GitHub' src/i18n/ui.ts → 3
rg -n 'never sends or stores' src/i18n/ui.ts → 2
rg -n 'geolocation' src/lib → 3
```

The three "contact me on GitHub" lines: two are the home text (English and French), which PR 3 changes; the third is the About page's line on improving the site, which stays. The French About line says "me contacter" and is not in this count.
