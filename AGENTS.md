# AGENTS.md — how agents work in this repo

These rules apply to every agent (Mistral Vibe, Claude, others) that writes a plan under `docs/` or opens a PR. When a rule and your instinct disagree, the rule wins. When a rule and Romu's message disagree, Romu wins.

## 1. Core principle: evidence, not recall

You do not know what the code says until you have run a command that shows it. Your memory of a file, of a previous session, or of "how Astro projects usually work" is not evidence.

- Every factual claim about the repo carries its evidence: `path:line` you opened in this session, or a command you ran and its output.
- A claim without evidence is written as `UNVERIFIED:` followed by how to verify it. Never leave it unmarked.
- Words like "all", "every", "complete", "none", "always" need a command whose output proves them (e.g. a `rg` count). Otherwise drop the word.
- "Should work", "probably", "I believe" are not allowed in a Current state or Verification section. Either verify, or mark `UNVERIFIED:`.

## 2. Ambiguity: ask, do not guess

- If the request can be read two ways, or a decision belongs to Romu (UX, wording, scope, naming, anything visible on the site), list it under **Open questions** and stop before writing the PR breakdown that depends on it.
- You may propose an answer, labelled `PROPOSED (needs Romu)`. A proposed decision is not a decision.

## 3. Plan structure

Every plan in `docs/` has these sections, in this order. A section with nothing in it says "None" — it is never omitted.

1. **Goal** — one paragraph, plus acceptance criteria a reviewer can check (observable behaviour, not intentions).
2. **Baseline** — `Verified against main @ <commit sha> on <date>`. All evidence in the plan refers to that commit.
3. **Current state** — what exists today, each line with its evidence (rule 1).
4. **Open questions** — see rule 2.
5. **Decisions** — numbered table: `# | Decision | Decided by | Date | Alternatives rejected and why`. "Decided by" is one of:
   - `PROPOSED (needs Romu)`,
   - `Romu — <link to the PR comment>` or `Romu — chat <tool> <YYYY-MM-DD>` (where he said it, so a reviewer can trace it),
   - for anything else, a cited file or URL, e.g. ``Repo convention — `AGENTS.md` rule 8``.
6. **Out of scope** — what is deliberately not done.
7. **PR breakdown** — small PRs, each buildable and testable alone. For each PR: files touched, the check that proves it works, and what it must not break. A PR's check may only use what exists once that PR and the ones before it are merged: a test script, a CI step, a browser install. If the check needs something a later PR adds, move it earlier.
8. **Verification** — exact commands and the expected result. Say which gates CI enforces and which it does not (rule 6).
9. **Risks** — what could go wrong, how it would show, how to roll back. A mitigation states the mechanism and from which PR it is active ("hidden until PR 4" is not a mechanism if the pages are already built and linked from PR 1).
10. **Evidence log** — the inventory commands you ran (rule 4), in an ```` ```evidence ```` block, one `command → count` per line, plus a short excerpt of the output where it helps.

## 4. Inventories are generated, never transcribed

When a plan lists occurrences (strings, links, imports, scripts, config values), produce the list with `rg`/`grep`, paste the command in the Evidence log, and give the hit count. Before each implementation PR, re-run the same command and diff it against the plan. If the counts differ, update the plan first.

- **Two patterns, not one.** Search once by syntax (`base + "`) and once by intent (`BASE_URL`, `href=`). Put both in the Evidence log. If the counts differ, explain every hit that is in one list and not the other.
- **Read the hits.** A count includes comments, dead code and false positives. Say how many hits are real, and list the ones you excluded and why.
- **Format.** In the ```` ```evidence ```` block, the count is the number of non-empty output lines. Allowed commands: `rg`, `grep`, `git grep`, `git ls-files`. No pipes, redirections or shell globs (pass a directory, or `rg --glob`). The checker (rule 6) re-runs each line.

Domain-specific patterns to search for (i18n strings, date formats, etc.) belong in the plan that needs them, not in this file.

## 5. Plans drift: re-verify before implementing

Before starting a PR from a plan, compare the plan's baseline sha with current `main`. If `main` moved, re-run the Evidence log commands. If a result contradicts the plan, stop, update the plan, and say what changed. Never silently deviate from a plan.

When the last PR of a plan is merged, add `Status: done (PR #<number>)` under the plan's title, before section 1. A done plan describes its baseline and is no longer re-baselined: the checker still verifies its counts at the baseline, but stops comparing them with `main`. To restart work on a done plan, remove the line and re-baseline.

## 6. Verification means commands run, with output

- "Verified" means you ran it in this session and saw the output. Paste the command and the relevant lines.
- Do not claim a CI gate exists without opening `.github/workflows/`. If a gate the plan relies on is not enforced by a workflow, say so and add a PR that adds it.
- `.github/workflows/pr-checks.yml` runs on every PR to `main`: `npm run build`, `npm run test:scripts`, and `scripts/check-plan.mjs` on the plans the PR changes. The checker verifies the sections, the baseline commit, hedge words, "Decided by" sources, every `file:line` against the baseline, and re-runs the Evidence log at the baseline and, for a plan not marked done, at HEAD. A count that moved since the baseline is an error in a PR that changes only `docs/` (a plan must be current when it is proposed or revised alone), and a warning in a PR that also changes other files (the plan's own PRs and photo ingests move counts). Read the warning: rule 5 still applies before the next PR of the plan.
- Before opening a plan PR, run `npm run check-plans -- docs/<name>-plan.md` and fix every error. A green checker proves the plan is well-formed and its counts reproduce. It does not prove the plan is right: that is rule 7.
- `npm run build` must pass locally before a PR is opened; type errors are failures.
- Tests assert invariants (e.g. "no internal link leaves the current locale"), not just one happy path.
- Serve and test on loopback only; never expose a dev server publicly.

## 7. Review is a separate pass

Do not tick your own checklist. After writing a plan or a PR, a second pass reviews it against the code, with no access to the author's reasoning — a new agent session, or Romu. The reviewer follows the `plan-review` skill (`.agents/skills/plan-review/SKILL.md`) and:

- re-runs at least the Evidence log commands and every Verification command,
- checks every `path:line` it can reach,
- reports each finding as `claim → evidence found → verdict`.

The author fixes findings and replies to each one in the PR.

## 8. PR conventions

- Branch: `vibe/<short-slug>-<session-suffix>`. One topic per PR; split anything unrelated into its own PR.
- PR description: Summary, Verification (commands run + results; "documentation only" still lists what was checked, e.g. links to other files exist on `main`), Out of scope.
- A doc may only reference files that exist on `main`, or name the open PR that adds them.
- Do not document a known bug as a convention. Fix it in its own PR, or open an issue and link it.
