// Tests for scripts/check-plan.mjs. Run: node --test scripts/
// They use the repository itself: the baseline is the current HEAD commit.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { checkPlan, parseStatus, tokenize, cleanupWorktrees } from "./check-plan.mjs";

const repo = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
const configLines = execFileSync("git", ["show", "HEAD:astro.config.mjs"], { cwd: repo, encoding: "utf8" }).trimEnd().split("\n").length;
after(cleanupWorktrees);

/** A plan that passes every check; each test breaks one thing. */
function plan(over = {}) {
  const s = {
    goal: "Example goal.\n\n- Acceptance: `npm run build` exits 0.",
    baseline: `Verified against main @ ${sha} on 2026-12-07.`,
    current: "- Site URL set in `astro.config.mjs:4` (`git grep -n defineConfig -- astro.config.mjs` → 2 hits).",
    questions: "None",
    decisions:
      "| # | Decision | Decided by | Date | Alternatives rejected |\n|---|---|---|---|---|\n" +
      "| D1 | Keep the base at root. | Romu — https://github.com/romu70/galleries/pull/84 | 2026-12-07 | none |\n" +
      "| D2 | Use rg. | PROPOSED (needs Romu) | 2026-12-07 | grep |\n" +
      "| D3 | Small PRs. | Repo convention (`AGENTS.md`) | 2026-12-07 | one big PR |",
    scope: "None",
    prs: "| PR | Files | Check | Must not break |\n|---|---|---|---|\n| 1 | `x` | build | site |",
    verification: "1. `npm run build` — exit 0. Enforced by `pr-checks.yml`.",
    risks: "None",
    evidence: '```evidence\ngit grep -n "defineConfig" -- astro.config.mjs → 2\n```',
    ...over,
  };
  return `# Example plan
${s.status ? `\n${s.status}\n` : ""}
## 1. Goal
${s.goal}

## 2. Baseline
${s.baseline}

## 3. Current state
${s.current}

## 4. Open questions
${s.questions}

## 5. Decisions
${s.decisions}

## 6. Out of scope
${s.scope}

## 7. PR breakdown
${s.prs}

## 8. Verification
${s.verification}

## 9. Risks
${s.risks}

## 10. Evidence log
${s.evidence}
`;
}
const run = (over) => checkPlan(plan(over), { repo });
const msgs = (r) => r.errors.map((e) => e.msg).join("\n");

test("a complete plan passes", () => {
  const r = run();
  assert.deepEqual(r.errors, [], msgs(r));
});

test("missing and out-of-order sections fail", () => {
  const text = plan().replace("## 9. Risks\nNone\n\n", "").replace("## 4. Open questions", "## 4. Out of scope X").replace("## 6. Out of scope", "## 6. Open questions");
  const r = checkPlan(text, { repo });
  assert.match(msgs(r), /missing section "## 9\. risks"/);
  assert.match(msgs(r), /unexpected section/);
});

test("an empty section fails; 'None' passes", () => {
  assert.match(msgs(run({ risks: "" })), /is empty/);
});

test("baseline must be a real commit with a date", () => {
  assert.match(msgs(run({ baseline: "Verified against main @ deadbee on 2026-12-07." })), /not a commit/);
  assert.match(msgs(run({ baseline: `Verified against main @ ${sha}.` })), /no date/);
});

test("hedges in Current state fail", () => {
  assert.match(msgs(run({ current: "- The build should work on PRs." })), /should work/);
});

test("'Decided by Romu' without a source fails", () => {
  const r = run({ decisions: "| # | Decision | Decided by | Date | Alt |\n|---|---|---|---|---|\n| F1 | X | Romu (PR #87 review) | 2026-12-07 | Y |" });
  assert.match(msgs(r), /decision F1/);
  const ok = run({ decisions: "| # | Decision | Decided by | Date | Alt |\n|---|---|---|---|---|\n| F1 | X | Romu — chat Vibe 2026-12-07 | 2026-12-07 | Y |" });
  assert.deepEqual(ok.errors, [], msgs(ok));
});

test("file:line beyond the end of the file fails", () => {
  const r = run({ current: `- See \`astro.config.mjs:${configLines + 5}\`.` });
  assert.match(msgs(r), /beyond end of astro\.config\.mjs/);
  assert.match(msgs(run({ current: "- See `src/nope.astro:3`." })), /no such file/);
});

test("a wrong evidence count fails", () => {
  assert.match(msgs(run({ evidence: '```evidence\ngit grep -n "defineConfig" -- astro.config.mjs → 5\n```' })), /count is 2 at baseline/);
});

test("evidence with no match counts 0, not an error", () => {
  const r = run({ evidence: '```evidence\ngit grep -n "no-such-string-xyz" -- astro.config.mjs → 0\n```' });
  assert.deepEqual(r.errors, [], msgs(r));
});

test("evidence commands are restricted", () => {
  assert.match(msgs(run({ evidence: "```evidence\nrm -rf src → 0\n```" })), /not allowed/);
  assert.match(msgs(run({ evidence: "```evidence\ngit grep -n x | wc -l → 0\n```" })), /refused/);
  assert.match(msgs(run({ evidence: "No block here." })), /no ```evidence block/);
});

test("tokenize honours quotes and refuses unquoted metacharacters", () => {
  assert.deepEqual(tokenize(`rg -n 'base \\+ "|\\$\\{base\\}/' src`), ["rg", "-n", 'base \\+ "|\\$\\{base\\}/', "src"]);
  assert.deepEqual(tokenize('git grep -n "a b" -- src'), ["git", "grep", "-n", "a b", "--", "src"]);
  assert.throws(() => tokenize("rg x; rm y"), /refused/);
  assert.throws(() => tokenize('rg "$(id)"'), /refused/);
});

test("status line: only 'done' with a PR number", () => {
  assert.deepEqual(parseStatus(plan()), { done: false, line: null, error: null });
  assert.equal(parseStatus(plan({ status: "Status: done (PR #169)" })).done, true);
  assert.match(parseStatus(plan({ status: "Status: done" })).error, /needs the PR/);
  assert.match(parseStatus(plan({ status: "Status: in progress" })).error, /only status/);
  // a "Status:" line inside a section is prose, not the plan's status
  assert.equal(parseStatus(plan({ risks: "Status: in progress" })).error, null);
  assert.match(msgs(run({ status: "Status: done" })), /needs the PR/);
});

// A baseline where a count differs from HEAD: the parent of the commit that added this file.
const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: repo, encoding: "utf8" }).trim() === "true";
const added = shallow ? "" : execFileSync("git", ["log", "--format=%H", "--diff-filter=A", "-n1", "--", "scripts/check-plan.test.mjs"], { cwd: repo, encoding: "utf8" }).trim();
const before = added ? execFileSync("git", ["rev-parse", `${added}^`], { cwd: repo, encoding: "utf8" }).trim() : "";
const drifted = {
  baseline: `Verified against main @ ${before} on 2026-12-07.`,
  current: "- The checker exists: `git ls-files scripts/check-plan.mjs`.",
  evidence: "```evidence\ngit ls-files scripts/check-plan.test.mjs → 0\n```",
};

test("a count that moved since the baseline: error by default, warning for an implementation PR, skipped when done", { skip: !before && "needs full git history" }, () => {
  const strict = run(drifted);
  assert.match(msgs(strict), /count is 1 at HEAD .* main moved since the baseline/);
  const loose = checkPlan(plan(drifted), { repo, drift: "warning" });
  assert.deepEqual(loose.errors, [], msgs(loose));
  assert.match(loose.warnings.map((w) => w.msg).join("\n"), /count is 1 at HEAD/);
  const done = run({ ...drifted, status: "Status: done (PR #1)" });
  assert.deepEqual(done.errors, [], msgs(done));
  assert.deepEqual(done.warnings, []);
});

test("a done plan still checks its counts at the baseline", { skip: !before && "needs full git history" }, () => {
  const r = run({ ...drifted, status: "Status: done (PR #1)", evidence: "```evidence\ngit ls-files scripts/check-plan.test.mjs → 1\n```" });
  assert.match(msgs(r), /count is 0 at baseline/);
});
