# Implementation plan — Photo inbox in Dropbox instead of GitHub

Status: done (PR #202)

Revision 4 (2026-12-26): PR 1 merged as PR #202, and the first real batch went through as PR #203. Marked done (AGENTS.md rule 5). Still to do outside the repo: Romu deletes the old inbox repo (D7).
Revision 3 (2026-12-26): Romu answered. Processed originals are deleted, as today, and there is no `done` folder (D3); no iPhone shortcut, the Dropbox share button is enough (D10); Romu deletes the old repo after the test (D7). PR 1, the skill's refactoring, ships with this plan in PR #202, with a new script `scripts/check-originals.mjs`. The guard also accepts `src/lib/countries.mjs`, which the skill stages when a country is new.
Revision 2 (2026-12-25): answers to the separate review of PR #202. The skill calls the guard, each run has its own originals folder, a published copy may also move to `done` (D3), the shortcut is tested before PR 1, the old inbox is checked before it is archived, and nothing sensitive goes in a PR (D9). Q4 added; duplicate check and counts corrected.
Revision 1 (2026-12-25): first version, after a test download of one original from Dropbox.

## 1. Goal

Romu's original photos arrive in a Dropbox folder instead of the private repo `romu70/galleries-inbox`, and `gallery-ingest` reads them there. The classification, Romu's approval, the 1600px images and the PR do not change. The end-of-run cleanup deletes the processed originals from Dropbox and no longer rewrites a Git history.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] `gallery-ingest` lists `/StreetGalleries/inbox`, downloads each original and checks its size and its content hash against what Dropbox reports, before it reads anything from the file.
- [PR 1] After the ingest PR is pushed, an original is deleted from Dropbox in two cases only: its entry is in the pushed commit, or Romu approved it as a copy of a published photo or of another photo of the batch (D3). A skipped, rejected or failed photo, or one that arrived during the run, stays in `inbox`.
- [PR 1] `gallery-ingest` runs `scripts/guard-ingest.sh` before the commit, and the guard refuses the commit when the folder of downloaded originals is missing or empty (today it skips that check with a message).
- [PR 1] Outside `docs/*-plan.md`, no file of the site repo refers to `galleries-inbox`.
- [PR 1] A photo already on the site is flagged in the approval table (D6).
- [PR 2] One real batch has gone from the iPhone to a merged ingest PR through Dropbox, and its originals are gone from the inbox.

## 2. Baseline

Verified against main @ c36ef13 on 2026-12-25.

## 3. Current state

- `gallery-ingest` needs two clones, the site and the inbox repo (`.claude/skills/gallery-ingest/SKILL.md:12`, `.claude/skills/gallery-ingest/SKILL.md:31`); an iOS Shortcut uploads one commit per photo (`.claude/skills/gallery-ingest/SKILL.md:14`).
- Its cleanup replaces the inbox repo's `main` with one fresh commit and force-pushes it (`.claude/skills/gallery-ingest/SKILL.md:202`, `.claude/skills/gallery-ingest/SKILL.md:216`), because a normal commit would keep the originals in the history (`.claude/skills/gallery-ingest/SKILL.md:203`).
- `scripts/guard-ingest.sh` compares the staged files with the originals of the inbox clone (`scripts/guard-ingest.sh:65`), and skips that comparison when the clone is not found (`scripts/guard-ingest.sh:78`).
- The skill does not call that script: Step 6 describes the same checks by hand (`.claude/skills/gallery-ingest/SKILL.md:173`). `docs/running-the-skills-here.md:45` runs it.
- `scripts/setup-env.sh` warns when the inbox clone is missing (`scripts/setup-env.sh:60`), and the dev container clones it (`.devcontainer/devcontainer.json:8`).
- `docs/running-the-skills-here.md` describes the two clones (`docs/running-the-skills-here.md:12`), and `gallery-walls` names the inbox repo once (`.claude/skills/gallery-walls/SKILL.md:208`).
- `scripts/add-items.mjs` reads the site repo's git-ignored `inbox/` (`scripts/add-items.mjs:56`). It does not refer to the inbox repo, so it needs no change.
- Nothing in the repo refers to Dropbox yet: `rg -il dropbox .` → 0 (Evidence log).

External facts (checked on 2026-12-25 in a cloud session, not repo evidence):

- Dropbox test: `IMG_8727.heic`, put by Romu in `/StreetGalleries/inbox`, was downloaded through the Dropbox connector's `download_link`. 1,967,991 bytes, the size Dropbox reports; its Dropbox content hash, computed on the downloaded file, equals the one Dropbox reports. The file is a real HEIC, 2635 × 2091, with shooting date, time offset and GPS position (11.9 m accuracy).
- The same file through `scripts/add-items.mjs streetarts`, in a throwaway copy of the repo: a JPEG of 1600 × 1270 with the right date and GPS position. The place name was found ("Sète, France") once the environment allowed Nominatim.
- Download links are single-use, last 15 minutes at most, and `download_link` takes 25 files at most per call (the connector's tool description). Their host is a random subdomain of `dl.dropboxusercontent.com`, so the cloud environment must allow `*.dl.dropboxusercontent.com`. Romu added it to the "Default" environment. The "Galleries" environment does not have it. The import also needs `nominatim.openstreetmap.org` for the town (`scripts/add-items.mjs:139`), which both environments allow since 2026-12-25.
- Second photo, 2026-12-26: `IMG_8728.heic`, shared by Romu from the iPhone. Same size and content hash as Dropbox reports, HEIC, 1602 × 1752, date and GPS position present. It is already on the site as `2026-07-24-16`.
- Both photos waiting on 2026-12-25 are already on the site. The test photo has the same shooting time and GPS position as `2026-07-24-15`, and the one file in the GitHub inbox the same as `2026-07-24-14`.

## 4. Open questions

None. Romu answered in chat on 2026-12-26: "let's run the same process as of today : we delete the originals once processed" (Q1: D3); "ok, we test everything runs the same with the new dropbox inbox, and i'll delete the inbox repo" (Q3: D7, and the go-ahead for Q2 and Q4 as proposed: D2, D4, D6, D8).

Limit of the check of D6: 50 of the 557 published images have no shooting time (`exiftool -r -if 'not $DateTimeOriginal'` on `src/content/*/images`, 2026-12-25), so a copy of those is not flagged.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Dropbox replaces the GitHub inbox; one system only | Romu — chat Claude 2026-12-25 ("Only one system would be enough", "Use Dropbox for this") | 2026-12-25 | Keep GitHub for Romu's photos and Dropbox for visitors: two systems to maintain |
| 2 | The import reads `/StreetGalleries/inbox` and no other Dropbox folder. A later visitors' folder will sit beside it | Romu — chat Claude 2026-12-26 (go-ahead on the proposals); the folder name is the one Romu created | 2026-12-26 | One folder for everyone: a visitor's photo could be published without Romu processing it first |
| 3 | Originals are deleted from Dropbox, by file id, when their entry is in the pushed commit, or when Romu agreed in Step 4 to delete a copy (already published, or identical to a photo of the batch). "Approve all" never covers a copy, and a batch of copies only needs no PR | Romu — chat Claude 2026-12-26 ("we delete the originals once processed") | 2026-12-26 | Move them to a `done` folder, as revision 2 proposed: Romu keeps today's process |
| 4 | The approval question of Step 4 also says that the originals of approved photos will be deleted, and names the copies. No second question at cleanup | Romu — chat Claude 2026-12-26 (go-ahead on the proposals) | 2026-12-26 | Confirm the cleanup separately, as `docs/running-the-skills-here.md` asked: the reason was the history rewrite, and Dropbox keeps deleted files for a while |
| 5 | Originals are downloaded to a folder outside the repo, `/tmp/gallery-ingest/originals` by default, emptied by Step 1 at the start of a run. Local files are named `01-<name>`, `02-<name>`…, and a manifest keeps their Dropbox ids. `INGEST_ORIGINALS` replaces `GALLERIES_INBOX`, so that an old value pointing to the inbox clone is ignored. The guard fails when the folder is missing or empty | Repo convention — `.claude/skills/gallery-ingest/SKILL.md` ("Originals never go into the site repo") | 2026-12-25 | Download into the site repo's `inbox/`: that is where `add-items` reads, so unapproved photos would be one command away from being processed |
| 6 | Step 1 compares each photo's shooting time (`DateTimeOriginal`) and GPS position with the published images. Same time and position: `⚠ already on the site: <ids>`. Same time, and one of the two has no position: `⚠ maybe already on the site: <ids>`. All the matching ids are listed; Romu decides | Romu — chat Claude 2026-12-26 (go-ahead on the proposals) | 2026-12-26 | Skip matches silently: two photos can share a second and a place |
| 7 | After the first real batch, Romu deletes `romu70/galleries-inbox` | Romu — chat Claude 2026-12-26 ("i'll delete the inbox repo") | 2026-12-26 | Archive it, as revision 2 proposed: Romu prefers to delete it |
| 8 | Sessions reach Dropbox through the connector on Romu's account. Without it, the skill stops and says so | Romu — chat Claude 2026-12-26 (go-ahead on the proposals) | 2026-12-26 | A Dropbox API key in the environment: one more secret to create, store and renew |
| 9 | Download URLs, Dropbox ids and the exact position of an original never go in a commit, a PR or a report. The skill creates no shared link, and deletes only what D3 allows | Repo convention — `.claude/skills/gallery-ingest/SKILL.md` (the site repo is public) | 2026-12-25 | Paste the raw output as proof: an unused download URL gives the original to anyone who has it |
| 10 | No iPhone shortcut: Romu shares the photos to `/StreetGalleries/inbox` with the iPhone's Dropbox share button | Romu — chat Claude 2026-12-26 ("the share to dropbox feature is provided out of the box") | 2026-12-26 | A new shortcut with "Save to Dropbox", as revision 2 proposed: one more thing to set up |

## 6. Out of scope

- Photos sent by visitors: the folder, the form, the credit. They come after this.
- Any change to `scripts/add-items.mjs`, the classification or the tags.
- Rewriting older plans that name the inbox repo: they describe their own baseline.

## 7. PR breakdown

**PR 1 — `gallery-ingest` reads Dropbox.** Done: PR #202, with this plan.
Files:

- `.claude/skills/gallery-ingest/SKILL.md`: Step 0 (Dropbox tools, network), Step 1 (list, download, check), Step 4 (what is deleted), Step 6 (runs the guard), Step 8 (deletes by file id, then lists the folder again), and the facts, guardrails and edge cases that mentioned the inbox repo.
- `scripts/check-originals.mjs` and its test (new): sizes and Dropbox content hashes against the manifest, real type, shooting time, copies (D6).
- `scripts/guard-ingest.sh` and its test (new): the originals folder of D5; missing or empty is a failure.
- `package.json` (both tests in `test:scripts`), `scripts/setup-env.sh` and `.devcontainer/devcontainer.json` (no inbox clone), `docs/running-the-skills-here.md`, `.claude/skills/gallery-walls/SKILL.md`.

Check: `npm run test:scripts`; the command of Verification 4; Steps 0 to 4 on the real inbox; Steps 6.3 to 6.8 in a throwaway copy of the repo.
Must not break: the approval before any write; originals never in the site repo; `npm run build`.

**Between PR 1 and PR 2, Romu:**

1. Shares photos to Dropbox only, and no longer to the GitHub inbox.
2. If imports run in the "Galleries" cloud environment, adds `*.dl.dropboxusercontent.com` to its allowed domains.
3. Runs one real batch with at least one photo that is not on the site yet: its entry must be published and its original gone from the inbox.

**PR 2 — Close the plan.** `docs/dropbox-inbox-plan.md`: result of the real batch and the status line. Before Romu deletes the old repo (D7), a session lists its `inbox/` and compares each file with the site (D6): a photo that is not published goes to Dropbox first.
Result, 2026-12-26: one photo shared from the iPhone, `IMG_8731.heic`. In a first run Romu skipped it: nothing was published and the file stayed in Dropbox. In the second run Romu approved it: published as `streetarts/2026-07-24-19` (PR #203, merged), and its original deleted from Dropbox once the branch was pushed. Before that, a copy already on the site, `IMG_8728.heic`, was flagged and deleted with Romu's yes. The old repo's `inbox/` held one photo, already published as `2026-07-24-14`: nothing to move.
Check: `npm run check-plans -- docs/dropbox-inbox-plan.md`.

## 8. Verification

1. `node scripts/check-plan.mjs --changed origin/main` → no error (CI: `.github/workflows/pr-checks.yml`). In PR 1 it warns about the Evidence log counts that this PR moves.
2. `npm run test:scripts` → all pass, the guard's test included from PR 1 (CI: same workflow).
3. `npm run build` → exit 0 (CI: same workflow).
4. `rg -l --hidden -g '!.git' -g '!docs/*-plan.md' galleries-inbox .` → no output after PR 1. Not enforced by CI.
5. The Dropbox steps (list, download, delete) are run by hand in PR 1 on the test photo, and the PR gives file names, sizes and results only (D9). CI has no access to Dropbox.

## 9. Risks

- **Sharing strips the location or converts the photo.** Shows as `place?` in the approval table (existing rule, `.claude/skills/gallery-ingest/SKILL.md:106`). Both photos shared so far kept date and location.
- **A wrong deletion.** Dropbox keeps deleted files for a limited time (https://help.dropbox.com/delete-restore/recover-deleted-files-folders), and the iPhone library has the original.
- **A truncated download.** The size and hash checks of Step 1 stop that file before it is read (from PR 1).
- **The connector is signed out or missing.** Step 0 stops before anything is written (from PR 1). Romu reconnects it.
- **The connector covers more than this folder.** The test session could list the root of Romu's Dropbox. The skill names the only folder it may use, but that is an instruction and not a technical limit.
- **Rollback.** Revert PR 1 and share the photos to the GitHub inbox again. This works until Romu deletes the old repo; after that, the repo has to be created again.

## 10. Evidence log

```evidence
rg -l --hidden -g "!.git" -g "!docs/*-plan.md" galleries-inbox . → 6
rg -l --hidden -g "!.git" -g "!docs/*-plan.md" INBOX . → 4
rg -n INBOX .claude/skills/gallery-ingest/SKILL.md → 12
rg -n inbox .claude/skills/gallery-ingest/SKILL.md → 35
rg -n "force-with-lease" .claude/skills docs/running-the-skills-here.md → 2
rg -n "galleries-inbox" scripts/add-items.mjs → 0
rg -il --hidden -g "!.git" -g "!docs/dropbox-inbox-plan.md" dropbox . → 0
```

The first command searches by name, the second by variable. The 4 files of the second are all in the first. The first also finds `.claude/skills/gallery-walls/SKILL.md` and `.devcontainer/devcontainer.json`, which name the repo without the variable. PR 1 changes the 6 files. The 35 `inbox` lines of the skill are real hits to read one by one: some mean the site repo's own `inbox/` folder, which stays.
