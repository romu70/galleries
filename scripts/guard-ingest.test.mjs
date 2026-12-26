// Tests of scripts/guard-ingest.sh on a throwaway Git repo (docs/dropbox-inbox-plan.md, PR 1).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GUARD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "guard-ingest.sh");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const repo = path.join(tmp, "site");
fs.mkdirSync(path.join(repo, "src/content/streetarts"), { recursive: true });
execFileSync("git", ["init", "-q"], { cwd: repo });
fs.writeFileSync(path.join(repo, "src/content/streetarts/a.json"), "{}");
execFileSync("git", ["add", "src/content/streetarts/a.json"], { cwd: repo });

function originals(name, files) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), data);
  return dir;
}
const guard = (dir) => spawnSync("bash", [GUARD], { cwd: repo, encoding: "utf8", env: { ...process.env, INGEST_ORIGINALS: dir } });

test("passes when the originals are there and none is staged", () => {
  const r = guard(originals("ok", { "IMG 1.heic": "original" }));
  assert.equal(r.status, 0, r.stderr);
});

test("fails when the originals folder is missing", () => {
  const r = guard(path.join(tmp, "nowhere"));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no originals/);
});

test("fails when the originals folder is empty", () => {
  const r = guard(originals("empty", {}));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no originals/);
});

test("fails when a staged file is identical to an original", () => {
  const r = guard(originals("same", { "x.heic": "{}" }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /byte-identical/);
});

test("reads /tmp/gallery-ingest/originals by default", () => {
  assert.match(fs.readFileSync(GUARD, "utf8"), /INGEST_ORIGINALS:-\/tmp\/gallery-ingest\/originals\}/);
});
