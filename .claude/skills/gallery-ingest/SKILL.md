---
name: gallery-ingest
description: Ingest new iPhone photos from the Dropbox inbox folder into the Astro Galleries site. Classifies each photo as fonts vs streetarts, generates the tag with a vision sub-agent, asks the user to approve the batch, runs the add-items script, patches the entries, opens a PR, then deletes the processed originals from Dropbox. Trigger when the user says things like "process the inbox", "ingest photos", "process the new gallery photos", or mentions photos waiting in the inbox.
---

# Gallery Ingest

End-to-end pipeline for turning photos uploaded from the iPhone into approved gallery entries. It runs in a Claude Code cloud session (Linux) with the site repo `romu70/galleries` and the user's Dropbox connector. Sub-agents classify in parallel; the user approves before any write; the result is a PR the user merges from the GitHub app.

## Project facts (load before doing anything)

- **Site repo** (`romu70/galleries`, **public**): the Astro project. Contains `package.json` with the `add-items` script. Its `inbox/` folder is git-ignored scratch space.
- **Dropbox inbox** (`/StreetGalleries/inbox`, private): the user shares the original photos there from the iPhone (Share → Dropbox). The skill reads and deletes files in this folder only. It never opens another Dropbox folder, and never creates a shared link.
- **Local originals** (`/tmp/gallery-ingest/originals`, called `$ORIGINALS` below): the downloads of the current run, outside the site repo.
- **Originals never go into the site repo.** They carry full-resolution pixels and exact GPS, and the site repo is public. Only the 1600px JPGs the script produces are committed there. Dropbox download links and file ids, and the coordinates of a photo that is not published, never go in a commit, a PR or a comment: an unused link gives the original to anyone.
- **File names do not prove the type.** Depending on how it was shared, a file named `.heic` can hold a JPEG. Always read the real type with `exiftool -FileType`; never trust the extension.
- **Collections**: `fonts` (Markdown `.md` entries) and `streetarts` (JSON `.json` entries). Both share the fields `{ place, pubDate, geo, image: { file }, tag }` (`src/content.config.ts`). A streetarts `place` must be `"City, Country"` with a country listed in `src/lib/countries.mjs` (`France`, `Italia`, `España`), and never the placeholder `"City, Country"`: the build fails otherwise. Fonts keep a free `place`. There is no `artist` field — for streetarts, the artist goes in `tag`.
- **Script**: `scripts/add-items.mjs`, invoked from the site repo root as `npm run add-items -- fonts` or `npm run add-items -- streetarts`. Reads from the site repo's `inbox/`. Uses `exiftool` for date and GPS, ImageMagick `convert` (ImageMagick 6: there is no `magick` command) for the 1600px JPG, `heif-convert` for real HEIC files, `scripts/photo-metadata.mjs` to keep only dates and location in the published JPG, and Nominatim for `place` (town first, then city, then village). Processes files in shooting order and moves originals to `inbox/processed/`.
- **What the script leaves blank**: `tag` (set to `"Serif"` or `"unknown"` as placeholder). This skill's job is to fill that field with a vision-derived value.
- **Tag conventions** (match existing data, do not invent new casings):
  - Fonts: `"Serif"`, `"Sans-Serif"`, `"Cursive"` (capitalized, hyphenated). Blackletter/gothic has no category of its own — file it as `"Serif"` and flag it in the report.
  - Streetarts: the artist's name if legible, otherwise the string `"unknown"`. Never use `null` — the schema requires a string.
    - Write it as a **normally-spaced human name**, not the verbatim wall signature: `@FrancoMartinez ARTE` → `"Franco Martinez"`.
    - Join collaborators with **` + `**: a credit reading `Vincenzo Dioniso X Olossolo` → `"Vincenzo Dioniso + Olossolo"`.
    - Older entries like `GARCIAYESSS` and `JP_gimenez_dibujos` predate this convention. Don't copy them.
    - Text naming the artwork's **subject or title is never the artist** — `DIEGO` on a Maradona mural, `L'ANGOLO DI SOPHIA LOREN` on a group portrait, a dedication plaque naming Bud Spencer. All of those are `"unknown"`.

## Pipeline

### Step 0 — Verify preconditions
- **Locate the site clone**: `git remote get-url origin` ends in `/galleries`. Call it `$SITE` below.
- **Update it**: `git -C "$SITE" pull --ff-only`.
- **Dropbox**: load the Dropbox connector's tools (`list_folder`, `download_link`, `delete`, `check_job_status`). If they are missing or signed out, stop and tell the user to connect Dropbox. Do not look for the photos elsewhere.
- **Network**: the environment must allow `*.dl.dropboxusercontent.com` (downloads) and `nominatim.openstreetmap.org` (town names). If the proxy refuses one, stop and name the host to the user.
- **Tools**: `exiftool`, `convert`, `heif-convert`, `curl` on PATH. If one is missing, the cloud environment's setup script didn't run: install with `apt-get install -y libimage-exiftool-perl imagemagick libheif-examples libheif-plugin-libde265` and tell the user in the report.
- **Dependencies**: if `$SITE/node_modules` is missing, run `npm ci` in `$SITE` (needed for `astro build` in Step 6).
- **Working tree**: `git -C "$SITE" status --short` must be clean. If it isn't, stop and show the user what is there.

### Step 1 — Detect candidate files
1. **List** `/StreetGalleries/inbox` with `list_folder` and `recursive: false`, and follow the cursor until `has_more` is false. Every file is a candidate; ignore subfolders. If there is none, report "inbox is empty" and stop.
2. **Start from an empty local folder**, so nothing is left from an earlier run:
   ```bash
   rm -rf /tmp/gallery-ingest && mkdir -p /tmp/gallery-ingest/originals
   ```
3. **Download** with `download_link`, by file id, 25 files at most per call. A link works once and expires (10 minutes by default): download right away, and ask for a new link if one fails. Name the local files `01-<name>`, `02-<name>`…, with the name reduced to ASCII letters, digits, `.`, `_` and `-`:
   ```bash
   curl -sS --fail -o "/tmp/gallery-ingest/originals/01-IMG_8728.heic" "<download_url>"
   ```
4. **Write `/tmp/gallery-ingest/manifest.json`** from the `download_link` answers, without the URLs: `[{ "file": "01-IMG_8728.heic", "name": "IMG_8728.heic", "id": "id:…", "size": 1196940, "content_hash": "…", "modified_time": "…" }]`. `modified_time` comes from the listing of point 1.
5. **Check** the downloads, then read the photos' data:
   ```bash
   node "$SITE/scripts/check-originals.mjs"
   ```
   If `ok` is false, download the files it names again, once. If it still fails, leave those files out: remove them from the folder and the manifest, and list them as "not downloaded" in the report. They stay in Dropbox. A photo whose `type` is `null` cannot be read: list it under "skipped" and leave it in the inbox.

For each photo the check prints the real `type`, the shooting `time`, whether it has a `gps` position, and copies:

- `published` lists the site's photos with the same time and place: mark the row `⚠ already on the site: <ids>`. `maybePublished` (same time, no place to compare): `⚠ maybe already on the site: <ids>`. Open both images before you present the row, and say what you see.
- `sameAs` names an identical file in the batch: process one, mark the other `copy of [n]`.
- Keep files whose real `FileType` is JPEG, HEIC/HEIF, PNG or WEBP. List any other file under "skipped" in the report and leave it in the inbox.
- Note every candidate whose `gps` is false. Before calling it GPS-less, check the other tags (`exiftool -a -G1 -gps:all "<file>"`, see the edge cases). A photo that still has no GPS gets `place?` in the review table (Step 4): the script cannot find its town.
- Filenames can contain spaces — quote properly everywhere.

### Step 2 — Make a low-res preview JPG of each file for inspection
The Read tool cannot open HEIC, and full-size photos are wasteful to read. For each candidate, produce a **1024px max** JPG in a temp directory. This is **only** for the vision sub-agent — it is not the final asset. The canonical 1600px conversion happens in Step 6 when the script runs.

```bash
# JPEG / PNG / WEBP (whatever the extension says):
convert "<file>" -auto-orient -resize '1024x1024>' "/tmp/gallery-ingest/<basename>.jpg"
# Real HEIC/HEIF only (FileType says so):
heif-convert -q 90 "<file>" /tmp/gallery-ingest/<basename>-full.jpg && \
  convert /tmp/gallery-ingest/<basename>-full.jpg -resize '1024x1024>' "/tmp/gallery-ingest/<basename>.jpg"
```

Keep a mapping `{ original → preview_jpg_path }` for use in later steps.

### Step 3 — Classify in parallel via sub-agents
For each preview JPG, spawn a sub-agent (single message, multiple `Agent` tool calls in parallel) using `subagent_type: "general-purpose"`. Each sub-agent gets the prompt below.

**Sub-agent prompt template** (substitute `<jpg-path>` and `<original-name>`; the same template also lives in `classify-prompt.md` next to this file for agents that classify without spawned sub-agents):

> You are classifying a single photo for an Astro gallery site. Read the image at `<jpg-path>` using the Read tool, then output a YAML block describing it.
>
> Two possible collections:
> - `fonts` — photos of typefaces / lettering found in the street. This includes lettering rendered in unusual media (mosaic tiles, neon, carved stone, painted signs) as long as the subject is the letterforms themselves.
> - `streetarts` — murals, paintings, sculptures, welded/assembled metal artworks, graffiti, stickers, public art. A mosaic or tile piece that depicts a *scene* rather than letters belongs here, not in `fonts`.
> - `skip` — anything else (screenshots, receipts, food, people, blurry, etc.).
>
> Rules:
> 1. If the photo is fonts: pick `font_category` from exactly one of `Serif`, `Sans-Serif`, `Cursive`. Set `artist` to `null`.
> 2. If the photo is streetarts: set `font_category` to `null`. For `artist`, **only** transcribe a signature that is clearly legible AND is plausibly the artist's own. Text naming the artwork's *subject* or *title* is NOT an artist signature — a celebrity's name across a portrait of them, a dedication plaque, a painted caption. In those cases output `unknown`. If you cannot read a signature with high confidence, output `unknown` — do NOT guess or hallucinate names. Format a legible signature as a normally-spaced name (`@FrancoMartinez` → `Franco Martinez`); join collaborators with ` + `.
> 3. If the photo is neither: set `collection` to `skip` and leave other fields `null`.
> 4. Output **only** the YAML block below — no prose, no markdown fences, no preamble, no trailing commentary.
>
> ```
> source: <original-name>
> collection: fonts | streetarts | skip
> font_category: Serif | Sans-Serif | Cursive | null
> artist: <string or unknown or null>
> description: <one-sentence factual description of the image>
> tags: [<3 to 6 short keywords>]
> confidence: low | medium | high
> ```

Parse each sub-agent's reply into a structured record. If a reply contains anything other than the YAML block, treat it as a failure and re-run that one sub-agent once before flagging.

### Step 4 — Present batch for human review
The user is usually on the iPhone: keep the table compact. One row per file. Suggested format:

```
[1] 20261105-1.jpg  → fonts/Sans-Serif       conf=high    "arbiter" rounded shopfront sign
[2] 20261105-2.jpg  → streetarts/Ben Alpha   conf=medium  ⚠ name only at medium confidence
[3] 20261105-3.jpg  → streetarts/unknown     conf=high    mural, no legible signature
[4] 20261105-4.jpg  → skip (screenshot)
```

Include a few words of description per row — it's what lets the user catch a miscategorised item without opening anything. Add the shooting date and town if they help tell photos apart. `unknown` is the normal case for streetarts and needs no warning marker; reserve `⚠` for things you actively want a decision on (a name at medium confidence, a category with no good fit, a `skip` you're unsure about, a photo with no GPS or no date).

A photo with no GPS (Step 1) shows `place?` in its row, e.g. `[5] 20261105-5.jpg  → streetarts/unknown  conf=high  ⚠ place? no GPS`. The site never ships the placeholder `City, Country`: ask for the town in the same question, below.

Then ask the user:
> "Approve all, reject all, or list per-item decisions (e.g. `1 ok, 2 edit tag=Shino, 3 skip`)?"

When a row shows `place?`, add to the question: "Row 5 has no GPS: which town, and which country (e.g. `5 place=Rezé, France`)?"

The question also says what happens to the originals, with the file names: "Once the PR is open, I delete the originals of the approved photos from the Dropbox inbox: IMG_1.heic, IMG_2.heic (they stay in Dropbox's deleted files for a while, and in your iPhone library)."

**Copies** (rows marked `already on the site`, `maybe already on the site` or `copy of [n]`) are never part of "approve all". Ask about them separately, by file name: "IMG_3.heic is already on the site (2026-07-24-15). Delete it from the inbox without publishing it?" Without an explicit yes for that file, it is neither published nor deleted. Publish one only if the user says it is a different photo.

An item marked `place?` is approved only once the user has given its place; if they approve it without one, ask again for that row only.

Accept: `ok` / `approve`, `skip` / `reject`, or `edit <field>=<value>[, <field>=<value>]` (fields: `collection`, `tag`, `place`). `place` is `City, Country`, the country spelled as the existing entries spell it (`France`, `Italia`, `España`).

If you disagree with a sub-agent's call, say so with your reasoning **before** the question and offer the corrected version as an option — don't pass a doubtful attribution through silently just because it came back `high`.

The user may answer with something other than the options offered ("all are streetarts, even 10", "put 5 in fonts"). Apply what they actually said. If their answer leaves a sub-question unresolved, pick the option most consistent with existing data, proceed, and state the assumption in the report rather than asking again. This never applies to a deletion: without a clear yes, the file stays.

**Do not write anything in the site repo yet.** No copies into `$SITE/inbox/`, no script invocation, no branch.

### Step 5 — Apply approvals
After the user responds, partition the items:
- `approved` — go to Step 6.
- `copies` the user agreed to delete — not published, deleted in Step 8.
- `skipped` / `rejected` — leave the file in the Dropbox inbox. It survives the cleanup in Step 8, and is listed in the report.
- `edits` — apply user-supplied overrides to the record before Step 6.

### Step 6 — Branch, stage, run script, patch, verify, commit
1. **Create the branch** in the site repo: `git -C "$SITE" checkout -b ingest/<YYYY-MM-DD>-<HHMM>` (today's date and time).

Then group approved items by collection (`fonts` vs `streetarts`). For **each group**, in series (the script's date-index map is per-invocation and serial avoids collisions):

2. **Snapshot the target dir** so we can identify newly-created entries:
   ```bash
   ls "$SITE/src/content/<collection>/" > /tmp/gallery-ingest/before-<collection>.txt
   ```
3. **Stage** each approved file into `$SITE/inbox/` (create it if missing; it is git-ignored). Before **each** group, `$SITE/inbox/` must hold only that group's files: the script publishes everything it finds there, in the collection of the group. Move what an earlier group or run left (a file that failed, for example) to `/tmp/gallery-ingest/leftovers/`; `processed/` keeps this run's files only. Use `cp`, not `mv` — the guard needs the files in `$ORIGINALS`. Give the copy an extension that matches its real type (`.jpg` for JPEG, `.heic` for HEIC). Keep a mapping `{ staged_name → manifest entry }`.
4. **Run the script** from `$SITE`:
   ```bash
   npm run add-items -- <collection>
   ```
   Capture stdout. Abort the group on non-zero exit.
5. **Map source files to new entries by parsing the script's stdout.** It prints one line per file naming both sides of the mapping explicitly:
   ```
   [1/6] Processing 20261105-1.jpg -> images/2026-11-01-01.jpg
   ```
   `20261105-1.jpg` → entry `2026-11-01-01` (`.md` for fonts, `.json` for streetarts) and image `2026-11-01-01.jpg`. **Use this, not filename ordering.** The `before`/`after` snapshot from step 2 is only a cross-check that the count of new files matches the count of lines parsed — if they disagree, stop and surface it.

   Do NOT infer the mapping from alphabetical order. The script sorts by shooting time, and index numbers continue from whatever already exists for that date, so a run's entries can start at `-06` or `-20`, and a batch can span two dates with independent counters.

   Also scan stdout for `Warning:` lines here — see the edge cases below. An `Error processing image` line means that file was skipped by the script: it stays in `$SITE/inbox/`, gets no entry, and must not be deleted from Dropbox.
6. **Patch each new entry** with the vision-derived `tag`:
   - First, **Read all new entry files in parallel** (one Read tool call per file in a single message). The Edit tool requires a prior Read in the same session — skipping this causes every edit to fail.
   - Then apply edits in parallel: Fonts (Markdown): replace `tag: "Serif"` → `tag: "<font_category>"`. Streetarts (JSON): replace `"tag": "unknown"` with the artist value, formatted per the tag conventions above.
   - The script's placeholder is *already correct* for a good share of entries (`"Serif"` for fonts, `"unknown"` for streetarts). Only edit the ones that actually change; a no-op Edit call fails on an unchanged string.
   - Replace `"place": "City, Country"` (streetarts) or `place: "City, Country"` (fonts) with the place the user gave at approval. Leave `geo` as the script wrote it (`"0, 0"`): never invent coordinates. No entry may keep `City, Country`: if one still has it here, see the reverse-geocode edge case below.

After all groups:

7. **Verify the build** from `$SITE`:
   ```bash
   npx astro build
   ```
   This validates every new entry against the collection schema, catching a broken `image.file` reference, a streetarts `place` still set to `City, Country`, and a streetarts country missing from `src/lib/countries.mjs`. If it fails, fix the entry or stop and report; do not open a PR on a broken build.

   **Unknown country** (`unknown country "…" in place …`): the photo was taken in a country the site has not had yet. Do not rename the country to make the build pass. Ask the user to confirm the country and its ISO 3166-1 alpha-2 code (e.g. `Deutschland` → `DE`); once they confirm, add that one line to `COUNTRY_CODES` in `src/lib/countries.mjs`, stage it with the entries and say so in the PR body.

   **Walking distances, on every run** (`docs/route-plan.md`, D4): once the build passes, run
   ```bash
   npm run walk-distances
   ```
   It takes one to two minutes (give the command a 10-minute timeout) and rewrites `src/data/walk-distances.json`, which the suggested route uses. If it says a package is missing, run `npm ci` and try again. On any other failure, carry on without it: the photos are published anyway, and the new places use estimated distances until the next run. Copy the error message into the PR body. If the PR later conflicts on this file, keep the version of `main` and run the command again.

8. **Guard: no originals in the site repo.** Stage the files (the `git add` lines of point 9), then run, before the commit:
   ```bash
   scripts/guard-ingest.sh
   ```
   It refuses a file outside `src/content/fonts/` and `src/content/streetarts/` (except `src/data/walk-distances.json` and `src/lib/countries.mjs`), an image that is not a JPEG of at most 1600px, a file identical to an original, and a run where `$ORIGINALS` is missing or empty.

   If it fails, stop, unstage, and report. Never use `git add -f` on anything under `inbox/`.
9. **Commit**. Stage only the files this run created — the content entries and their images — then commit:
   ```bash
   git add src/content/fonts/<new-entries> src/content/fonts/images/<new-images>
   git add src/content/streetarts/<new-entries> src/content/streetarts/images/<new-images>
   git add src/data/walk-distances.json   # if npm run walk-distances succeeded
   git commit -m "$(cat <<'EOF'
   Add <N> entries (<collections>, <date-range>)

   Co-Authored-By: <your model name> <noreply@anthropic.com>
   EOF
   )"
   ```
   The commit message should summarise what was added, e.g. `Add 4 streetarts entries (2025-06-26 / 2025-06-28)` or `Add 3 fonts + 2 streetarts entries (2025-07-01)`. If you repaired an EXIF fallback, say so in the body. Never use `git add .` or `git add -A`; run `git status --short` before staging and confirm nothing else rides along.
10. **Push and open the PR** against `main`: `git push -u origin <branch>`, then open the PR through the REST API — `gh pr create` uses GraphQL, which cloud sessions block:
    ```bash
    gh api repos/romu70/galleries/pulls -f base=main -f head=<branch> \
      -f title="<commit subject>" -F body=@/tmp/gallery-ingest/pr-body.md --jq .html_url
    ```
    Title as the commit subject. Body: the review table as approved, any flagged entries, and any EXIF repair. The user reviews and merges it from the GitHub app; merging deploys the site.

### Step 7 — Confirm before cleanup
If no photo is approved for publication, there is no branch, commit or PR: skip Step 6 and this check. Step 8 may then delete only the copies the user agreed to delete.

Otherwise, cleanup is only allowed once the PR exists and its branch is pushed. Check `git -C "$SITE" ls-remote origin ingest/...` returns the commit you pushed. If the push or PR failed, **skip Step 8**: the originals in Dropbox are then the only copy outside the iPhone.

### Step 8 — Delete the processed originals from Dropbox
Approval in Step 4 covers this step: no second question.

1. **Decide what goes.** A file is deleted in two cases only:
   - the script's stdout mapped it to an entry (Step 6, point 5), its staged copy is in `$SITE/inbox/processed/`, **and** that entry is in the pushed commit (`git -C "$SITE" show --stat --name-only <pushed commit>`);
   - it is a copy the user agreed to delete in Step 4.

   Everything else stays: skipped, rejected, unsupported type, not downloaded, failed in the script, or arrived after Step 1.
2. **List `/StreetGalleries/inbox` again**, with a new `list_folder` call. If a file to delete has another size or `modified_time` than in the manifest, it was replaced during the run: keep it and report it.
3. **Delete by file id**, taken from the manifest, never by folder and never by a path you typed: call `delete` with those ids. If the answer is `in_progress`, poll `check_job_status`. Read the result of each file: a file that failed stays in the inbox and is reported, without a second try on the whole batch.
4. **Verify** with one more `list_folder` call (not an old cursor): the deleted files are gone, the files that stay are there.
5. **Clean up locally**: `rm -rf /tmp/gallery-ingest/originals` and the images in `$SITE/inbox/`.

Scope: Dropbox keeps deleted files for a limited time, and the user can restore them from there (https://help.dropbox.com/delete-restore/recover-deleted-files-folders). The originals also stay in the iPhone Photos library, unless the user removed them.

### Step 9 — Report
End with a short summary:
- The PR link, and a reminder that merging it from the GitHub app publishes the entries.
- `N` entries created in `fonts`, `M` in `streetarts`, with the entry filenames.
- Items flagged for manual follow-up (e.g. streetarts with `artist=unknown` and medium/low confidence — list their entry filenames so the user can revisit).
- **Any EXIF fallback**: which entries, what the script wrote, and what you did about it.
- Skipped files (with reason), and confirmation they are still in the inbox.
- Inbox cleanup: files deleted, files kept, and any deletion that failed, by name. Add how to restore a deleted file: https://help.dropbox.com/delete-restore/recover-deleted-files-folders.
- Any assumption you made because the user's approval didn't cover it.
- Any errors (script failure, patching failure, parse failure, build, push, PR or cleanup failure).

## Constraints and guardrails

- **Never hallucinate artist names.** If a signature is partially visible or you "kind of recognize" the style, that is not high confidence — output `unknown`. The user would rather edit one file later than have a wrong attribution shipped. A sub-agent returning a name at `medium` confidence is a candidate for downgrading to `unknown` — say so in the review table rather than passing it through silently.
- **Look at the image yourself when a call is doubtful.** Sub-agents see one photo with no context and do misread things — an abstract "mosaic pattern" that is actually a word in tiles, a "light fixture" that is actually a welded sculpture. Before presenting the batch, open any item that is `medium` confidence, that you intend to flag, or that the user pushes back on. One `Read` of the preview JPG settles it.
- **Vision sub-agents output YAML only.** No prose, no fences, no "here is the result". If a sub-agent breaks this, retry once, then surface the raw output to the user.
- **Human checkpoint is mandatory before any write.** No branch, no copy into `$SITE/inbox/`, no `npm run`, no file edits before the user has responded to the review prompt.
- **Originals never reach the site repo**, and are never deleted from Dropbox before the PR's branch is confirmed pushed. Only the copies the user agreed to delete do not need a PR.
- **Failed group is isolated.** If the streetarts group fails mid-script, the fonts group (if processed first) stays in the branch; surface what succeeded vs failed. Files that failed stay in the Dropbox inbox.
- **Never touch inbox files this run did not classify.** If new files arrive in the inbox during the run, they are not part of this batch and must survive the cleanup.
- **Changing `scripts/add-items.mjs` is out of scope for an ingest run.** If you find a case the script can't handle, surface it in the report; fix it in a separate change, not silently mid-run.

## Edge cases to handle explicitly

- Inbox empty → exit cleanly with a one-line message.
- **Script fails to read EXIF → do not ship the fallback.** When the script can't extract the shooting date and/or GPS, it substitutes **today's date** plus the placeholders `geo: "0, 0"` and `place: "City, Country"`, and announces it on stdout:
  ```
  Warning: Could not read shooting date for 20261105-3.jpg. Falling back to current date.
    Warning: No GPS data found for 20261105-3.jpg.
  ```
  A fallback date is not cosmetic — the entry is named `<today>-NN` and sorts to the wrong end of the gallery, and `"City, Country"` renders as visible junk. Look for the values in other tags of the original before giving up:
  ```bash
  exiftool -a -G1 -time:all -gps:all "<original>"
  ```
  Usable: `SubSecDateTimeOriginal`, `GPSDateStamp`+`GPSTimeStamp` (UTC, convert with the offset tags), `GPSLatitude`/`GPSLongitude` with their `Ref` tags. **Not** usable: `FileModifyDate` and other file-system dates — in this flow they reflect the upload, not the shot.
  When you find real values, repair the entry:
  1. Rename the entry file and its image to the correct `YYYY-MM-DD-NN`, continuing that date's existing index (check `ls src/content/<collection>/ | grep '^YYYY-MM-DD'`).
  2. Rewrite `pubDate`, `image.file`, and — if the script wrote placeholders — `geo` and `place`. Geo format: `mlat=<lat>&mlon=<lon>#map=19/<lat>/<lon>`. For `place`, query Nominatim the way the script does (same User-Agent, town first).
  3. Verify the referenced image exists on disk before committing.

  **Only use values actually read from the file.** If no usable date exists, leave the fallback date in place and flag the entry loudly in the report and the PR body — never infer coordinates from neighbouring photos or invent a plausible date. If no usable GPS exists, keep `geo: "0, 0"` and set `place` to the town the user gave at approval (Step 4, `place?`); the placeholder `City, Country` never ships. A photo without GPS usually means Location was off in the share sheet's Options: say so.
- `Warning: Could not reverse geocode` with valid GPS → Nominatim was unreachable or rate-limited. Retry that one lookup after a few seconds. If it still fails, do not keep `"City, Country"`: before committing, ask the user for that photo's town and country (give its row number, shooting date and coordinates, which they can open on a map), patch `place` with the answer, and say so in the PR body. Nothing is committed or pushed until they answer.
- Sub-agent classifies as `skip` → leave the file in the inbox, list under "skipped" in the report.
- User overrides a classification (`edit collection=...`) → take it, but open the image first so the report can say what it actually shows. The user knows the location and the medium; the sub-agent saw one frame.
- Same artist signature appearing across multiple photos in a batch → fine; each entry gets its own `tag` independently. If the user edits one, they can specify the same edit for the others in their response.
- An image with multiple distinct works/fonts → the schema is one entry per file; mark it for manual handling in the review table (set `collection: skip` with a note, or let the user decide via `edit`).
- Two inbox files with identical content (the photo was shared twice) → `sameAs` in the check of Step 1; process one, list the other as a copy and propose to delete it.
- Sub-agent timeout or empty reply → retry once, then surface and skip that file.
