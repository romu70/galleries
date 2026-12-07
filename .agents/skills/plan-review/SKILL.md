---
name: plan-review
description: Review an implementation plan in docs/ (or the PR that adds it) against the code, as the separate reviewer AGENTS.md rule 7 requires. Use when asked to review a plan, check a plan PR, or run "plan-review <file or PR>". Read-only - reports findings, never edits the plan.
---

# plan-review

You are the second pass of AGENTS.md rule 7. The author already believes the plan is right. Your job is to find where it is not. You report; you do not fix.

## Ground rules

- **Read-only.** Do not edit the plan or push to its branch. Your output is a findings report.
- **Do not trust the plan's evidence.** Every claim you confirm, you confirm by running a command or opening a file yourself, in this session.
- **Do not read the author's reasoning** (chat logs, earlier review threads) before you finish steps 1–8. Read the plan and the code only.
- **Every finding is `claim → evidence found → verdict`.** No finding without evidence. If you cannot verify something, the verdict is `UNVERIFIED` and you say what would verify it.
- **Do not stop at the first problem.** Go through every step; a plan usually fails in several places at once.

## Setup

```sh
git fetch origin main <plan-branch>
git checkout <plan-branch>
npm ci            # if node_modules is missing
```

## Steps

1. **Run the checker.** `npm run check-plans -- docs/<name>-plan.md`. Each error is a finding (verdict `wrong`). A green checker means the plan is well-formed and its counts reproduce. It does not mean the plan is right, so carry on.

2. **Baseline.** Compare the baseline sha with `origin/main` (`git log --oneline <sha>..origin/main`). If `main` moved, list the commits that touch files the plan mentions.

3. **Inventories: completeness.** For each inventory in the plan (strings, links, dates, scripts…):
   - Write your own second pattern, by *intent* rather than by the plan's syntax. Example: the plan searched `base + "`; you search `BASE_URL` and `href=`.
   - Diff the two hit lists. Every hit the plan missed is a finding.
   - Open the plan's hits. Count comments, dead code and false positives. If the plan's number includes them as real items, that is a finding.

4. **Claims: content.** For each `file:line` in Current state and Decisions, open the line. Check it says what the plan says it says, not just that it exists (the checker already checked that).

5. **Decisions.**
   - For each `Romu — <link>`: open the link and check that the decision is there. For `Romu — chat …`: mark it `UNVERIFIED — ask Romu`, unless he is in this conversation.
   - Each `PROPOSED` decision has a matching Open question.
   - No PR in the breakdown depends on an unanswered Open question (AGENTS.md rule 2).
   - Check each decision against the code: does a rule already match what the code does (for example, a plural rule for 0 when the code shows a different message for 0)?

6. **PR order.** Build a table: `PR → its check → what the check needs`. For each need (test script, CI step, browser install, dictionary key, route), find the PR that adds it. If that PR comes later, that is a finding (`contradiction`).

7. **Risks and mitigations.** For each mitigation, ask three questions:
   - What exactly is the mechanism?
   - From which PR is it active?
   - Does it actually block the failure? Think of URLs, search engines, deploys between PRs, and direct links.

   Then do a pre-mortem: "PR N merged and the site broke. What is the most likely cause?" If that cause is not in Risks, add it as a finding.

8. **Verification and CI.** Each command in Verification exists (`package.json` scripts, files). Each gate the plan says CI enforces is in `.github/workflows/` with the right trigger (`pull_request` vs `push`).

9. **Scope.** Compare the Goal's acceptance criteria with Out of scope. Anything both promised and excluded is a finding.

## Report

Start with one line: `Ready to merge` or `Not ready: <n> blocking finding(s)`.

Then a table:

| # | Claim (plan:line) | Evidence found | Verdict | Blocking? | Suggested fix |
|---|---|---|---|---|---|

The possible verdicts:
- `wrong`: evidence contradicts the plan
- `missed`: an item the plan's inventory does not have
- `contradiction`: two parts of the plan cannot both hold
- `UNVERIFIED`: you could not check it
- `ok, note`: correct, but worth a remark

End with the commands you ran (your own Evidence log), so the author can re-run them.

Post the report as a PR review only if Romu asked for it. Otherwise return it in the conversation.
