#!/usr/bin/env node
// Check the original photos downloaded from the Dropbox inbox, before gallery-ingest reads them.
//
// Usage: node scripts/check-originals.mjs [manifest.json]
//   manifest   default /tmp/gallery-ingest/manifest.json, written by the ingest from the Dropbox
//              answers: [{ "file", "name", "id", "size", "content_hash" }], file = local name
//   originals  /tmp/gallery-ingest/originals (INGEST_ORIGINALS sets another folder)
//
// Prints one JSON object: { ok, problems, photos }.
//   problems   a file that is missing, not in the manifest, or whose size or Dropbox content
//              hash differs from the manifest. ok is false and the exit code is 1.
//   photos     per file: real type (null when exiftool cannot read the file), shooting time, whether it has a GPS position, sameAs (an
//              identical file earlier in the batch), published ("same time and place") and
//              maybePublished ("same time", one of the two has no position), as photo ids.
//              A photo published without a shooting time cannot be found this way.
// The GPS position itself is not printed: the output can end up in a public PR.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BLOCK = 4 * 1024 * 1024;
const sha256 = (data) => createHash("sha256").update(data).digest();

/** Dropbox content hash: SHA-256 of the SHA-256 of each 4 MiB block. */
export function dropboxHash(data) {
  const blocks = [];
  for (let i = 0; i < data.length; i += BLOCK) blocks.push(sha256(data.subarray(i, i + BLOCK)));
  return sha256(Buffer.concat(blocks)).toString("hex");
}

/** Compare the manifest with the files on disk ({ name: Buffer }). Returns the problems. */
export function checkFiles(manifest, files) {
  const problems = [];
  const listed = new Set();
  for (const m of manifest) {
    if (listed.has(m.file)) problems.push(`${m.file}: listed twice in the manifest`);
    listed.add(m.file);
    const data = files[m.file];
    if (!data) problems.push(`${m.file}: not downloaded`);
    else if (data.length !== m.size) problems.push(`${m.file}: ${data.length} bytes, Dropbox says ${m.size}`);
    else if (dropboxHash(data) !== m.content_hash) problems.push(`${m.file}: content differs from Dropbox`);
  }
  for (const f of Object.keys(files)) if (!listed.has(f)) problems.push(`${f}: not in the manifest`);
  return problems;
}

// About 1 m: the published image keeps the original's coordinates.
const samePlace = (a, b) => Math.abs(a.lat - b.lat) < 1e-5 && Math.abs(a.lon - b.lon) < 1e-5;
const hasPlace = (x) => Number.isFinite(x.lat) && Number.isFinite(x.lon);

/** Published photos with the shooting time of this one. Same time elsewhere is another photo. */
export function findPublished(photo, published) {
  const same = photo.time ? published.filter((p) => p.time === photo.time) : [];
  return {
    published: same.filter((p) => hasPlace(p) && hasPlace(photo) && samePlace(p, photo)).map((p) => p.id),
    maybePublished: same.filter((p) => !hasPlace(p) || !hasPlace(photo)).map((p) => p.id),
  };
}

/** exiftool exits 1 when one file is unreadable, but still prints the others: keep them. */
export function runExiftool(args) {
  try {
    return execFileSync("exiftool", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
  } catch (e) {
    if (e.status === 1 && e.stdout) return e.stdout;
    throw e;
  }
}

function readExif(target) {
  const args = ["-json", "-n", "-q", "-r", "-FileType", "-DateTimeOriginal", "-GPSLatitude", "-GPSLongitude", target];
  return JSON.parse(runExiftool(args) || "[]")
    .map((x) => ({
      file: path.basename(x.SourceFile),
      id: path.parse(x.SourceFile).name,
      type: x.FileType ?? null,
      time: x.DateTimeOriginal ?? null,
      lat: x.GPSLatitude,
      lon: x.GPSLongitude,
    }));
}

function main() {
  const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const dir = process.env.INGEST_ORIGINALS || "/tmp/gallery-ingest/originals";
  const manifest = JSON.parse(fs.readFileSync(process.argv[2] ?? "/tmp/gallery-ingest/manifest.json", "utf8"));
  const files = Object.fromEntries(fs.readdirSync(dir).map((f) => [f, fs.readFileSync(path.join(dir, f))]));
  const problems = checkFiles(manifest, files);
  let photos = [];
  if (!problems.length && manifest.length) {
    const published = ["fonts", "streetarts"].flatMap((c) => readExif(path.join(site, "src/content", c, "images")));
    const exif = Object.fromEntries(readExif(dir).map((x) => [x.file, x]));
    const first = new Map();
    photos = manifest.map((m) => {
      const x = exif[m.file] ?? { type: null, time: null };
      const sameAs = first.get(m.content_hash) ?? null;
      if (!sameAs) first.set(m.content_hash, m.file);
      return { file: m.file, name: m.name, type: x.type, time: x.time, gps: hasPlace(x), sameAs, ...findPublished(x, published) };
    });
  }
  console.log(JSON.stringify({ ok: !problems.length, problems, photos }, null, 2));
  process.exitCode = problems.length ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
