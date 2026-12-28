// Tests of scripts/guard-ingest.sh on a throwaway Git repo (docs/dropbox-inbox-plan.md, PR 1).
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cleanPhotos } from "./photo-metadata.mjs";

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

test("fails when a staged photo carries the phone model, passes once cleaned", { skip: spawnSync("exiftool", ["-ver"]).error && "exiftool is not installed" }, () => {
  const photo = path.join(repo, "src/content/streetarts/images/p.jpg");
  const dir = originals("photo", { "IMG 1.heic": "original" });
  fs.mkdirSync(path.dirname(photo), { recursive: true });
  fs.copyFileSync(path.resolve(path.dirname(GUARD), "../src/content/streetarts/images/2025-07-13-09.jpg"), photo);
  execFileSync("exiftool", ["-q", "-overwrite_original", "-Model=iPhone", photo]);
  execFileSync("git", ["add", "-f", photo], { cwd: repo });
  const r = guard(dir);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /IFD0:Model/);
  cleanPhotos([photo]);
  assert.equal(guard(dir).status, 1, "cleaned on disk but not staged again");
  execFileSync("git", ["add", "-f", photo], { cwd: repo });
  const cleaned = guard(dir);
  assert.equal(cleaned.status, 0, cleaned.stderr);
  execFileSync("git", ["rm", "-q", "-f", "--cached", photo], { cwd: repo });

  const upper = path.join(path.dirname(photo), "q r.JPG");
  fs.copyFileSync(photo, upper);
  execFileSync("exiftool", ["-q", "-overwrite_original", "-Model=iPhone", upper]);
  execFileSync("git", ["add", "-f", upper], { cwd: repo });
  assert.match(guard(dir).stderr, /IFD0:Model/, "an upper-case extension is checked too");
  execFileSync("git", ["rm", "-q", "-f", "--cached", upper], { cwd: repo });
});

test("reads /tmp/gallery-ingest/originals by default", () => {
  assert.match(fs.readFileSync(GUARD, "utf8"), /INGEST_ORIGINALS:-\/tmp\/gallery-ingest\/originals\}/);
});
