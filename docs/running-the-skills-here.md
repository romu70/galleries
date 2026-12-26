# Running the skills in a plain agent session

How to run the behavior described by `.claude/skills/gallery-ingest`,
`.claude/skills/gallery-walls` and `.claude/skills/artist-bio` outside a Claude
Code cloud session — e.g. in any agent environment with a shell, `gh`, and
image reading. The `SKILL.md` files remain the behavior spec; this page is the
plumbing around them.

## Prerequisites

- Linux session with **network access** (apt, npm, OpenStreetMap Nominatim, GitHub API).
- A clone of `galleries` (this repo).
- For `gallery-ingest`, the user's Dropbox connector. An agent without it cannot
  list or delete the inbox: the user downloads the photos into
  `/tmp/gallery-ingest/originals` (or the folder named by `GALLERIES_INBOX`), and
  deletes the processed ones from Dropbox afterwards. The download check of
  Step 1 needs Dropbox's sizes and hashes, so it is skipped in that case.
- The agent can read images (for classification and contact-sheet review) and the
  user can approve in chat — that chat approval is the mandatory human checkpoint
  from the skills.

## Bootstrap (once per session)

```bash
scripts/setup-env.sh
```

Idempotent: installs `exiftool`, ImageMagick (`convert`), `heif-convert`, `curl`
via apt (needs root or sudo), runs `npm ci` if `node_modules` is missing.

## Running gallery-ingest

Say "process the inbox" (or equivalent). The agent follows `SKILL.md`:

1. Downloads the photos of the Dropbox folder `/StreetGalleries/inbox`, checks
   them with `scripts/check-originals.mjs`, previews them, classifies each one. There are no
   spawned sub-agents here — the agent reads the preview JPGs itself using the
   exact output contract in
   [`.claude/skills/gallery-ingest/classify-prompt.md`](../.claude/skills/gallery-ingest/classify-prompt.md).
2. Presents the batch table **in chat** and waits. No writes happen before the
   user's answer.
3. On approval: branch `ingest/<YYYY-MM-DD>-<HHMM>`, stage into the git-ignored
   `inbox/`, run `npm run add-items -- <collection>` per collection, patch the
   `tag` fields, `npx astro build`, then `npm run walk-distances` (walking
   distances between the places of the map; if it fails, carry on without it).
4. After staging and before committing, run the guard:

   ```bash
   scripts/guard-ingest.sh
   ```

   It refuses the commit if any staged file is outside
   `src/content/{fonts,streetarts}/` (`src/data/walk-distances.json` and
   `src/lib/countries.mjs` excepted),
   is not a ≤1600px JPEG, or is byte-identical
   (SHA-256) to an inbox original, or if there is no original to compare with. `.gitignore` already blocks image files
   everywhere else as a second layer.
5. Commit only the new entries and images (never `git add -A`), push, open the PR
   via the REST API:

   ```bash
   gh api repos/romu70/galleries/pulls -f base=main -f head=<branch> \
     -f title="<commit subject>" -F body=@/tmp/gallery-ingest/pr-body.md --jq .html_url
   ```

6. Only after the branch is confirmed pushed: delete the processed originals from
   the Dropbox inbox, by file id. The batch approval covers it.

## Running gallery-walls

Say "process walls", "run gallery-walls", "review wall `<id>`", or send photos
of one wall. The agent drives `scripts/walls.mjs` (`status`, `batch`, `near`,
`sheet`, `review`, `apply`, `check` — see the header of `scripts/walls.mjs`) and
shows contact sheets inline in chat for the user's per-group decisions. Before
committing: `npx astro build` must pass and `node scripts/walls.mjs check` must
print `"ok": true`. Same branch/PR flow as above (`walls/<YYYY-MM-DD>-<HHMM>`).

## Running artist-bio

Say "here is the bio for <artist>" (or equivalent) and paste the raw bio.
The agent follows `.claude/skills/artist-bio/SKILL.md`: clean the URLs out of
the bio, move the Website/Instagram lines into link buttons, write the bio plus
its French translation to `src/content/artists/<slug>.json` (slug from the
street-art tag casing), run `npm run build` and `npm run test:scripts`, then
branch, push and open a draft PR. Only the new artist file is committed —
never `git add -A`.

## Safety rails (do not bypass)

- Human approval in chat before **any** write (branch, copy, script run, PR).
- Originals never enter the public site repo — enforced by `guard-ingest.sh` and `.gitignore`.
- Never `git add -A` / `git add -f`; stage explicit paths only.
- Never guess artist names; `unknown` beats a wrong attribution.
- One run, one PR. Only originals whose entry is pushed, or copies the user agreed
  to delete, are deleted from Dropbox.
- No Dropbox link or file id in a commit, a PR or a comment.

## Note on sandboxed environments

An offline sandbox cannot run `scripts/setup-env.sh` (apt/npm need network) or
`npm run add-items` fully; in that case run the bootstrap in any networked Linux
session and use the sandbox for the read-only steps (`walls.mjs status/near/review`).
