// Unit tests for scripts/check-originals.mjs (docs/dropbox-inbox-plan.md, PR 1).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkFiles, dropboxHash, findPublished, runExiftool } from "./check-originals.mjs";

const sha = (b) => createHash("sha256").update(b).digest();
const entry = (file, data) => ({ file, name: file, id: `id:${file}`, size: data.length, content_hash: dropboxHash(data) });

test("dropboxHash hashes the hashes of the 4 MiB blocks", () => {
  const data = Buffer.alloc(4 * 1024 * 1024 + 10, 7);
  const expected = sha(Buffer.concat([sha(data.subarray(0, 4 * 1024 * 1024)), sha(data.subarray(4 * 1024 * 1024))]));
  assert.equal(dropboxHash(data), expected.toString("hex"));
});

test("a complete download has no problem", () => {
  const a = Buffer.from("photo a");
  assert.deepEqual(checkFiles([entry("a.heic", a)], { "a.heic": a }), []);
});

test("a truncated, altered, missing or left-over file is a problem", () => {
  const a = Buffer.from("photo a");
  const m = [entry("a.heic", a)];
  assert.match(checkFiles(m, { "a.heic": a.subarray(0, 3) })[0], /3 bytes/);
  assert.match(checkFiles(m, { "a.heic": Buffer.from("photo b") })[0], /content differs/);
  assert.match(checkFiles(m, {})[0], /not downloaded/);
  assert.match(checkFiles(m, { "a.heic": a, "old.heic": a })[0], /old\.heic: not in the manifest/);
  assert.match(checkFiles([...m, ...m], { "a.heic": a })[0], /listed twice/);
});

test("findPublished: same time and place, same time without a place, same time elsewhere", () => {
  const time = "2026:07:24 12:06:19";
  const published = [
    { id: "here", time, lat: 43.4052083, lon: 3.6999055 },
    { id: "no-place", time },
    { id: "elsewhere", time, lat: 48, lon: 2 },
    { id: "other-time", time: "2026:07:24 12:06:20", lat: 43.4052083, lon: 3.6999055 },
  ];
  assert.deepEqual(findPublished({ time, lat: 43.4052083333, lon: 3.6999055555 }, published), {
    published: ["here"],
    maybePublished: ["no-place"],
  });
  assert.deepEqual(findPublished({ time }, published).maybePublished, ["here", "no-place", "elsewhere"]);
  assert.deepEqual(findPublished({ time: null }, [{ id: "x", time: null }]), { published: [], maybePublished: [] });
});

test("an unreadable photo does not hide the others", { skip: spawnSync("exiftool", ["-ver"]).error && "exiftool is not installed" }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "originals-"));
  try {
    // The smallest valid GIF, and an empty file.
    fs.writeFileSync(path.join(dir, "good.gif"), Buffer.from("R0lGODlhAQABAAAAACw=", "base64"));
    fs.writeFileSync(path.join(dir, "empty.jpg"), "");
    const out = JSON.parse(runExiftool(["-json", "-q", "-r", "-FileType", dir]));
    assert.equal(out.find((x) => x.SourceFile.endsWith("good.gif")).FileType, "GIF");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
