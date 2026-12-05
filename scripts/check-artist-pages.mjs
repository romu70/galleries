#!/usr/bin/env node
// PR 1 check for the artist pages plan (docs/artist-pages-plan.md):
// 1. validates the artist files in src/content/artists/ (required fields,
//    slug format, no normalized-name collisions);
// 2. asserts the built street art page is unchanged: one thumbnail per
//    street-art entry, and no link to /artists/ anywhere.
//
// Usage (from the site repo root):
//   npm run build && node scripts/check-artist-pages.mjs
//
// Exits non-zero on any problem, so it can gate a PR.

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";
import { ARTIST_SLUG_PATTERN, normalizeName, normalizedNameKeys } from "../src/lib/artist-name.mjs";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const BASE_PATH = "/galleries/";
const ARTISTS_DIR = path.join(ROOT, "src/content/artists");
const STREETARTS_DIR = path.join(ROOT, "src/content/streetarts");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

// --- Part 1: validate the artist files -------------------------------------
// Mirrors checkArtists() in src/lib/artists.ts, using the same shared
// name helpers, so the script and the build-time check can never disagree.

function validateArtistFiles() {
  const errors = [];
  const files = fs.readdirSync(ARTISTS_DIR).filter((f) => f.endsWith(".json"));
  if (files.length === 0) errors.push("no artist files in src/content/artists/");
  const claimedBy = new Map();

  for (const file of files) {
    const slug = file.replace(/\.json$/, "");
    if (!ARTIST_SLUG_PATTERN.test(slug)) errors.push(`artist file "${file}": slug does not match ${ARTIST_SLUG_PATTERN}`);
    let data;
    try {
      data = JSON.parse(fs.readFileSync(path.join(ARTISTS_DIR, file), "utf-8"));
    } catch (err) {
      errors.push(`artist file "${file}": invalid JSON (${err.message})`);
      continue;
    }
    if (typeof data.name !== "string" || data.name.trim() === "") {
      errors.push(`artist file "${file}": "name" must be a non-empty string`);
      continue;
    }
    if (normalizeName(data.name) === "") {
      errors.push(`artist file "${file}": name "${data.name}" normalizes to an empty string`);
    }
    if (data.aliases !== undefined && (!Array.isArray(data.aliases) || data.aliases.some((a) => typeof a !== "string"))) {
      errors.push(`artist file "${file}": "aliases" must be a string array`);
    }
    if (data.links !== undefined) {
      if (!Array.isArray(data.links)) {
        errors.push(`artist file "${file}": "links" must be an array`);
      } else {
        for (const [i, link] of data.links.entries()) {
          let validUrl = false;
          try {
            validUrl = ["http:", "https:"].includes(new URL(link?.url).protocol);
          } catch { /* not a URL */ }
          if (typeof link?.label !== "string" || !validUrl) {
            errors.push(`artist file "${file}": links[${i}] must be { label: string, url: http(s) URL }`);
          }
        }
      }
    }
    if (data.visible !== undefined && typeof data.visible !== "boolean") {
      errors.push(`artist file "${file}": "visible" must be a boolean`);
    }
    const seenInFile = new Set();
    for (const key of normalizedNameKeys(data)) {
      if (key === "") continue;
      if (seenInFile.has(key)) {
        errors.push(`artist file "${file}": name/alias "${key}" is duplicated within the file`);
        continue;
      }
      seenInFile.add(key);
      const existing = claimedBy.get(key);
      if (existing !== undefined) {
        errors.push(`artist files "${existing}" and "${file}": both claim the normalized name "${key}"`);
      } else {
        claimedBy.set(key, file);
      }
    }
  }
  return errors;
}

// --- Part 2: the built street art page is unchanged -------------------------

function serveDist() {
  if (!fs.existsSync(path.join(DIST, "index.html"))) {
    console.error("dist/ not found: run `npm run build` first.");
    process.exit(1);
  }
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!url.startsWith(BASE_PATH)) {
      res.writeHead(404).end();
      return;
    }
    let file = path.join(DIST, url.slice(BASE_PATH.length));
    if (!file.startsWith(DIST)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}${BASE_PATH}` });
    });
  });
}

async function checkStreetartPage(browser, baseUrl) {
  const errors = [];
  const expected = fs.readdirSync(STREETARTS_DIR).filter((f) => f.endsWith(".json")).length;
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    const response = await page.goto(new URL("streetart/", baseUrl).href, { waitUntil: "networkidle" });
    if (response.status() !== 200) errors.push(`streetart page returned HTTP ${response.status()}`);
    const thumbnails = await page.locator(".thumbnail").count();
    if (thumbnails !== expected) {
      errors.push(`streetart page shows ${thumbnails} thumbnails, expected ${expected} (one per entry)`);
    }
    const artistLinks = await page.locator(`a[href*="/artists/"]`).count();
    if (artistLinks !== 0) errors.push(`streetart page has ${artistLinks} link(s) to /artists/ (PR 1 must show no visible change)`);
  } finally {
    await context.close();
  }
  return errors;
}

async function main() {
  let failed = false;

  const fileErrors = validateArtistFiles();
  for (const err of fileErrors) console.error(`[artists] ${err}`);
  console.log(fileErrors.length === 0 ? "artist files: OK" : `artist files: ${fileErrors.length} problem(s)`);
  failed ||= fileErrors.length > 0;

  const local = await serveDist();
  const browser = await chromium.launch();
  try {
    const pageErrors = await checkStreetartPage(browser, local.baseUrl);
    for (const err of pageErrors) console.error(`[streetart] ${err}`);
    console.log(pageErrors.length === 0 ? "streetart page: unchanged (thumbnails match entries, no /artists/ links)" : `streetart page: ${pageErrors.length} problem(s)`);
    failed ||= pageErrors.length > 0;
  } finally {
    await browser.close();
    local.server.close();
  }

  if (failed) process.exit(1);
  console.log("All checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
