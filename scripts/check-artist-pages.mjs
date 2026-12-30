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
const BASE_PATH = "/"; // the site is served at the domain root (streetgalleries.art)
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

// Wide view: resolves once the row of the open photo is at the top of the
// window, or as far as the page scrolls.
function waitForRowAtTop(page) {
  return page.waitForFunction(() => {
    const index = document.querySelector(".detail.open")?.dataset.index;
    const top = document.querySelector(`.thumbnail[data-index="${index}"]`)?.getBoundingClientRect().top;
    const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    return top !== undefined && (Math.abs(top) <= 1 || atEnd);
  }, undefined, { timeout: 5000 });
}

// --- Part 2: the built street art page is unchanged -------------------------

// A 404 needs a body: Chromium turns an empty 404 into a navigation error
// (net::ERR_HTTP_RESPONSE_CODE_FAILURE) and page.goto() throws.
function notFound(res) {
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
}

function serveDist() {
  if (!fs.existsSync(path.join(DIST, "index.html"))) {
    console.error("dist/ not found: run `npm run build` first.");
    process.exit(1);
  }
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (!url.startsWith(BASE_PATH)) {
      notFound(res);
      return;
    }
    let file = path.join(DIST, url.slice(BASE_PATH.length));
    if (!file.startsWith(DIST)) {
      res.writeHead(403).end();
      return;
    }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      notFound(res);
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
    // A9: thumbnail chips always filter and never navigate — only the detail
    // view may link to an artist page.
    const chipLinks = await page.locator(`.thumbnail a[href*="/artists/"]`).count();
    if (chipLinks !== 0) errors.push(`streetart page has ${chipLinks} link(s) to /artists/ inside thumbnails (chips must stay non-links)`);
  } finally {
    await context.close();
  }
  return errors;
}

// --- Part 3: the artist pages (PR 2+) --------------------------------------

// Expected figures for an artist, computed from the street-art entries the
// same way src/lib/artists.ts does.
function expectedFigures(artistData) {
  const keys = new Set(normalizedNameKeys(artistData));
  const files = fs.readdirSync(STREETARTS_DIR).filter((f) => f.endsWith(".json"));
  const pubDates = [];
  for (const f of files) {
    const entry = JSON.parse(fs.readFileSync(path.join(STREETARTS_DIR, f), "utf-8"));
    const tags = entry.tag.split("+").map((t) => t.trim());
    if (tags.some((t) => keys.has(normalizeName(t)))) pubDates.push(entry.pubDate);
  }
  pubDates.sort().reverse();
  return { count: pubDates.length, last: pubDates[0] ?? null };
}

// A street-art tag with no artist file, for the "artist without a page" checks
// (search plan D17). Plain ASCII letters only, so the case and accent variants
// below are well defined; same spelling on every photo, so the filter label is
// predictable. Deterministic: most photos first, then alphabetical.
// Returns null when no such tag is left.
function tagWithoutPage() {
  const artistKeys = new Set(
    fs.readdirSync(ARTISTS_DIR)
      .filter((f) => f.endsWith(".json"))
      .flatMap((f) => normalizedNameKeys(JSON.parse(fs.readFileSync(path.join(ARTISTS_DIR, f), "utf-8")))),
  );
  const byKey = new Map(); // normalized key -> { spellings: Set, count }
  for (const f of fs.readdirSync(STREETARTS_DIR).filter((f) => f.endsWith(".json"))) {
    const entry = JSON.parse(fs.readFileSync(path.join(STREETARTS_DIR, f), "utf-8"));
    for (const t of new Set(entry.tag.split("+").map((x) => x.trim()))) {
      const key = normalizeName(t);
      const rec = byKey.get(key) ?? { spellings: new Set(), count: 0 };
      rec.spellings.add(t);
      rec.count += 1;
      byKey.set(key, rec);
    }
  }
  const candidates = [...byKey.entries()]
    .filter(([key, rec]) => key !== "unknown" && !artistKeys.has(key) && rec.spellings.size === 1)
    .map(([, rec]) => ({ tag: [...rec.spellings][0], count: rec.count }))
    .filter(({ tag }) => /^[A-Za-z]+$/.test(tag) && /[aeiou]/i.test(tag));
  candidates.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  return candidates[0]?.tag ?? null;
}

// "Shino" -> "SHÍNO": upper case, last vowel accented, to test that matching
// ignores case and diacritics.
function accentedUpper(tag) {
  const ACUTE = { A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú" };
  const up = tag.toUpperCase();
  const i = up.search(/[AEIOU][^AEIOU]*$/);
  return up.slice(0, i) + ACUTE[up[i]] + up.slice(i + 1);
}

function longDate(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

async function checkArtistPages(browser, baseUrl) {
  const errors = [];
  const files = fs.readdirSync(ARTISTS_DIR).filter((f) => f.endsWith(".json"));
  const artists = files.map((f) => ({ slug: f.replace(/\.json$/, ""), data: JSON.parse(fs.readFileSync(path.join(ARTISTS_DIR, f), "utf-8")) }));

  for (const artist of artists) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      const response = await page.goto(new URL(`artists/${artist.slug}/`, baseUrl).href, { waitUntil: "networkidle" });
      // Raw JSON has no zod defaults: visible defaults to true at build time.
      const visible = artist.data.visible ?? true;
      if (!visible) {
        if (response.status() !== 404) errors.push(`/artists/${artist.slug}/: expected 404 for an invisible artist, got HTTP ${response.status()}`);
        continue;
      }
      if (response.status() !== 200) {
        errors.push(`/artists/${artist.slug}/: expected HTTP 200, got ${response.status()}`);
        continue;
      }
      const h1 = await page.locator("h1").first().textContent();
      if (h1?.trim() !== artist.data.name) errors.push(`/artists/${artist.slug}/: h1 is "${h1}", expected "${artist.data.name}"`);
      const { count, last } = expectedFigures(artist.data);
      const expected = count === 0 ? "No photos published yet." : `${count} photo${count === 1 ? "" : "s"} · Last photo ${longDate(last)}`;
      const figures = await page.locator(".figures").textContent();
      if (figures?.trim() !== expected) errors.push(`/artists/${artist.slug}/: figures line is "${figures}", expected "${expected}"`);
      if (!artist.data.bio && (await page.locator(".bio").count()) !== 0) {
        errors.push(`/artists/${artist.slug}/: empty bio must not render a .bio element`);
      }
      if (artist.data.bio && (await page.locator(".bio").count()) !== 1) {
        errors.push(`/artists/${artist.slug}/: expected one .bio element`);
      }
      const backHref = await page.locator("#back-link").getAttribute("href");
      if (backHref !== "/streetart/") errors.push(`/artists/${artist.slug}/: back link href is "${backHref}", expected "/streetart/"`);
      // Controls plan, decision 8: links to other sites are text links with
      // ↗: no border, no background, underlined, a 44 px tap area.
      const extLinks = page.locator(".ext-link");
      const nLinks = extLinks.count();
      if ((await nLinks) !== (artist.data.links ?? []).length) {
        errors.push(`/artists/${artist.slug}/: ${await nLinks} external link(s), expected ${(artist.data.links ?? []).length}`);
      }
      for (let i = 0; i < (await nLinks); i++) {
        const link = extLinks.nth(i);
        if ((await link.getAttribute("target")) !== "_blank" || !(await link.getAttribute("rel") ?? "").includes("noopener")) {
          errors.push(`/artists/${artist.slug}/: external link ${i} must have target="_blank" rel="noopener"`);
        }
        const look = await link.evaluate((e) => {
          const cs = getComputedStyle(e);
          return { height: Math.round(e.getBoundingClientRect().height), border: cs.borderTopStyle === "none" || parseFloat(cs.borderTopWidth) === 0, bg: cs.backgroundColor, underline: cs.textDecorationLine.includes("underline") };
        });
        if (look.height < 44) errors.push(`/artists/${artist.slug}/: external link ${i} is ${look.height} px high, expected at least 44`);
        if (!look.border) errors.push(`/artists/${artist.slug}/: external link ${i} has a border, expected a text link`);
        if (look.bg !== "rgba(0, 0, 0, 0)") errors.push(`/artists/${artist.slug}/: external link ${i} background is ${look.bg}, expected none`);
        if (!look.underline) errors.push(`/artists/${artist.slug}/: external link ${i} is not underlined`);
      }
    } finally {
      await context.close();
    }
  }
  // Controls plan, PR 3: at 320 px the external links wrap with no
  // horizontal scroll, in both locales.
  const narrow = await browser.newContext({ viewport: { width: 320, height: 700 } });
  try {
    const page = await narrow.newPage();
    for (const artist of artists.filter((a) => (a.data.visible ?? true) && (a.data.links ?? []).length > 0)) {
      for (const prefix of ["", "fr/"]) {
        await page.goto(new URL(`${prefix}artists/${artist.slug}/`, baseUrl).href);
        const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth }));
        if (sizes.scroll > sizes.vw) errors.push(`/${prefix}artists/${artist.slug}/ at 320 px: scrolls horizontally (${sizes.scroll} > ${sizes.vw})`);
      }
    }
  } finally {
    await narrow.close();
  }
  return errors;
}

// --- Part 4: PR 3 wiring (detail links, filter bar, ?artist=, See photos) ---

async function checkPr3(browser, baseUrl) {
  const errors = [];
  const files = fs.readdirSync(ARTISTS_DIR).filter((f) => f.endsWith(".json"));
  const visible = files
    .map((f) => ({ slug: f.replace(/\.json$/, ""), data: JSON.parse(fs.readFileSync(path.join(ARTISTS_DIR, f), "utf-8")) }))
    .filter((a) => a.data.visible ?? true);

  // Street art page: the artist-links payload and a detail-view artist link.
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(new URL("streetart/", baseUrl).href, { waitUntil: "networkidle" });
      const raw = await page.locator("#artist-links").textContent();
      let payload = null;
      try { payload = JSON.parse(raw ?? "null"); } catch { /* leave null */ }
      if (!payload?.links) {
        errors.push("streetart page: #artist-links missing or unparsable");
      } else {
        for (const artist of visible) {
          const keys = normalizedNameKeys(artist.data);
          const tags = Object.keys(payload.links).filter((t) => keys.includes(normalizeName(t)));
          for (const tag of tags) {
            if (payload.links[tag]?.slug !== artist.slug) {
              errors.push(`#artist-links: tag "${tag}" maps to "${payload.links[tag]?.slug}", expected "${artist.slug}"`);
            }
          }
        }
      }
      // A detail view of an Ador-tagged photo: "Ador →" is a text link
      // (controls plan, decision 7): no border, no background, underlined,
      // 44 px tap area.
      const adorItem = page.locator('.item', { has: page.locator('.tag[data-tag="Ador"]') }).first();
      if ((await adorItem.count()) === 0) {
        errors.push("streetart page: no item with an Ador chip");
      } else {
        const link = adorItem.locator("a.artist-link").first();
        if ((await link.count()) === 0) {
          errors.push("detail of an Ador photo: no a.artist-link");
        } else {
          const href = await link.getAttribute("href");
          if (href !== "/artists/ador/") errors.push(`detail artist link href is "${href}", expected "/artists/ador/"`);
          // Measured in the open detail view: in a hidden one the box is null.
          await adorItem.locator(".thumbnail-image").click();
          await page.locator(".detail.open").waitFor({ state: "visible", timeout: 5000 });
          const open = page.locator(".detail.open a.artist-link").first();
          // Opening scrolls the row to the top of the window, smoothly: wait for
          // the end. Before that a photo of a lower row can still be off screen,
          // where elementFromPoint finds nothing.
          await waitForRowAtTop(page);
          const box = await open.boundingBox();
          if (!box) errors.push("detail artist link not visible in the open detail view");
          else {
            const look = await open.evaluate((e) => {
              const cs = getComputedStyle(e);
              const r = e.getBoundingClientRect();
              const x = r.left + r.width / 2;
              const mid = r.top + r.height / 2;
              const hit = (y) => document.elementFromPoint(x, y)?.closest("a.artist-link") === e;
              return { border: cs.borderTopStyle === "none" || parseFloat(cs.borderTopWidth) === 0, bg: cs.backgroundColor, underline: cs.textDecorationLine.includes("underline"), tap: hit(mid - 21) && hit(mid + 21) };
            });
            if (!look.border) errors.push("detail artist link has a border, expected a text link");
            if (look.bg !== "rgba(0, 0, 0, 0)") errors.push(`detail artist link background is ${look.bg}, expected none`);
            if (!look.underline) errors.push("detail artist link is not underlined");
            if (!look.tap) errors.push(`detail artist link tap area is under 44 px high (visible box ${Math.round(box.height)} px)`);
          }
        }
      }
    } finally {
      await context.close();
    }
  }

  // ?artist=<slug> filters the gallery; unknown slugs are ignored.
  for (const artist of visible) {
    const { count } = expectedFigures(artist.data);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(new URL(`streetart/?artist=${artist.slug}`, baseUrl).href, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      const shown = await page.locator(".item").evaluateAll((els) => els.filter((el) => el.style.display !== "none").length);
      if (shown !== count) errors.push(`?artist=${artist.slug}: ${shown} thumbnails shown, expected ${count}`);
      const label = await page.locator("#filter-label").textContent();
      if (label !== artist.data.name) errors.push(`?artist=${artist.slug}: filter label is "${label}", expected "${artist.data.name}"`);
      const about = page.locator("#filter-artist-link");
      if (await about.isHidden()) errors.push(`?artist=${artist.slug}: #filter-artist-link hidden, expected visible`);
      else {
        const href = await about.getAttribute("href");
        if (href !== `/artists/${artist.slug}/`) errors.push(`?artist=${artist.slug}: About link href is "${href}"`);
        const label = (await page.locator("#filter-artist-label").textContent()) ?? "";
        if (label !== `About ${artist.data.name}`) errors.push(`?artist=${artist.slug}: About label is "${label}", expected "About ${artist.data.name}"`);
        // Controls plan, decision 3: a text link, no box, 44 px tap area.
        const aboutBox = await about.boundingBox();
        if (aboutBox && Math.round(aboutBox.height) < 44) errors.push(`?artist=${artist.slug}: About link is ${Math.round(aboutBox.height)} px high, expected at least 44`);
        const aboutLook = await about.evaluate((e) => {
          const cs = getComputedStyle(e);
          const label = getComputedStyle(e.querySelector("#filter-artist-label"));
          return { border: cs.borderTopStyle === "none" || parseFloat(cs.borderTopWidth) === 0, bg: cs.backgroundColor, underline: label.textDecorationLine.includes("underline") };
        });
        if (!aboutLook.border) errors.push(`?artist=${artist.slug}: About link has a border, expected a text link`);
        if (aboutLook.bg !== "rgba(0, 0, 0, 0)") errors.push(`?artist=${artist.slug}: About link background is ${aboutLook.bg}, expected none`);
        if (!aboutLook.underline) errors.push(`?artist=${artist.slug}: About label is not underlined`);
        const aboutIcon = await page.locator("#filter-artist-link svg").first().boundingBox();
        if (aboutIcon && Math.round(aboutIcon.width) !== 14) errors.push(`?artist=${artist.slug}: About icon is ${Math.round(aboutIcon.width)} px, expected 14`);
      }
      // Clear button resets.
      await page.locator("#filter-clear").click();
      const total = await page.locator(".item").count();
      const afterClear = await page.locator(".item").evaluateAll((els) => els.filter((el) => el.style.display !== "none").length);
      if (afterClear !== total) errors.push(`?artist=${artist.slug}: after clear, ${afterClear}/${total} shown`);
      if (!(await about.isHidden())) errors.push(`?artist=${artist.slug}: #filter-artist-link still visible after clear`);
    } finally {
      await context.close();
    }
  }
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(new URL("streetart/?artist=nobody", baseUrl).href, { waitUntil: "networkidle" });
      await page.waitForTimeout(300);
      const total = await page.locator(".item").count();
      const shown = await page.locator(".item").evaluateAll((els) => els.filter((el) => el.style.display !== "none").length);
      if (shown !== total) errors.push(`?artist=nobody: ${shown}/${total} shown, expected all (unknown slug ignored)`);
    } finally {
      await context.close();
    }
  }

  // Search plan PR 4 (D17): ?artist=<tag as on the photo> filters on an artist
  // without a page; matching ignores case and accents, like the tag/name match.
  // The tag is picked from the data (tagWithoutPage), not hardcoded: artist-bio
  // PRs keep giving pages to tags, which broke a fixed choice ("Shino").
  const TAG = tagWithoutPage();
  if (!TAG) {
    console.warn("[pr3] D17 checks skipped: every plain-letter tag now has an artist file");
  } else {
    const { count } = expectedFigures({ name: TAG });
    if (count === 0) errors.push(`D17 check: no photo tagged "${TAG}"`);
    for (const param of [TAG, TAG.toLowerCase(), accentedUpper(TAG)]) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      try {
        await page.goto(new URL(`streetart/?artist=${encodeURIComponent(param)}`, baseUrl).href, { waitUntil: "networkidle" });
        await page.waitForTimeout(300);
        const shown = await page.locator(".item").evaluateAll((els) => els.filter((el) => el.style.display !== "none").length);
        if (shown !== count) errors.push(`?artist=${param}: ${shown} thumbnails shown, expected ${count} (D17, tag without a page)`);
        const label = await page.locator("#filter-label").textContent();
        if (label !== TAG) errors.push(`?artist=${param}: filter label is "${label}", expected "${TAG}"`);
        if (!(await page.locator("#filter-artist-link").isHidden())) errors.push(`?artist=${param}: About link visible for an artist without a page`);
      } finally {
        await context.close();
      }
    }
  }

  // Regression: filtering a tag whose artist has no page must hide the About
  // pill — its display:inline-flex rule must not override the hidden attribute.
  if (TAG) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(new URL("streetart/", baseUrl).href, { waitUntil: "networkidle" });
      const chip = page.locator(`.tag[data-tag="${TAG}"]`).first();
      if ((await chip.count()) === 0) {
        errors.push(`no '${TAG}' chip found for the hidden-pill regression check`);
      } else {
        await chip.click();
        await page.waitForTimeout(200);
        const about = page.locator("#filter-artist-link");
        if (!(await about.isHidden())) errors.push("filter on a tag without an artist page: #filter-artist-link still visible (hidden overridden by display)");
        await page.locator("#filter-clear").click();
        if (!(await about.isHidden())) errors.push("after clear: #filter-artist-link still visible");
      }
    } finally {
      await context.close();
    }
  }

  // Artist page: no "See photos" button (removed by decision; ?artist= on the
  // gallery stays supported).
  for (const artist of visible) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    try {
      await page.goto(new URL(`artists/${artist.slug}/`, baseUrl).href, { waitUntil: "networkidle" });
      const btn = await page.locator(".see-photos").count();
      if (btn !== 0) errors.push(`/artists/${artist.slug}/: .see-photos button still present (${btn})`);
    } finally {
      await context.close();
    }
  }
  return errors;
}

// --- Part 5: PR 4 button rule on existing components (section 5.1) ----------

async function checkPr4(browser, baseUrl) {
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  try {
    await page.goto(new URL("streetart/", baseUrl).href, { waitUntil: "networkidle" });
    // Open the detail view of a photo that is on a wall, to reach the controls,
    // wall buttons and map link. Every photo has a hidden .detail in the page,
    // so the selectors below are scoped to the open one. The artist chip is
    // checked on another photo below: as artists get pages, their chips become
    // text links, and since 2026-12-17 no photo on a wall has a chip left.
    const walls = page.locator(".detail:has(.wall-button)");
    if ((await walls.count()) === 0) {
      errors.push("no photo on a wall: the PR 4 checks cannot run");
      return errors;
    }
    const wallIndex = await walls.first().getAttribute("data-index");
    await page.locator(`.thumbnail[data-index="${wallIndex}"]`).click();
    const open = page.locator(".detail.open");
    await open.waitFor({ state: "visible", timeout: 5000 });

    // Box of the first match, or null when it is missing or hidden (no 30 s
    // wait on a missing element, and the errors found so far are kept).
    const boxOf = async (locator) => ((await locator.count()) === 0 ? null : locator.first().boundingBox());
    const radiusOf = (locator) => locator.first().evaluate((e) => getComputedStyle(e).borderRadius);
    const iconSize = async (selector, expected, root = open) => {
      const box = await boxOf(root.locator(selector));
      if (!box) errors.push(`${selector} not visible`);
      else if (Math.round(box.width) !== expected) errors.push(`${selector} is ${Math.round(box.width)} px, expected ${expected}`);
    };

    // Wall date buttons: 44 px high, fully rounded (22 px), 18 px icon.
    const wallBtn = open.locator(".wall-button");
    const wallBox = await boxOf(wallBtn);
    if (!wallBox) {
      errors.push(".wall-button not visible in the open detail view");
    } else {
      if (Math.round(wallBox.height) !== 44) errors.push(`.wall-button is ${wallBox.height} px high, expected 44`);
      const radius = await radiusOf(wallBtn);
      if (radius !== "22px") errors.push(`.wall-button border-radius is ${radius}, expected 22px`);
      await iconSize(".wall-button svg", 18);
    }

    // Controls: close icon 18 px; prev/next chevrons render at 42 px: the 48 px
    // SVG shrinks inside the 44 px button (1 px border). Romu preferred 42 px to
    // the 48 px optical match of plan section 5.1 (Romu, chat 2026-12-11).
    await iconSize(".close-svg", 18);
    await iconSize(".arrow-svg", 42);

    // Map link icon 18 px.
    await iconSize(".map-link svg", 18);

    // Filter chip (controls plan, decisions 2 and 4): clicking an artist in
    // the detail view filters; the bar shows one solid white chip, 4 px
    // corners, the name and a 14 px ✕ inside, a 44 px tap area. It is in the
    // gallery bar, not in the detail view.
    // The artist without a page in the detail view is a filter chip
    // (controls plan, decision 7): white at 70 %, 4 px corners, no border.
    // Checked on the first photo that still has one; when every artist has a
    // page there is none, and the filter is reached from a thumbnail tag.
    let filterTag;
    const withChip = page.locator(".detail:has(.tag)");
    if ((await withChip.count()) > 0) {
      const chipIndex = await withChip.first().getAttribute("data-index");
      // Click the image, the real click target: once a photo of the same row
      // is open, .thumbnail stretches under the pane, which covers its centre.
      await page.locator(`.thumbnail[data-index="${chipIndex}"] .thumbnail-image`).click();
      await page.locator(`.detail.open[data-index="${chipIndex}"]`).waitFor({ state: "visible", timeout: 5000 });
      const artistChip = page.locator(".detail.open .tag").first();
      const chipLook = await artistChip.evaluate((e) => {
        const cs = getComputedStyle(e);
        return { bg: cs.backgroundColor, radius: cs.borderRadius, opacity: cs.opacity, border: cs.borderTopStyle === "none" || parseFloat(cs.borderTopWidth) === 0 };
      });
      if (chipLook.bg !== "rgb(255, 255, 255)") errors.push(`detail artist chip background is ${chipLook.bg}, expected white`);
      if (chipLook.radius !== "4px") errors.push(`detail artist chip border-radius is ${chipLook.radius}, expected 4px`);
      if (chipLook.opacity !== "0.7") errors.push(`detail artist chip opacity at rest is ${chipLook.opacity}, expected 0.7`);
      if (!chipLook.border) errors.push("detail artist chip has a border, expected none");
      filterTag = artistChip;
    } else {
      console.warn("[pr4] detail chip checks skipped: every artist in the gallery has a page");
      filterTag = page.locator(".thumbnail .tag[data-tag]").first();
      if ((await filterTag.count()) === 0) {
        errors.push("no tag to filter with: the filter chip checks cannot run");
        return errors;
      }
    }
    const tagName = await filterTag.getAttribute("data-tag");
    await filterTag.click();
    await page.waitForTimeout(200);
    const chip = page.locator("#filter-clear");
    const chipBox = await boxOf(chip);
    if (!chipBox) {
      errors.push("#filter-clear (filter chip) not visible after filtering");
    } else {
      const look = await chip.evaluate((e) => {
        const cs = getComputedStyle(e);
        const r = e.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const hit = (y) => document.elementFromPoint(x, y)?.closest("#filter-clear") === e;
        return { tag: e.tagName, bg: cs.backgroundColor, radius: cs.borderRadius, tapHeight: hit(r.top + r.height / 2 - 21) && hit(r.top + r.height / 2 + 21) };
      });
      if (look.tag !== "BUTTON") errors.push(`#filter-clear is a <${look.tag.toLowerCase()}>, expected a <button>`);
      if (look.bg !== "rgb(255, 255, 255)") errors.push(`#filter-clear background is ${look.bg}, expected white`);
      if (look.radius !== "4px") errors.push(`#filter-clear border-radius is ${look.radius}, expected 4px`);
      if (!look.tapHeight) errors.push(`#filter-clear tap area is under 44 px high (visible box ${Math.round(chipBox.height)} px)`);
      const label = (await page.locator("#filter-clear #filter-label").textContent()) ?? "";
      if (label === "") errors.push("#filter-label is not inside the chip, or empty");
      await iconSize("#filter-clear svg", 14, page);
    }

    // The active thumbnail tag: solid white, no ring (decision 4).
    const active = page.locator(`.thumbnail .tag.active[data-tag="${tagName}"]`);
    if ((await active.count()) === 0) {
      errors.push(`no active thumbnail tag for "${tagName}" after filtering`);
    } else {
      const look = await active.first().evaluate((e) => ({ opacity: getComputedStyle(e).opacity, outline: getComputedStyle(e).outlineStyle }));
      if (look.opacity !== "1") errors.push(`active thumbnail tag opacity is ${look.opacity}, expected 1`);
      if (look.outline !== "none") errors.push(`active thumbnail tag has a ${look.outline} outline, expected none`);
    }
  } finally {
    await context.close();
  }
  return errors;
}

// --- Part 6: nearby plan PR 2 (docs/nearby-plan.md, D5) ---
// Every artist page with a map links to the site map filtered on that artist,
// in the page's locale, and only those pages do. The map page knows every
// such slug. Following one link and locating the visitor lists only that
// artist's places.
const AROUND_TEXT = { "": "Around me on the map \u2192", "fr/": "Autour de moi sur la carte \u2192" };

function mapData(prefix) {
  const html = fs.readFileSync(path.join(DIST, prefix, "map/index.html"), "utf-8");
  const json = html.match(/<script[^>]*id="site-map-data"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  return json ? JSON.parse(json) : null;
}

async function checkNearbyLink(browser, baseUrl) {
  const errors = [];
  const artists = fs
    .readdirSync(ARTISTS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ slug: f.replace(/\.json$/, ""), data: JSON.parse(fs.readFileSync(path.join(ARTISTS_DIR, f), "utf-8")) }))
    .filter((a) => a.data.visible ?? true);
  let withMap = null;
  let maps = 0;
  for (const prefix of ["", "fr/"]) {
    const data = mapData(prefix);
    if (!data) {
      errors.push(`/${prefix}map/: no #site-map-data`);
      continue;
    }
    const slugs = new Set(Object.values(data.artistLinks).map((link) => link.slug));
    for (const artist of artists) {
      const file = path.join(DIST, prefix, "artists", artist.slug, "index.html");
      const html = fs.readFileSync(file, "utf-8");
      const hasMap = html.includes('id="artist-map"');
      const links = [...html.matchAll(/<a class="around-link"[^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)];
      const where = `/${prefix}artists/${artist.slug}/`;
      if (!hasMap) {
        if (links.length) errors.push(`${where}: no artist map, but ${links.length} "around me" link(s)`);
        continue;
      }
      if (prefix === "") maps++;
      withMap ??= artist.slug;
      if (links.length !== 1) {
        errors.push(`${where}: ${links.length} "around me" links, expected 1`);
        continue;
      }
      const [, href, text] = links[0];
      const expected = `/${prefix}map/?artist=${encodeURIComponent(artist.slug)}`;
      if (href.replaceAll("&amp;", "&") !== expected) errors.push(`${where}: link href "${href}", expected "${expected}"`);
      if (text.trim() !== AROUND_TEXT[prefix]) errors.push(`${where}: link text "${text.trim()}", expected "${AROUND_TEXT[prefix]}"`);
      if (!slugs.has(artist.slug)) errors.push(`${where}: the map page has no artist link with slug "${artist.slug}", so ?artist= would match by name only`);
    }
  }
  if (maps === 0) errors.push("no artist page has a map: the link is not exercised");
  if (withMap) {
    const context = await browser.newContext({ viewport: { width: 390, height: 800 }, geolocation: { latitude: 47.2184, longitude: -1.5536 }, permissions: ["geolocation"] });
    try {
      const page = await context.newPage();
      await page.goto(new URL(`artists/${withMap}/`, baseUrl).href);
      const link = page.locator(".around-link");
      const box = await link.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return { height: r.height, scroll: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth };
      });
      if (box.height < 44) errors.push(`/artists/${withMap}/: "around me" link is ${box.height} px high, expected at least 44`);
      if (box.scroll > box.vw) errors.push(`/artists/${withMap}/ at 390 px: scrolls horizontally`);
      await Promise.all([page.waitForURL(/\/map\/\?artist=/), link.click()]);
      await page.locator("#site-map .site-map-locate").click({ timeout: 20000 });
      await page.waitForFunction(() => !document.getElementById("nearby")?.hidden, null, { timeout: 20000 });
      const names = await page.locator(".nearby-list li").allTextContents();
      const name = artists.find((a) => a.slug === withMap).data.name;
      if (names.length === 0) errors.push(`/map/?artist=${withMap}: the list is empty after locating`);
      const others = names.filter((t) => !t.includes(name));
      if (others.length) errors.push(`/map/?artist=${withMap}: ${others.length} item(s) without "${name}": ${others[0].trim().slice(0, 80)}`);
    } catch (err) {
      errors.push(`/map/?artist=${withMap}: ${err.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }
  console.log(`nearby link: ${maps} artist page(s) with a map checked in EN and FR${withMap ? `, followed from ${withMap}` : ""}`);
  return errors;
}

async function main() {
  let failed = false;

  const fileErrors = validateArtistFiles();
  for (const err of fileErrors) console.error(`[artists] ${err}`);
  console.log(fileErrors.length === 0 ? "artist files: OK" : `artist files: ${fileErrors.length} problem(s)`);
  failed ||= fileErrors.length > 0;

  const local = await serveDist();
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const pageErrors = await checkStreetartPage(browser, local.baseUrl);
    for (const err of pageErrors) console.error(`[streetart] ${err}`);
    console.log(pageErrors.length === 0 ? "streetart page: unchanged (thumbnails match entries, no /artists/ links)" : `streetart page: ${pageErrors.length} problem(s)`);
    failed ||= pageErrors.length > 0;

    const artistErrors = await checkArtistPages(browser, local.baseUrl);
    for (const err of artistErrors) console.error(`[artist pages] ${err}`);
    console.log(artistErrors.length === 0 ? "artist pages: OK" : `artist pages: ${artistErrors.length} problem(s)`);
    failed ||= artistErrors.length > 0;

    const pr3Errors = await checkPr3(browser, local.baseUrl);
    for (const err of pr3Errors) console.error(`[pr3] ${err}`);
    console.log(pr3Errors.length === 0 ? "PR 3 wiring: OK" : `PR 3 wiring: ${pr3Errors.length} problem(s)`);
    failed ||= pr3Errors.length > 0;

    const pr4Errors = await checkPr4(browser, local.baseUrl);
    for (const err of pr4Errors) console.error(`[pr4] ${err}`);
    console.log(pr4Errors.length === 0 ? "PR 4 button rule: OK" : `PR 4 button rule: ${pr4Errors.length} problem(s)`);
    failed ||= pr4Errors.length > 0;

    const nearbyErrors = await checkNearbyLink(browser, local.baseUrl);
    for (const err of nearbyErrors) console.error(`[nearby] ${err}`);
    console.log(nearbyErrors.length === 0 ? "nearby link: OK" : `nearby link: ${nearbyErrors.length} problem(s)`);
    failed ||= nearbyErrors.length > 0;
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
