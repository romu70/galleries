# Implementation plan — Visitors send photos from the app, by email

Revision 3 (2026-12-26): rewritten. Romu chose the email version, to keep the system as simple as possible: the app prepares an email, the visitor attaches the photo and sends it, and Romu's mailbox forwards it to Dropbox. The relay at Cloudflare of revisions 1 and 2 is dropped.
Revision 2 (2026-12-26): upload screen with a relay, corrected after a separate review.
Revision 1 (2026-12-26): first version.

## 1. Goal

A visitor sends a photo of a work or of lettering, starting from a screen of the app, with their own mail app. They need no new account and never meet Dropbox. The site stays static: nothing new to run, and no key to protect. Nothing is published by itself: Romu picks, crops, and shares the good photos to the usual inbox.

The path of a photo:

1. App, "Send a photo": the visitor presses "Find my location", and moves the map if the photo was taken elsewhere. A position found by GPS says where the phone is now, not where the photo was taken (Romu, 2026-12-26), so the pin can always be moved.
2. "Write the email" opens the mail app on a message already addressed, with the position, the agreement and a line for the name. The visitor attaches the photo and sends.
3. The mailbox keeps the email and forwards it to Dropbox, which saves the photo in its "Email Attachments" folder.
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
- That address keeps only the attachments. The text of the email is lost, and Gmail's forwarding cannot be set up to it, because Gmail first sends a confirmation message that nobody can read there. A script inside Gmail works around it, says one user (https://community.dropbox.com/en/discussion/611820/how-can-i-forward-emails-with-attachments-from-gmail-to-dropbox).
- iCloud Mail forwards everything, or some messages with a rule, and keeps a copy by default (https://support.apple.com/guide/icloud-iphone/automatically-forward-email-mm6b1a3960/icloud). The page mentions no confirmation message.
- iPhone's Mail keeps the photo's position when it is sent in "Actual Size"; the smaller sizes remove it. Other mail apps vary (https://getphotofind.com/when-does-email-strip-photo-location/, which reports no test of its own).
- A mail link can fill in the address, the subject and the text, on iPhone too, but the documentation gives no way to attach a file (https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MailLinks/MailLinks.html).

UNVERIFIED, checked in PR 2 on an iPhone and an Android phone:

- That the installed app opens the mail app, and comes back afterwards.
- That the photo reaches Dropbox attached, at full size, with its date and position.
- That the chosen mailbox can forward to the Dropbox address.

## 4. Open questions

Mockup of the screen: `upload/send-photo-email.png` in the project's files.

- **Q1. The public address.** It will be readable on the site and in this public repo, so it will receive spam. `PROPOSED (needs Romu)`: an address made for this, not Romu's own.
- **Q2. The forwarding.** Romu decided it (D3) and sets it up. Two conditions: a paid Dropbox plan, and a mailbox that is not Gmail, unless a script is added. `PROPOSED (needs Romu)`: iCloud Mail or the mail service of a domain name; keep a copy in the mailbox, because the position, the name and the agreement are only there; forward only messages whose subject starts with "Street Galleries", so that spam does not fill Dropbox. If no forwarding works, Romu saves the photo from the email on the iPhone: the rest of the plan does not change.
- **Q3. Which photos.** `PROPOSED (needs Romu)`: street art and fonts, new places as well as works already in the gallery.
- **Q4. The texts below.**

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
| Email, text | (Attach your photo here, in its actual size.)<br>Position: 47.21840, -1.55360<br>Work: {link, if it comes from one}<br>Taken on, if not today:<br>Name to credit, if you want one:<br>I took this photo and I agree to its publication on Street Galleries, with its date and position. | (Joignez votre photo ici, en taille réelle.)<br>Position : 47.21840, -1.55360<br>Œuvre : {link}<br>Prise le, si ce n'est pas aujourd'hui :<br>Nom à créditer, si vous le souhaitez :<br>J'ai pris cette photo et j'accepte sa publication sur Street Galleries, avec sa date et sa position. |
| Home, last sentences | To share your own font or street art photos here, use “Send a photo”. Thanks for visiting! | Pour partager ici vos propres photos de typographie ou de street art, utilisez « Envoyer une photo ». Merci de votre visite ! |
| Changelog | You can send your own photos, by email | Vous pouvez envoyer vos photos, par e-mail |

The About page's privacy paragraph, in full, with the changes in place:

> This site sets no cookies and does not track you. Two things are loaded from other servers, which receive your IP address as any web server does: the Inter font, from {rsms}, on every page, and the map tiles on artist pages, on the map page and on the “Send a photo” screen, from {openfreemap}. The “Find my location” button uses your position only in your browser: the site never sends or stores it. On the “Send a photo” screen, the position under the pin is written in the email that you send yourself. The map server sees which area is displayed, as with any map. The route's “Directions” link opens Apple Maps or Google Maps with the work's position, not yours. A photo sent by email is received by Romu's mail provider and stored by Dropbox, with your email address and what you wrote. If it is chosen, it is published with its date, its position and the name you gave, never your email address. To have a photo removed, write to {address}.

> Ce site ne dépose aucun cookie et ne vous suit pas. Deux éléments sont chargés depuis d'autres serveurs, qui reçoivent votre adresse IP comme tout serveur web : la police Inter, depuis {rsms}, sur toutes les pages, et les fonds de carte des pages d'artistes, de la page Carte et de l'écran « Envoyer une photo », depuis {openfreemap}. Le bouton « Me localiser » utilise votre position uniquement dans votre navigateur : le site ne l'envoie ni ne l'enregistre. Sur l'écran « Envoyer une photo », la position sous le repère est écrite dans l'e-mail que vous envoyez vous-même. Le serveur de cartes voit quelle zone est affichée, comme pour toute carte. Le lien « Itinéraire » du parcours ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre. Une photo envoyée par e-mail est reçue par la messagerie de Romu et stockée par Dropbox, avec votre adresse e-mail et ce que vous avez écrit. Si elle est choisie, elle est publiée avec sa date, sa position et le nom donné, jamais votre adresse e-mail. Pour retirer une photo, écrivez à {address}.

It names Dropbox, because visitors should know who stores their photo. It is the only place where they can read that name.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | The app prepares an email with the position and the agreement; the visitor attaches the photo and sends it | Romu — chat Claude 2026-12-26 ("Sounds great", on this version) | 2026-12-26 | An upload screen with a relay at Cloudflare (revision 2): smoother for the visitor, but a service, an account and keys to maintain. It can come later if many photos arrive |
| 2 | The visitor never goes through Dropbox | Romu — chat Claude 2026-12-26 ("ideally, dropbox should never be involved from the end user pov") | 2026-12-26 | A Dropbox file request link; giving visitors the "Email to Dropbox" address, which Dropbox says to share only with people one trusts |
| 3 | The mailbox forwards the emails to Dropbox | Romu — chat Claude 2026-12-26 ("I would setup an email redirection to forward all emails to Dropbox") | 2026-12-26 | Saving each photo from the mailbox by hand: remains the fallback (Q2) |
| 4 | The mailbox keeps a copy, and only messages with the app's subject are forwarded (Q2) | PROPOSED (needs Romu) | 2026-12-26 | No copy: position, name and agreement would be lost. Forwarding everything, as first said: spam attachments would land in Dropbox too |
| 5 | Visitors' photos can be published. `gallery-ingest` does not read the "Email Attachments" folder: Romu crops the good ones and shares them to the inbox | Romu — chat Claude 2026-12-26 (step 4 of the version Romu agreed to) | 2026-12-26 | Importing that folder: uncropped photos and spam would reach the approval table |
| 6 | The place comes from "Find my location" or from moving the map under a fixed pin. Coming from a work, the map opens on it and the place is already set | Romu — chat Claude 2026-12-26 (the GPS button, and the pin moved if needed). Coming from a work: application of it | 2026-12-26 | GPS only: wrong when the photo is sent later from elsewhere, as Romu pointed out |
| 7 | "Write the email" is disabled, with the reason, until a place is set; if the map cannot load, it is enabled without one | PROPOSED (needs Romu) | 2026-12-26 | Always enabled: photos would arrive without a place |
| 8 | Agreement and credit are lines of the email, not fields of the screen (Q4) | PROPOSED (needs Romu) | 2026-12-26 | Fields on the screen: more to build, for the same text |
| 9 | When a photo carries its own position, it wins over the one in the email | PROPOSED (needs Romu) | 2026-12-26 | The email's: it can be where the visitor was when writing |

## 6. Out of scope

- Uploading inside the app; showing credits in the gallery; reading the mailbox automatically.
- "This work is gone" without a photo (route plan, phase 2).
- Answering visitors: Romu does it from the mailbox, if at all.
- Changing `scripts/add-items.mjs`.

## 7. PR breakdown

Outline only: PRs 2 and 3 depend on section 4, so their files and checks are detailed in revision 4, once Romu has answered (`AGENTS.md` rule 2).

**PR 1 — The import accepts a position and a date.** `.claude/skills/gallery-ingest/SKILL.md`: the approval answer also takes `geo=<lat>, <lon>` and `date=<YYYY-MM-DD>`, for a photo that has none. The position gives the entry's `geo`, in the script's format, and its town through Nominatim, as the script does; the date gives the entry's name and `pubDate`. Useful for Romu's own photos too.
Check: a photo without information inside, in a throwaway copy of the repo, gives an entry with its pin, town and date, and the build passes.

**PR 2 — The screen.** The page in both languages, linked from nowhere and marked not to be indexed; the texts and the privacy paragraph; a small module that writes the message, with unit tests; a browser check in CI (position set by the button and by moving the map, the exact mail link in both languages, no request carrying the visitor's position other than map tiles, button disabled and enabled, copy, position refused, map not loaded).
Then Romu: sets up the address and the forwarding; sends one photo from an iPhone and one from an Android phone, taken on the spot and from the library; looks at what arrives in Dropbox; takes one up to the approval table.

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
- **Romu cannot tell which email a photo in Dropbox came from**, since Dropbox drops the text and the file name is often of the `IMG_1234` kind. The kept email shows the photo and its text together: Romu starts from the mailbox when position or name is needed.
- **The forwarding does not work with the chosen mailbox.** Tested before PR 3 opens the screen. Fallback in Q2.
- **Over 20 MB**, Dropbox does not take the email's photos. The copy in the mailbox remains.
- **Spam on the public address.** An address of its own, and forwarding by subject (Q1, Q2). A sender can copy the subject. The address can be replaced with a small PR.
- **Personal data.** Romu receives visitors' email addresses. They stay in the mailbox and never go in the repo, an entry or a PR. Emails of photos not chosen are deleted once looked at; those of published photos are kept as proof of the agreement.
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
