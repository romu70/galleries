---
name: artist-bio
description: Add an artist page to the Galleries site from a raw pasted bio. Cleans URLs and source-citation links out of the bio text, moves the trailing Website/Instagram lines into link buttons, writes the bio in its original language plus a hand-reviewed French translation, creates src/content/artists/<slug>.json, validates with astro build, and opens a draft PR. Trigger when the user pastes an artist bio ("here is the bio for ...", "add artist X", "new bio for ...").
---

# Artist Bio

Turns a raw artist bio pasted in chat into a ready-to-merge artist page in `romu70/galleries`. One artist per message unless the user says otherwise. The result is a draft PR the user merges from the GitHub app.

## Project facts (load before doing anything)

- **Artists**: one JSON file per artist in `src/content/artists/<slug>.json`; the file name is the slug and the page URL (`ador.json` → `/artists/ador/`). The slug comes from the **tag casing used in `src/content/streetarts/*.json`** (e.g. tag `"Stend"` → `stend.json`; it also matches `"Ratz One + Stend"`). Put the artist's full name in `aliases` when it differs (e.g. `"Stend ACK"`).
- **Schema** (`src/content.config.ts`, `getArtistSchema`): `name` (required), `aliases`, `basedIn`, `bio` (default `""`), `bioLang` (default `"en"`), `bioTranslations`, `links` (`{ label, url }[]`, url must be http(s)), `avatar`, `visible` (default `true`), `featured`. Two refinements: `bioTranslations` must not have an entry for `bioLang`, and must be empty when `bio` is empty.
- **Bio i18n**: the artist page shows `bioTranslations[locale]` when non-empty, else `bio` in `bioLang` (`src/lib/artist-text.ts`, `pickBio`; rendered in `src/components/ArtistPage.astro`). So an English bio goes in `bio` + `bioLang: "en"`, and the French version in `bioTranslations.fr`.
- **Link labels**: `"Website"` is generic UI and gets translated ("Site web" in FR); brand names like `"Instagram"` stay as authored (`genericLinkKey` in `src/lib/artist-text.ts`).
- **Build-time checks**: `checkArtists` (`src/lib/artists.ts`) fails the build on a malformed slug or a normalized name/alias claimed by two artists; a visible artist with zero works only warns (allowed). `scripts/check-artist-pages.mjs` mirrors the file validation.
- **Reference shape**: `src/content/artists/ador.json` is the worked example of a full artist file.

## Input

The user pastes a raw bio, typically: prose paragraphs with parenthetical source links, then trailing lines like `Website: https://… (shop: …, listed on his Facebook)` and `Instagram: @handle`.

## Cleaning rules

1. **Remove every URL and every parenthetical source citation** from the bio text — `( LinkedIn, Acte-Deco)` style wrappers are link markup around sources, not content. What remains is plain prose.
2. **Move the trailing Website/Instagram lines out of the bio** into `links`:
   - `Website: https://www.example.com (…)` → `{ "label": "Website", "url": "https://www.example.com" }` — first URL only; drop shop/Facebook side mentions.
   - `Instagram: @handle` → `{ "label": "Instagram", "url": "https://www.instagram.com/handle" }`.
3. **`basedIn`** from the prose ("based in Nantes" → `"Nantes"`).
4. **`bioLang`** is the language the pasted bio is written in (`"en"` unless the user says otherwise).

## Translation

Write `bioTranslations.fr`: a faithful French translation of the whole cleaned bio, same paragraph breaks (`\n\n` in JSON). Keep brand names, school names, artwork titles and quoted terms as authored (École Brassart, Acte-Deco, « Uranie », blockletters…). Translate register, not names.

## Steps

1. **Preconditions**: locate the site repo (`git remote get-url origin` ends in `/galleries`), call it `$SITE`; `git -C "$SITE" pull --ff-only`; working tree clean (`git status --short`), else stop and show what is there; `npm ci` in `$SITE` if `node_modules` is missing. Branch `vibe/<slug>-artist-bio-b12a71` from `main` (or the session-imposed branch).
2. **Find the tag casing**: `rg -n '"tag":' "$SITE/src/content/streetarts"` and pick the exact `tag` value for this artist (normalized matching is lowercase/diacritic-stripped, but the slug should follow the tag's own casing lowercased). If no street-art entry tags this artist yet, use the name from the bio. Check no existing file in `src/content/artists/` already claims the normalized name.
3. **Write `src/content/artists/<slug>.json`** with `name`, `aliases`, `basedIn`, `bio`, `bioLang`, `bioTranslations.fr`, `links`.
4. **Validate**: a Node one-liner asserting neither `bio` nor `bioTranslations.fr` contains `http`, `www.`, `bigcartel`, `facebook`, or an `@handle`; then `npm run build` (astro check + astro build) and `npm run test:scripts` must pass.
5. **Verify the built pages**: `dist/artists/<slug>/index.html` and `dist/fr/artists/<slug>/index.html` exist; the EN page shows the EN bio, the FR page the FR bio (a `<p class="bio">` with no `lang` attribute when it matches the page locale); both link buttons render; no URL appears inside the bio text.
6. **Deliver**: commit only the new file (never `git add -A`), push, open a draft PR titled "Add <Name> artist page (…)" listing what was checked.

## Safety rails (do not bypass)

- Never `git add -A`; stage the artist file explicitly.
- Never guess or invent content beyond a faithful translation; brand names stay as authored.
- One artist, one PR.
