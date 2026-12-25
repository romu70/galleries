# Implementation plan — Photo inbox in Dropbox instead of GitHub

Revision 1 (2026-12-25): first version, after a test download of one original from Dropbox.

## 1. Goal

Romu's original photos arrive in a Dropbox folder instead of the private repo `romu70/galleries-inbox`, and `gallery-ingest` reads them there. The classification, Romu's approval, the 1600px images and the PR do not change. The end-of-run cleanup moves the processed originals to another Dropbox folder and no longer rewrites a Git history.

Acceptance criteria (each tagged with the PR that delivers it):

- [PR 1] `gallery-ingest` lists `/StreetGalleries/inbox`, downloads each original and checks that its byte size equals the size Dropbox reports, before it reads anything from the file.
- [PR 1] After the ingest PR is pushed, only the originals whose entry is in the pushed commit move to `/StreetGalleries/done`. A skipped, rejected or failed photo, or one that arrived during the run, stays in `inbox`.
- [PR 1] `scripts/guard-ingest.sh` refuses the commit when the folder of downloaded originals is missing or empty (today it skips that check with a message).
- [PR 1] Outside `docs/*-plan.md`, no file of the site repo refers to `galleries-inbox`.
- [PR 1] A photo already on the site is flagged in the approval table (D6).
- [PR 2] One real batch has gone from the iPhone to a merged ingest PR through Dropbox, and its originals are in `done`.

## 2. Baseline

Verified against main @ c36ef13 on 2026-12-25.

## 3. Current state

- `gallery-ingest` needs two clones, the site and the inbox repo (`.claude/skills/gallery-ingest/SKILL.md:12`, `.claude/skills/gallery-ingest/SKILL.md:31`); an iOS Shortcut uploads one commit per photo (`.claude/skills/gallery-ingest/SKILL.md:14`).
- Its cleanup replaces the inbox repo's `main` with one fresh commit and force-pushes it (`.claude/skills/gallery-ingest/SKILL.md:202`, `.claude/skills/gallery-ingest/SKILL.md:216`), because a normal commit would keep the originals in the history (`.claude/skills/gallery-ingest/SKILL.md:203`).
- `scripts/guard-ingest.sh` compares the staged files with the originals of the inbox clone (`scripts/guard-ingest.sh:65`), and skips that comparison when the clone is not found (`scripts/guard-ingest.sh:78`).
- `scripts/setup-env.sh` warns when the inbox clone is missing (`scripts/setup-env.sh:60`), and the dev container clones it (`.devcontainer/devcontainer.json:8`).
- `docs/running-the-skills-here.md` describes the two clones (`docs/running-the-skills-here.md:12`), and `gallery-walls` names the inbox repo once (`.claude/skills/gallery-walls/SKILL.md:208`).
- `scripts/add-items.mjs` reads the site repo's git-ignored `inbox/` (`scripts/add-items.mjs:56`). It does not refer to the inbox repo, so it needs no change.
- Nothing in the repo refers to Dropbox yet: `rg -il dropbox .` → 0 (Evidence log).

External facts (checked on 2026-12-25 in a cloud session, not repo evidence):

- Dropbox test: `IMG_8727.heic`, put by Romu in `/StreetGalleries/inbox`, was downloaded through the Dropbox connector's `download_link`. 1,967,991 bytes, the size Dropbox reports; its Dropbox content hash, computed on the downloaded file, equals the one Dropbox reports. The file is a real HEIC, 2635 × 2091, with shooting date, time offset and GPS position (11.9 m accuracy).
- The same file through `scripts/add-items.mjs streetarts`, in a throwaway copy of the repo: a JPEG of 1600 × 1270 with the right date and GPS position. The place name was not found, because that session could not reach Nominatim.
- Download links are single-use, last 15 minutes at most, and `download_link` takes 25 files at most per call (the connector's tool description). Their host is a random subdomain of `dl.dropboxusercontent.com`, so the cloud environment must allow `*.dl.dropboxusercontent.com`. Romu added it to the "Default" environment. The "Galleries" environment does not have it.
- Both waiting photos are already on the site. The test photo has the same shooting time and GPS position as `2026-07-24-15`, and the one file in the GitHub inbox the same as `2026-07-24-14`.

## 4. Open questions

- **Q1 — processed originals.** Keep them in `/StreetGalleries/done`, or delete them after each run? Proposed: keep them (D3). They use Dropbox space, about 2 MB per photo on the two seen so far, and Romu can empty the folder at any time.
- **Q2 — photos already on the site.** Add a check that flags them in the approval table (D6)? Proposed: yes. Both waiting photos are in that case. Limit: 50 of the 560 published images have no shooting time (`exiftool -r -if 'not $DateTimeOriginal'` on `src/content/*/images`, 2026-12-25), so a copy of those is not flagged.
- **Q3 — the old repo.** Once one real batch has gone through, Romu archives `romu70/galleries-inbox` on GitHub (D7)? Proposed: yes, archive and not delete, so it can come back.

## 5. Decisions

| # | Decision | Decided by | Date | Alternatives rejected and why |
|---|---|---|---|---|
| 1 | Dropbox replaces the GitHub inbox; one system only | Romu — chat Claude 2026-12-25 ("Only one system would be enough", "Use Dropbox for this") | 2026-12-25 | Keep GitHub for Romu's photos and Dropbox for visitors: two systems to maintain |
| 2 | The import reads `/StreetGalleries/inbox` and no other Dropbox folder. A later visitors' folder will sit beside it | PROPOSED (needs Romu). The folder name is the one Romu created | 2026-12-25 | One folder for everyone: a visitor's photo could be published without Romu processing it first |
| 3 | Processed originals move to `/StreetGalleries/done`, matched by Dropbox file id. When the name is taken there, Dropbox renames the file | PROPOSED (needs Romu) — Q1 | 2026-12-25 | Delete them: harder to undo when an entry is wrong |
| 4 | The approval question of Step 4 also says that the approved originals will move to `done`. No second question at cleanup | PROPOSED (needs Romu) | 2026-12-25 | Confirm the cleanup separately, as `docs/running-the-skills-here.md` asks today: the reason was the history rewrite, and a move can be undone |
| 5 | Originals are downloaded to `/tmp/gallery-ingest/originals`, outside the repo. `GALLERIES_INBOX` keeps its name and now points to that folder. The guard fails when the folder is missing or empty | Repo convention — `.claude/skills/gallery-ingest/SKILL.md` ("Originals never go into the site repo") | 2026-12-25 | Download into the site repo's `inbox/`: that is where `add-items` reads, so unapproved photos would be one command away from being processed |
| 6 | Step 1 compares each photo's shooting time (`DateTimeOriginal`) and GPS position with the published images, which keep both when the original had them. A match shows `⚠ already on the site: <id>`; Romu decides | PROPOSED (needs Romu) — Q2 | 2026-12-25 | Skip matches silently: two photos can share a second and a place |
| 7 | After the first real batch, Romu archives `romu70/galleries-inbox` | PROPOSED (needs Romu) — Q3 | 2026-12-25 | Delete it: cannot be undone as easily |
| 8 | Sessions reach Dropbox through the connector on Romu's account. Without it, the skill stops and says so | PROPOSED (needs Romu) | 2026-12-25 | A Dropbox API key in the environment: one more secret to create, store and renew |

## 6. Out of scope

- Photos sent by visitors: the folder, the form, the credit. They come after this.
- Any change to `scripts/add-items.mjs`, the classification or the tags.
- Rewriting older plans that name the inbox repo: they describe their own baseline.

## 7. PR breakdown

**PR 1 — `gallery-ingest` reads Dropbox.** Starts once Q1 to Q3 are answered.
Files:

- `.claude/skills/gallery-ingest/SKILL.md`: project facts and description; Step 0 (the Dropbox connector answers, the site clone is up to date; no inbox clone); Step 1 (list the folder until the last page, download in groups of 25 at most, check each size, keep the map file id → local file, D6); Steps 4 to 6 (paths, D4); Step 7; Step 8 (move by file id, then list both folders to check); Step 9; the guardrails and edge cases that mention the inbox repo or its reset.
- `scripts/guard-ingest.sh`: the originals folder of D5; missing or empty is a failure.
- `scripts/guard-ingest.test.mjs` (new) and `package.json` (added to `test:scripts`): in a temporary Git repo with one staged JSON entry, the guard passes with an originals folder holding a different file, and fails with a missing folder, an empty folder, and a folder holding an identical file.
- `scripts/setup-env.sh`, `.devcontainer/devcontainer.json`: no more inbox clone.
- `docs/running-the-skills-here.md`, `.claude/skills/gallery-walls/SKILL.md`: the new inbox. For an agent without the connector, Romu downloads the photos and the agent reads them from `GALLERIES_INBOX`; Romu moves them to `done`.

Check: `npm run test:scripts`; `rg -l galleries-inbox .` outside the plans returns nothing; Steps 0 to 4 run on `IMG_8727.heic`, which must be flagged as `2026-07-24-15`; then, with Romu's go-ahead, that file moves to `done` and both folders are listed.
Must not break: the approval before any write; originals never in the site repo; `npm run build`.

**Between PR 1 and PR 2, Romu:**

1. Changes the iPhone shortcut: the GitHub upload is replaced by Dropbox's "Save to Dropbox" action, folder `/StreetGalleries/inbox`. UNVERIFIED: how this action behaves on Romu's iOS version, and whether it keeps the location; to verify, send one photo with it and run Step 1. Uploading from the Dropbox app is the fallback.
2. If imports run in the "Galleries" cloud environment, adds `*.dl.dropboxusercontent.com` to its allowed domains.
3. Runs one real batch.

**PR 2 — Close the plan.** `docs/dropbox-inbox-plan.md`: result of the real batch and the status line. Romu archives the old repo (D7).
Check: `npm run check-plans -- docs/dropbox-inbox-plan.md`.

## 8. Verification

1. `npm run check-plans -- docs/dropbox-inbox-plan.md` → no error (CI: `.github/workflows/pr-checks.yml`).
2. `npm run test:scripts` → all pass, the guard's test included from PR 1 (CI: same workflow).
3. `npm run build` → exit 0 (CI: same workflow).
4. `rg -l --hidden -g '!.git' -g '!docs/*-plan.md' galleries-inbox .` → no output after PR 1. Not enforced by CI.
5. The Dropbox steps (list, download, move) are run by hand in PR 1 on the test photo, and their output is pasted in the PR. CI has no access to Dropbox.

## 9. Risks

- **The shortcut strips the location or converts the photo.** Shows as `place?` in the approval table (existing rule, `.claude/skills/gallery-ingest/SKILL.md:106`). Fallback: upload from the Dropbox app.
- **A truncated download.** The size check of Step 1 stops that file before it is read (from PR 1).
- **The connector is signed out or missing.** Step 0 stops before anything is written (from PR 1). Romu reconnects it.
- **The connector covers more than this folder.** The test session could list the root of Romu's Dropbox. The skill names the only two folders it may use, but that is an instruction and not a technical limit.
- **Rollback.** Revert PR 1 and put the GitHub upload back in the shortcut. This works until the old repo is archived, and after it is unarchived.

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
