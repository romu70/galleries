#!/usr/bin/env node
// Mechanical checks for implementation plans in docs/ (AGENTS.md rules 1, 3, 4, 5).
//
// Usage:
//   node scripts/check-plan.mjs docs/foo-plan.md [...]   check these plans
//   node scripts/check-plan.mjs --changed origin/main     check plans changed since that ref
//   node scripts/check-plan.mjs                           check every non-legacy docs/*-plan.md
//
// What it checks (errors fail the run, warnings do not):
//   sections   the 10 sections of AGENTS.md rule 3, in order, none empty
//   baseline   "main @ <sha>" names a commit that is an ancestor of HEAD
//   hedges     no "should work", "probably", "I believe"... in Current state / Verification
//   decisions  every "Decided by" cell is PROPOSED, or Romu with a source, or cites a file/URL
//   refs       every file:line reference exists at the baseline commit
//   status     an optional "Status: done (PR #N)" line before the first section
//   evidence   every command in the ```evidence block gives the stated count at the
//              baseline commit (committed state, clean worktree). For a plan not marked
//              done, the count is also compared at HEAD (AGENTS.md rule 5): a drift is an
//              error, except with --changed in a PR that also changes files outside docs/
//              (an implementation PR: the plan's own PRs and photo ingests move counts),
//              where it is a warning. A done plan is not compared at HEAD.
//
// Evidence block format (inside "## 10. Evidence log"):
//   ```evidence
//   rg -n 'lang="en"' src → 1
//   git grep -n "BASE_URL" -- src → 7
//   ```
// The count is the number of non-empty output lines. Allowed commands: rg, grep, git grep,
// git ls-files. Commands run without a shell; pipes, redirections, ";", "&" and "$(...)"
// outside quotes are refused, and globs are not expanded (pass a directory, or rg --glob).
// A matching count proves the list is reproducible, not that it is complete or that every
// hit is relevant: that is the reviewer's job (.agents/skills/plan-review).

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const SECTIONS = [
  "goal",
  "baseline",
  "current state",
  "open questions",
  "decisions",
  "out of scope",
  "pr breakdown",
  "verification",
  "risks",
  "evidence log",
];

// Plans written before AGENTS.md (PR #88). Skipped, with a note, until they are rewritten.
export const LEGACY_PLANS = new Set([
  "docs/artist-pages-plan.md",
  "docs/image-loading-plan.md",
  "docs/wall-implementation-plan.md",
]);

const STATUS = /^\s*status\s*:\s*(.*)$/i;
const HEDGES = /\b(should work|should be fine|probably|i believe|i think|likely|seems to|presumably)\b/i;
const ABSOLUTES = /\b(all|every|complete|none|always|never)\b/i;
const FILE_LINE =
  /(?<![\w/.:@-])((?:[\w.\[\]-]+\/)*[\w\[\].-]+\.(?:astro|ts|tsx|mjs|cjs|js|json|md|yml|yaml|css|toml|html))(?::(\d+(?:\s*[-,]\s*\d+)*))/g;
const ALLOWED = [["rg"], ["grep"], ["git", "grep"], ["git", "ls-files"]];

// ---------- small helpers ----------

function git(repo, args, opts = {}) {
  return execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts });
}

function gitOk(repo, args) {
  return spawnSync("git", args, { cwd: repo, stdio: "ignore" }).status === 0;
}

const normalize = (h) => h.replace(/^\s*\d+[.)]?\s*/, "").trim().toLowerCase();

/** Split markdown into H2 sections, keeping line numbers. Fenced code is tracked per line. */
export function parseSections(text) {
  const lines = text.split("\n");
  const sections = [];
  let inFence = false;
  let fenceInfo = "";
  const lineInfo = lines.map((line, i) => {
    const fence = line.match(/^\s*(```+|~~~+)(.*)$/);
    let isFenceLine = false;
    if (fence) {
      isFenceLine = true;
      if (!inFence) { inFence = true; fenceInfo = fence[2].trim(); }
      else { inFence = false; }
    }
    return { n: i + 1, text: line, code: inFence || isFenceLine, fence: inFence && !isFenceLine ? fenceInfo : null };
  });
  for (const l of lineInfo) {
    const h = !l.code && l.text.match(/^##\s+(.*)$/);
    if (h) sections.push({ title: h[1].trim(), key: normalize(h[1]), line: l.n, body: [] });
    else if (sections.length) sections[sections.length - 1].body.push(l);
  }
  return { lines: lineInfo, sections };
}

/** Shell-like tokenizer without a shell: quotes are honoured, unquoted metacharacters refused. */
export function tokenize(cmd) {
  const out = [];
  let cur = "", has = false, i = 0;
  while (i < cmd.length) {
    const c = cmd[i];
    if (c === "'") {
      const j = cmd.indexOf("'", i + 1);
      if (j < 0) throw new Error("unclosed single quote");
      cur += cmd.slice(i + 1, j); has = true; i = j + 1;
    } else if (c === '"') {
      i++;
      while (i < cmd.length && cmd[i] !== '"') {
        if (cmd[i] === "\\" && i + 1 < cmd.length && '"\\$`'.includes(cmd[i + 1])) { cur += cmd[i + 1]; i += 2; }
        else if (cmd[i] === "`" || (cmd[i] === "$" && cmd[i + 1] === "(")) throw new Error("command substitution refused");
        else { cur += cmd[i]; i++; }
      }
      if (i >= cmd.length) throw new Error("unclosed double quote");
      has = true; i++;
    } else if (/\s/.test(c)) {
      if (has) { out.push(cur); cur = ""; has = false; }
      i++;
    } else if (";&|<>`".includes(c) || (c === "$" && cmd[i + 1] === "(")) {
      throw new Error(`unquoted "${c}" refused: one command, no pipes or redirections (the count is computed for you)`);
    } else if (c === "\\" && i + 1 < cmd.length) {
      cur += cmd[i + 1]; has = true; i += 2;
    } else {
      cur += c; has = true; i++;
    }
  }
  if (has) out.push(cur);
  return out;
}

export function parseEvidence(section) {
  const entries = [];
  for (const l of section?.body ?? []) {
    if (l.fence !== "evidence") continue;
    const t = l.text.trim();
    if (!t || t.startsWith("#")) continue;
    const m = t.match(/^(.*\S)\s*(?:→|->)\s*(\d+)\s*$/);
    entries.push(m ? { line: l.n, cmd: m[1], expected: Number(m[2]) } : { line: l.n, bad: t });
  }
  return entries;
}

/** Run one evidence command in dir; returns the count of non-empty output lines. */
export function runEvidence(cmd, dir) {
  const argv = tokenize(cmd);
  const allowed = ALLOWED.some((p) => p.every((w, k) => argv[k] === w));
  if (!allowed) throw new Error(`command not allowed (use rg, grep, git grep or git ls-files): ${argv[0] ?? ""}`);
  const env = { ...process.env, RIPGREP_CONFIG_PATH: "", GIT_PAGER: "cat", LC_ALL: "C" };
  const r = spawnSync(argv[0], argv.slice(1), { cwd: dir, encoding: "utf8", env, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`could not run ${argv[0]}: ${r.error.message}`);
  // rg, grep and git grep exit 1 when nothing matches: that is a count of 0, not an error.
  if (r.status !== 0 && r.status !== 1) throw new Error(`exit ${r.status}: ${(r.stderr || "").trim().split("\n")[0]}`);
  return r.stdout.split("\n").filter((s) => s.trim() !== "").length;
}

/**
 * The optional status line, before the first H2: "Status: done (PR #169)".
 * Returns { done, line, error }. No line means the plan is in progress.
 */
export function parseStatus(text) {
  const { lines, sections } = parseSections(text);
  const end = sections[0]?.line ?? lines.length + 1;
  for (const l of lines) {
    if (l.n >= end) break;
    if (l.code) continue;
    const m = l.text.match(STATUS);
    if (!m) continue;
    const value = m[1].trim();
    if (!/^done\b/i.test(value)) return { done: false, line: l.n, error: `status "${value}": the only status is "Status: done (PR #<number>)"; leave the line out while the plan is in progress` };
    if (!/#\d+/.test(value)) return { done: false, line: l.n, error: 'status "done" needs the PR that finished the plan: "Status: done (PR #<number>)"' };
    return { done: true, line: l.n, error: null };
  }
  return { done: false, line: null, error: null };
}

// ---------- worktrees for the baseline and for HEAD ----------

const worktrees = new Map();
function worktreeAt(repo, rev) {
  const sha = git(repo, ["rev-parse", `${rev}^{commit}`]).trim();
  if (!worktrees.has(sha)) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `plan-${sha.slice(0, 7)}-`));
    git(repo, ["worktree", "add", "--detach", "--quiet", dir, sha]);
    worktrees.set(sha, { dir, repo });
  }
  return { sha, dir: worktrees.get(sha).dir };
}
export function cleanupWorktrees() {
  for (const { dir, repo } of worktrees.values()) {
    spawnSync("git", ["worktree", "remove", "--force", dir], { cwd: repo, stdio: "ignore" });
  }
  worktrees.clear();
}

// ---------- the checks ----------

/**
 * Check one plan. Returns { errors, warnings }, each an array of { line, msg }.
 * opts.repo: repository root. opts.head: revision treated as HEAD (default "HEAD").
 * opts.drift: "error" (default) or "warning", for a count that moved between the baseline
 * and HEAD in a plan not marked done.
 */
export function checkPlan(text, { repo, head = "HEAD", drift = "error" }) {
  const errors = [], warnings = [];
  const err = (line, msg) => errors.push({ line, msg });
  const warn = (line, msg) => warnings.push({ line, msg });
  const { lines, sections } = parseSections(text);
  const byKey = Object.fromEntries(sections.map((s) => [s.key, s]));

  // sections: exactly the 10, in order, none empty
  const keys = sections.map((s) => s.key);
  for (const s of sections) {
    if (!SECTIONS.includes(s.key)) err(s.line, `unexpected section "## ${s.title}" — AGENTS.md rule 3 lists the only H2 sections; use ### inside one of them`);
  }
  const present = keys.filter((k) => SECTIONS.includes(k));
  SECTIONS.forEach((k, i) => {
    if (!keys.includes(k)) err(1, `missing section "## ${i + 1}. ${k}" (AGENTS.md rule 3; write "None" if empty)`);
  });
  const expectedOrder = SECTIONS.filter((k) => present.includes(k));
  if (present.join("|") !== expectedOrder.join("|")) err(sections[0]?.line ?? 1, `sections out of order: ${present.join(" → ")}`);
  for (const s of sections) {
    if (SECTIONS.includes(s.key) && !s.body.some((l) => l.text.trim() !== "")) err(s.line, `section "${s.title}" is empty — write "None"`);
  }

  // status
  const status = parseStatus(text);
  if (status.error) err(status.line, status.error);

  // baseline
  let baseline = null;
  const bl = byKey["baseline"];
  if (bl) {
    const hit = bl.body.find((l) => /main\s*@\s*`?[0-9a-f]{7,40}/.test(l.text));
    if (!hit) err(bl.line, 'baseline must read "Verified against main @ <commit sha> on <YYYY-MM-DD>"');
    else {
      const sha = hit.text.match(/main\s*@\s*`?([0-9a-f]{7,40})/)[1];
      if (!/\d{4}-\d{2}-\d{2}/.test(hit.text)) err(hit.n, "baseline has no date (YYYY-MM-DD)");
      if (!gitOk(repo, ["cat-file", "-e", `${sha}^{commit}`])) err(hit.n, `baseline ${sha} is not a commit in this repository (fetch full history?)`);
      else if (!gitOk(repo, ["merge-base", "--is-ancestor", sha, head])) err(hit.n, `baseline ${sha} is not an ancestor of ${head} — it must be a commit on main`);
      else baseline = sha;
    }
  }

  // hedges and unproven absolutes
  for (const key of ["current state", "verification"]) {
    for (const l of byKey[key]?.body ?? []) {
      if (l.code) continue;
      const prose = l.text.replace(/`[^`]*`/g, "");
      const h = prose.match(HEDGES);
      if (h) err(l.n, `"${h[1]}" in ${key}: verify it or mark it UNVERIFIED: (AGENTS.md rule 1)`);
      const a = key === "current state" && prose.trim().toLowerCase() !== "none" && prose.match(ABSOLUTES);
      if (a && !/`/.test(l.text)) warn(l.n, `"${a[1]}" with no command or file:line on the line (AGENTS.md rule 1)`);
    }
  }

  // decisions: provenance of "Decided by"
  const dec = byKey["decisions"];
  if (dec) {
    const rows = dec.body.filter((l) => !l.code && /^\s*\|.*\|\s*$/.test(l.text));
    const cells = (t) => t.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    const header = rows[0] ? cells(rows[0].text).map((c) => c.toLowerCase()) : [];
    const col = header.findIndex((c) => c.includes("decided by"));
    if (rows.length && col < 0) err(rows[0].n, 'decisions table has no "Decided by" column (AGENTS.md rule 3)');
    for (const r of rows.slice(1)) {
      const c = cells(r.text);
      if (c.every((x) => /^:?-+:?$/.test(x))) continue; // separator row
      const who = c[col] ?? "";
      const ok =
        /^proposed\b/i.test(who) ||
        (/\bromu\b/i.test(who) && (/https?:\/\//.test(who) || /\bchat\b/i.test(who))) ||
        (!/\bromu\b/i.test(who) && (/https?:\/\//.test(who) || /`[^`]+`/.test(who)));
      if (!ok) err(r.n, `decision ${c[0] || "?"}: "Decided by: ${who || "(empty)"}" — use PROPOSED (needs Romu), "Romu — <PR comment URL>" or "Romu — chat <tool> <date>", or cite a file/URL (AGENTS.md rule 3)`);
    }
  }

  // file:line references must exist at the baseline
  if (baseline) {
    const files = git(repo, ["ls-tree", "-r", "--name-only", baseline]).split("\n").filter(Boolean);
    const lineCount = new Map();
    const countLines = (f) => {
      if (!lineCount.has(f)) {
        const body = git(repo, ["show", `${baseline}:${f}`], { maxBuffer: 64 * 1024 * 1024 });
        const n = body.split("\n").length;
        lineCount.set(f, body.endsWith("\n") ? n - 1 : n);
      }
      return lineCount.get(f);
    };
    for (const l of lines) {
      if (l.fence === "evidence") continue; // commands, not references
      for (const m of l.text.replace(/https?:\/\/\S+/g, "").matchAll(FILE_LINE)) {
        const [, ref, nums] = m;
        let target;
        if (ref.includes("/")) target = files.includes(ref) ? ref : null;
        else {
          const same = files.filter((f) => path.posix.basename(f) === ref);
          if (same.length > 1) { warn(l.n, `${ref}:${nums} is ambiguous (${same.length} files) — write the full path`); continue; }
          target = same[0] ?? null;
        }
        if (!target) { err(l.n, `${ref}:${nums} — no such file at baseline ${baseline.slice(0, 7)}`); continue; }
        const max = countLines(target);
        const used = nums.split(/[-,]/).map((s) => Number(s.trim()));
        const bad = used.filter((x) => x < 1 || x > max);
        if (bad.length) err(l.n, `${ref}:${nums} — line ${bad.join(", ")} beyond end of ${target} (${max} lines) at baseline`);
      }
    }
  }

  // evidence: re-run at the baseline and, for a plan not marked done, at HEAD
  const ev = byKey["evidence log"];
  if (ev) {
    const entries = parseEvidence(ev);
    if (!entries.length) err(ev.line, "evidence log has no ```evidence block with `command → count` lines (AGENTS.md rule 4)");
    for (const e of entries.filter((x) => x.bad)) err(e.line, `evidence line is not "command → count": ${e.bad}`);
    const runs = [];
    if (baseline) runs.push(["baseline", worktreeAt(repo, baseline)]);
    const headWt = worktreeAt(repo, head);
    if (!baseline || (!status.done && headWt.sha !== baseline)) runs.push(["HEAD", headWt]);
    for (const e of entries.filter((x) => !x.bad)) {
      for (const [label, wt] of runs) {
        let got;
        try { got = runEvidence(e.cmd, wt.dir); }
        catch (x) { err(e.line, `${x.message} — ${e.cmd}`); break; }
        if (got !== e.expected) {
          if (label === "baseline" || !baseline) {
            err(e.line, `count is ${got} at ${label} ${wt.sha.slice(0, 7)}, plan says ${e.expected} — fix the plan: ${e.cmd}`);
          } else {
            const report = drift === "warning" ? warn : err;
            report(e.line, `count is ${got} at HEAD ${wt.sha.slice(0, 7)}, plan says ${e.expected} — main moved since the baseline: re-run and re-baseline before the next PR of this plan (AGENTS.md rule 5), or mark a finished plan "Status: done (PR #<number>)": ${e.cmd}`);
          }
          break;
        }
      }
    }
  }

  return { errors, warnings };
}

// ---------- CLI ----------

function main(argv) {
  const repo = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  let files;
  let drift = "error";
  const i = argv.indexOf("--changed");
  if (i >= 0) {
    const ref = argv[i + 1];
    if (!ref) { console.error("--changed needs a git ref, e.g. origin/main"); return 2; }
    files = git(repo, ["diff", "--name-only", "--diff-filter=AMR", `${ref}...HEAD`, "--", "docs"]).split("\n").filter((f) => /^docs\/.*-plan\.md$/.test(f));
    const outside = git(repo, ["diff", "--name-only", `${ref}...HEAD`]).split("\n").filter((f) => f && !f.startsWith("docs/"));
    if (outside.length) {
      drift = "warning";
      if (files.length) console.log(`check-plan: this PR also changes ${outside.length} file(s) outside docs/, so a count that moved since a plan's baseline is a warning, not an error.`);
    }
  } else if (argv.length) {
    files = argv.map((f) => path.relative(repo, path.resolve(f)).split(path.sep).join("/"));
  } else {
    files = fs.readdirSync(path.join(repo, "docs")).filter((f) => f.endsWith("-plan.md")).map((f) => `docs/${f}`);
  }
  if (!files.length) { console.log("check-plan: no plan to check."); return 0; }

  let failed = 0;
  try {
    for (const f of files) {
      if (LEGACY_PLANS.has(f)) { console.log(`${f}: skipped (written before AGENTS.md; listed in LEGACY_PLANS)`); continue; }
      const { errors, warnings } = checkPlan(fs.readFileSync(path.join(repo, f), "utf8"), { repo, drift });
      for (const w of warnings) console.log(`${f}:${w.line}: warning: ${w.msg}`);
      for (const e of errors) console.log(`${f}:${e.line}: error: ${e.msg}`);
      console.log(`${f}: ${errors.length} error(s), ${warnings.length} warning(s)`);
      if (errors.length) failed++;
    }
  } finally {
    cleanupWorktrees();
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  process.exitCode = main(process.argv.slice(2));
}
