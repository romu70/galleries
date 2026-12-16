#!/usr/bin/env node
// Photo pages (docs/photo-pages-plan.md, PR 3), checked on dist/ after `npm run build`.
//
// Static checks, on every photo page of both collections and both locales:
//   - one page per content file (src/content/streetarts/*.json, src/content/fonts/*.md),
//     at /streetart/<id>/, /fonts/<id>/ and their /fr/ copies;
//   - <html lang> of the locale, exactly one <h1>, no dialog, no previous/next/close controls;
//   - every wall link points to an existing photo page of the same locale;
//   - the hreflang alternates and the language switcher point to the same photo in the other locale;
//   - the gallery's panel is still a dialog (the page variant did not leak into it);
//   - link preview (PR 4, decisions 14 and 16): <title> = alt text + " · Galleries" / " · Galeries",
//     og:title, og:description, og:url = canonical = the page's absolute URL, twitter:card, and an
//     absolute og:image that is the largest file of the photo's own srcset (no extra image) and
//     exists in dist/.
//   - RSS feeds (PR 5, decision 17): /streetart/rss.xml and /fonts/rss.xml have one item per
//     content file, no "undefined", and each item links to its English photo page (which
//     exists) and is titled with that page's alt text; no two items share a link.
// Browser checks, in Chromium, on one street-art photo with a wall and one fonts photo, both
// locales: the photo loads, and nothing scrolls horizontally at 390, 768, 1200 and 1440 px.
//
// Usage: node scripts/check-photo-pages.mjs   (CHROMIUM_PATH optional, as in the other checks)

import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

// Route folder -> content folder and extension (src/content.config.ts).
const COLLECTIONS = [
  { route: "streetart", dir: "src/content/streetarts", ext: ".json" },
  { route: "fonts", dir: "src/content/fonts", ext: ".md" },
];
const LOCALES = [
  { locale: "en", prefix: "" },
  { locale: "fr", prefix: "/fr" },
];
const WIDTHS = [390, 768, 1200, 1440];
// The site's origin, as configured (astro.config.mjs `site`).
const SITE = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8").match(/site:\s*"([^"]+)"/)[1].replace(/\/+$/, "");
const SITE_NAME = { en: "Galleries", fr: "Galeries" };

let failures = 0;
const fail = (msg) => {
  failures++;
  if (failures <= 50) console.log(`FAIL ${msg}`);
};

const read = (urlPath) => {
  const file = path.join(DIST, urlPath, "index.html");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
};
const count = (html, re) => (html.match(re) ?? []).length;
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const meta = (html, attr, name) => {
  const m = html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`));
  return m ? decode(m[1]) : null;
};
const otherPrefix = (prefix) => (prefix === "" ? "/fr" : "");

// --- Static checks on every page ---------------------------------------------

let pages = 0;
let wallLinks = 0;
let withWall = null; // a street-art id whose page has wall links, for the browser checks
for (const { route, dir, ext } of COLLECTIONS) {
  const ids = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length));
  if (ids.length === 0) fail(`${dir}: no entry found`);
  for (const id of ids) {
    for (const { locale, prefix } of LOCALES) {
      const url = `${prefix}/${route}/${id}/`;
      const html = read(url);
      if (html === null) {
        fail(`${url}: no page in dist/`);
        continue;
      }
      pages++;
      if (!html.includes(`<html lang="${locale}"`)) fail(`${url}: missing <html lang="${locale}">`);
      if (count(html, /<h1[\s>]/g) !== 1) fail(`${url}: ${count(html, /<h1[\s>]/g)} <h1>, expected 1`);
      if (html.includes('role="dialog"')) fail(`${url}: has role="dialog"`);
      if (/class="(controls|previous-button|next-button|close-button)"/.test(html)) fail(`${url}: has gallery controls`);

      // Link preview (PR 4).
      const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");
      const alt = decode(html.match(/<div class="detail-left"[\s\S]*?<img[^>]* alt="([^"]*)"/)?.[1] ?? "");
      if (!alt || title !== `${alt} · ${SITE_NAME[locale]}`) fail(`${url}: <title> is "${title}", expected the alt text "${alt}" + " · ${SITE_NAME[locale]}"`);
      if (meta(html, "property", "og:title") !== title) fail(`${url}: og:title differs from <title>`);
      if (!meta(html, "property", "og:description")) fail(`${url}: no og:description`);
      const absolute = `${SITE}${url}`;
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if (canonical !== absolute) fail(`${url}: canonical is ${canonical}, expected ${absolute}`);
      if (meta(html, "property", "og:url") !== absolute) fail(`${url}: og:url is ${meta(html, "property", "og:url")}, expected ${absolute}`);
      if (meta(html, "name", "twitter:card") !== "summary_large_image") fail(`${url}: twitter:card missing`);
      const ogImage = meta(html, "property", "og:image") ?? "";
      const srcset = html.match(/<div class="detail-left"[\s\S]*?<img[^>]* srcset="([^"]*)"/)?.[1] ?? "";
      const largest = srcset.split(",").map((s) => s.trim().split(" ")[0]).filter(Boolean).pop();
      if (!ogImage.startsWith(`${SITE}/`)) fail(`${url}: og:image "${ogImage}" is not an absolute URL on ${SITE}`);
      else if (ogImage.slice(SITE.length) !== largest) fail(`${url}: og:image ${ogImage} is not the photo's largest srcset file ${largest}`);
      else if (!fs.existsSync(path.join(DIST, decodeURIComponent(largest)))) fail(`${url}: og:image file ${largest} not in dist/`);

      const other = `${otherPrefix(prefix)}/${route}/${id}/`;
      const alternate = html.match(new RegExp(`<link rel="alternate" hreflang="${locale === "en" ? "fr" : "en"}" href="([^"]+)"`));
      if (!alternate || new URL(alternate[1]).pathname !== other) fail(`${url}: hreflang alternate is ${alternate?.[1]}, expected …${other}`);
      const switcher = html.match(/<a href="([^"]+)"[^>]*data-switch-locale/);
      if (!switcher || switcher[1] !== other) fail(`${url}: language switcher links to ${switcher?.[1]}, expected ${other}`);

      const links = [...html.matchAll(/<a[^>]*class="wall-(?:dot|button)[^"]*"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
      for (const href of links) {
        wallLinks++;
        if (!href.startsWith(`${prefix}/streetart/`)) fail(`${url}: wall link ${href} leaves the locale or the collection`);
        else if (read(href) === null) fail(`${url}: wall link ${href} has no page`);
      }
      if (links.length && route === "streetart" && withWall === null) withWall = id;
    }
  }
}

for (const { prefix } of LOCALES) {
  const gallery = read(`${prefix}/streetart/`);
  if (gallery === null) fail(`${prefix}/streetart/: no gallery page`);
  else if (!gallery.includes('role="dialog"')) fail(`${prefix}/streetart/: the gallery panel lost role="dialog"`);
}
if (wallLinks === 0) fail("no wall link on any photo page");
console.log(`static: ${pages} photo pages, ${wallLinks} wall links checked`);

let feedItems = 0;
for (const { route, dir, ext } of COLLECTIONS) {
  const feedUrl = `/${route}/rss.xml`;
  const feedFile = path.join(DIST, route, "rss.xml");
  if (!fs.existsSync(feedFile)) {
    fail(`${feedUrl}: not in dist/`);
    continue;
  }
  const xml = fs.readFileSync(feedFile, "utf8");
  if (xml.includes("undefined")) fail(`${feedUrl}: contains "undefined"`);
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const expected = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(ext)).length;
  if (items.length !== expected) fail(`${feedUrl}: ${items.length} items, expected ${expected} (one per content file)`);
  const seen = new Set();
  for (const item of items) {
    feedItems++;
    const link = decode(item.match(/<link>([^<]*)<\/link>/)?.[1] ?? "");
    const title = decode(item.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");
    if (seen.has(link)) fail(`${feedUrl}: two items link to ${link}`);
    seen.add(link);
    const urlPath = link.startsWith(`${SITE}/`) ? link.slice(SITE.length) : null;
    if (!urlPath || !new RegExp(`^/${route}/[^/]+/$`).test(urlPath)) {
      fail(`${feedUrl}: item link "${link}" is not a ${SITE}/${route}/<id>/ photo page`);
      continue;
    }
    const html = read(urlPath);
    if (html === null) {
      fail(`${feedUrl}: item link ${link} has no page`);
      continue;
    }
    const alt = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "").replace(` · ${SITE_NAME.en}`, "");
    if (title !== alt) fail(`${feedUrl}: item title "${title}" differs from its page's alt text "${alt}"`);
  }
}
console.log(`static: ${feedItems} RSS items checked`);

// --- Browser checks: no horizontal scroll -------------------------------------

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` })));
}

const fontId = fs.readdirSync(path.join(ROOT, "src/content/fonts")).find((f) => f.endsWith(".md"))?.slice(0, -3);
const samples = [withWall && `/streetart/${withWall}/`, fontId && `/fonts/${fontId}/`].filter(Boolean);
const { server, baseUrl } = await serve();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  for (const sample of samples) {
    for (const { prefix } of LOCALES) {
      for (const width of WIDTHS) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        // Third-party font stylesheet: not needed for layout checks.
        await page.route((u) => !u.href.startsWith(baseUrl), (r) => r.abort());
        const url = `${prefix}${sample}`;
        await page.goto(baseUrl + url, { waitUntil: "load" });
        const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        if (scrollWidth > innerWidth) fail(`${url} at ${width}px: scrolls horizontally (${scrollWidth} > ${innerWidth})`);
        // The photo is shown, loaded and decoded (not only present in the markup).
        const img = page.locator(".detail.page .detail-left img");
        if (!(await img.isVisible())) fail(`${url} at ${width}px: photo not visible`);
        else {
          const natural = await img.evaluate((i) => i.decode().then(() => i.naturalWidth, () => 0));
          if (!natural) fail(`${url} at ${width}px: photo did not load`);
        }
        await page.close();
      }
    }
  }
  console.log(`browser: ${samples.length * LOCALES.length * WIDTHS.length} page loads (${samples.join(", ")})`);
} finally {
  await browser.close();
  server.close();
}

if (failures) {
  console.log(`${failures} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("check-photo-pages: all checks passed");
}
