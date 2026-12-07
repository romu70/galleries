# AGENTS.md — working agreements for this repo

This file hardens how plans are written and how work is verified. It applies to any plan added under `docs/` and to the PRs that implement it.

## Writing plans

Every plan document in `docs/` must contain, in order:

1. **Goal** — one paragraph, including the acceptance criteria (e.g. "every PR must be tested, must build, and the site must stay usable").
2. **Current state — verified** — every factual claim backed by a `file:line` that was actually checked, or by the output of a command that was actually run. Anything not checked must be marked `not verified — confirm during implementation`. Never assert from memory.
3. **Decisions** — a numbered decision table (like `docs/artist-pages-plan.md` and `docs/french-language-plan.md`).
4. **Out of scope** — stated explicitly.
5. **PR breakdown** — small PRs, each independently buildable and testable, following the repo convention.
6. **Verification** — exact commands to run and the expected result, including CI. If a requirement ("must build on the PR") is not enforced by a workflow, say so and add the workflow in the plan.
7. **Review checklist** — the checks a reviewer (human or agent) must pass before merging.

## Inventories are mechanical, not visual

When a plan enumerates hardcoded strings, links, date formats, or scripts, generate the list with `grep`/`rg` and paste or summarize the command used. Do not transcribe by reading files. Re-run the inventory before each PR and diff it against the plan. Typical patterns:

- Hardcoded user-facing text and template literals in `.astro` frontmatter and `<script>` blocks (`textContent =`, `alert(`, backtick strings).
- Date formatting: `toLocaleDateString`, `toISOString`.
- Internal links: `base +`, `${base}/`, `BASE_URL`, `href={` — check each one is locale-aware when i18n is involved.
- Server-side vs browser-side strings: anything set inside a `<script>` block cannot be reached by server-side helpers; the plan must say how those strings get their text (e.g. a JSON `<script type="application/json">` payload).

## Self-review before delivering

Before handing over a plan or a PR, re-read it with this checklist and fix what it catches:

- [ ] Every claim has a `file:line` or a command output behind it; unverified items are marked as such.
- [ ] The string/link inventory was generated mechanically, not by eye.
- [ ] Edge cases are covered: empty states, pluralisation rules of the target language, locale leaks (links leaving `/fr/`), accessibility labels.
- [ ] The verification section names commands that were run, with their results — not intentions.
- [ ] CI actually enforces the stated gates (build on PRs, tests), or the plan adds the missing workflow.
- [ ] Out-of-scope is explicit, so reviewers know what was deliberately not done.

## PR conventions

- Work on a `vibe/<short-slug>-8da888` branch; open a draft PR early and iterate on review comments there.
- `npm run build` (`astro check && astro build`) must pass on every PR; type errors (e.g. a missing dictionary key typed as `Record<keyof typeof en, string>`) are build failures, not warnings.
- Tests must assert invariants (e.g. "links from `/fr/` stay under `/fr/`"), not only happy paths. Serve built `dist/` at the root `/` — the site has been served from the root since PR #84; `BASE_PATH = "/galleries/"` in older scripts is outdated.
- Serve and test locally on loopback only; never expose the sandbox or a dev server publicly.
