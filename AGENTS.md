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
5. **Decisions** — numbered table: `# | Decision | Decided by (Romu / proposed) | Date | Alternatives rejected and why`.
6. **Out of scope** — what is deliberately not done.
7. **PR breakdown** — small PRs, each buildable and testable alone. For each PR: files touched, the check that proves it works, and what it must not break.
8. **Verification** — exact commands and the expected result. Say which gates CI enforces and which it does not (rule 6).
9. **Risks** — what could go wrong, how it would show, how to roll back.
10. **Evidence log** — the inventory commands you ran (rule 4) with a short excerpt of their output.

## 4. Inventories are generated, never transcribed

When a plan lists occurrences (strings, links, imports, scripts, config values), produce the list with `rg`/`grep`, paste the command in the Evidence log, and give the hit count. Before each implementation PR, re-run the same command and diff it against the plan. If the counts differ, update the plan first.

Domain-specific patterns to search for (i18n strings, date formats, etc.) belong in the plan that needs them, not in this file.

## 5. Plans drift: re-verify before implementing

Before starting a PR from a plan, compare the plan's baseline sha with current `main`. If `main` moved, re-run the Evidence log commands. If a result contradicts the plan, stop, update the plan, and say what changed. Never silently deviate from a plan.

## 6. Verification means commands run, with output

- "Verified" means you ran it in this session and saw the output. Paste the command and the relevant lines.
- Do not claim a CI gate exists without opening `.github/workflows/`. If a gate the plan relies on is not enforced by a workflow, say so and add a PR that adds it.
- `npm run build` must pass locally before a PR is opened; type errors are failures.
- Tests assert invariants (e.g. "no internal link leaves the current locale"), not just one happy path.
- Serve and test on loopback only; never expose a dev server publicly.

## 7. Review is a separate pass

Do not tick your own checklist. After writing a plan or a PR, a second pass reviews it against the code, with no access to the author's reasoning — a new agent session, or Romu. The reviewer:

- re-runs at least the Evidence log commands and every Verification command,
- checks every `path:line` it can reach,
- reports each finding as `claim → evidence found → verdict`.

The author fixes findings and replies to each one in the PR.

## 8. PR conventions

- Branch: `vibe/<short-slug>-<session-suffix>`. One topic per PR; split anything unrelated into its own PR.
- PR description: Summary, Verification (commands run + results; "documentation only" still lists what was checked, e.g. links to other files exist on `main`), Out of scope.
- A doc may only reference files that exist on `main`, or name the open PR that adds them.
- Do not document a known bug as a convention. Fix it in its own PR, or open an issue and link it.
