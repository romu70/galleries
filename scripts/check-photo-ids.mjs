#!/usr/bin/env node
// Photo ids are permanent URLs (docs/photo-pages-plan.md, decisions 2 and 18):
// /streetart/<id>/ and /fonts/<id>/, where <id> is the entry's file name.
// Until a "photo removed" page exists, a change may add or edit photo entries,
// never delete or rename one: a sent link would break.
//
// Usage:
//   node scripts/check-photo-ids.mjs --base origin/main
//
// Compares the entries at the merge base of <base> and HEAD with the entries at
// HEAD (committed state). Fails, naming the ids, when an id present at the
// merge base is gone at HEAD. The merge base, not <base> itself: photos added
// to main after the branch was cut are not "removed" by the branch.

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Folder → collection, and the extension of its entries (src/content.config.ts).
export const COLLECTIONS = [
  { name: "streetarts", dir: "src/content/streetarts/", ext: ".json" },
  { name: "fonts", dir: "src/content/fonts/", ext: ".md" },
];

/** "src/content/fonts/2020-03-28-1.md" → { collection: "fonts", id: "2020-03-28-1" }; anything else → null. */
export function photoId(file) {
  for (const { name, dir, ext } of COLLECTIONS) {
    if (file.startsWith(dir) && file.endsWith(ext)) {
      return { collection: name, id: file.slice(dir.length, -ext.length) };
    }
  }
  return null;
}

/** Entries listed in baseFiles and missing from headFiles, sorted. */
export function findRemovedIds(baseFiles, headFiles) {
  const key = (p) => `${p.collection}/${p.id}`;
  const head = new Set(headFiles.map(photoId).filter(Boolean).map(key));
  return baseFiles
    .map(photoId)
    .filter((p) => p && !head.has(key(p)))
    .sort((a, b) => key(a).localeCompare(key(b)));
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function filesAt(rev) {
  const dirs = COLLECTIONS.map((c) => c.dir);
  return git(["ls-tree", "-r", "--name-only", rev, "--", ...dirs]).split("\n").filter(Boolean);
}

function main(argv) {
  const i = argv.indexOf("--base");
  const base = i >= 0 ? argv[i + 1] : undefined;
  if (!base) {
    console.error("usage: node scripts/check-photo-ids.mjs --base <git ref, e.g. origin/main>");
    return 2;
  }
  const mergeBase = git(["merge-base", base, "HEAD"]).trim();
  const removed = findRemovedIds(filesAt(mergeBase), filesAt("HEAD"));
  if (removed.length === 0) {
    console.log(`check-photo-ids: OK, no photo entry deleted or renamed since ${mergeBase.slice(0, 7)}.`);
    return 0;
  }
  console.error(`check-photo-ids: ${removed.length} photo entr${removed.length === 1 ? "y" : "ies"} deleted or renamed since ${mergeBase.slice(0, 7)}:`);
  for (const p of removed) console.error(`  ${p.collection}/${p.id}`);
  console.error(
    "Each id is a published URL (/streetart/<id>/, /fonts/<id>/). Removing one needs the \"photo removed\" page first:\n" +
      "see docs/photo-pages-plan.md, decision 18. To fix a mistake, restore the file under its old name.",
  );
  return 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
