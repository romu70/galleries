#!/usr/bin/env node
// Smoke test for the i18n routes (plan docs/french-language-plan.md, PR 1,
// widened in PR 1b per F14).
// Serves dist/ on loopback at the ROOT "/" (the site is served from the root
// since PR #84 — do not copy the outdated BASE_PATH = "/galleries/" from
// measure-load.mjs / check-artist-pages.mjs), then asserts over HTTP with
// Playwright's request API (no browser needed, the site is static):
//   - every pre-existing English URL returns 200 with page-specific English
//     text (not a word the menu also shows);
//   - every /fr/ route returns 200, <html lang="fr"> and a noindex meta, shows
//     its French text and none of the matching English text (PR 2);
//   - on EVERY page of both locales, internal URLs (href, data-route and the
//     #artist-links payload base used by the gallery script) stay in the
//     page's locale: under /fr/ on French pages, never under /fr/ on English
//     ones; every internal URL found returns 200.
// Usage: npm run build && node scripts/smoke-i18n.mjs

import { request } from "playwright";
import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";

const DIST = path.resolve("dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

async function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
      let file = path.join(DIST, urlPath);
      let stat = await fs.stat(file).catch(() => null);
      if (stat?.isDirectory()) {
        file = path.join(file, "index.html");
        stat = await fs.stat(file).catch(() => null);
      }
      if (!stat) {
        res.writeHead(404).end("not found");
        return;
      }
      const body = await fs.readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(500).end("error");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

// [url, page-specific English markers]: text that only this page renders, so a
// marker cannot be satisfied by the menu or layout shared by every page.
const EN_PAGES = [
  ["/", ["<title>Galleries</title>", "I'm passionate about fonts and street art"]],
  ["/streetart", ["<title>Street Art Gallery</title>", 'id="items-grid"', 'alt="Work by ']],
  ["/fonts", ["<title>Fonts Gallery</title>", 'id="items-grid"']],
  ["/about", ["<title>About</title>", "Welcome to my galleries web site.", "Added keyboard navigation", 'href="https://astro.build"']],
  ["/artists/ador", ["<title>Ador</title>", "Ador is a French street artist"]],
];
// RSS feeds are XML, not HTML pages: no lang attribute, English content only (plan F6).
const EN_FEEDS = [
  ["/fonts/rss.xml", "Fonts Gallery"],
  ["/streetart/rss.xml", "Street Art Gallery"],
];
// [url, French markers that must appear, English markers that must not].
// The artist page gets its French strings in PR 3: only its title is checked.
const FR_PAGES = [
  ["/fr/", ["<title>Galeries</title>", "Je suis passionné de typographie", "Galerie Street Art"], ["I'm passionate about fonts"]],
  ["/fr/streetart", ["<title>Galerie Street Art</title>", 'id="items-grid"', 'alt="Œuvre de '], ['alt="Work by ']],
  ["/fr/fonts", ["<title>Galerie Fonts</title>", 'id="items-grid"'], ["<title>Fonts Gallery</title>"]],
  [
    "/fr/about",
    ["<title>À propos</title>", "Bienvenue sur mon site de galeries.", "Journal des modifications", "Ajout de la navigation au clavier", 'href="https://astro.build"'],
    ["Welcome to my galleries web site.", "Changelog<", "Added new street arts"],
  ],
  ["/fr/artists/ador", ["<title>Ador</title>"], []],
];

// Astro escapes ' and & in expressions ({t("…")}): undo the entities so a
// marker matches the text a visitor reads, wherever it comes from.
function decode(html) {
  return html
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

const failures = [];
function check(name, cond, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures.push(name);
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// Internal URLs a page exposes: href and data-route attributes starting with a
// single "/", plus the base of the #artist-links payload (the gallery script
// builds artist URLs from it at runtime, so it never appears as an href).
function internalUrls(html) {
  const attrs = [...html.matchAll(/(?:href|data-route)="([^"]+)"/g)].map((m) => m[1]);
  const urls = attrs.filter((h) => h.startsWith("/") && !h.startsWith("//"));
  const payload = html.match(/<script type="application\/json" id="artist-links">([^<]*)<\/script>/);
  if (payload) urls.push(`${JSON.parse(payload[1]).base}/artists/`);
  return [...new Set(urls)];
}

// Shared assets (favicon, /_astro/) are intentionally root-based, not locale links.
const isPageUrl = (u) => !u.startsWith("/_astro/") && u !== "/favicon.svg";

const { server, baseUrl } = await serve();
const ctx = await request.newContext({ baseURL: baseUrl });
try {
  for (const [url, markers] of EN_PAGES) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`EN 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    for (const marker of markers) check(`EN content ${url}: ${marker}`, decode(body).includes(marker), "missing");
    check(`EN lang ${url}`, body.includes('lang="en"'), "missing lang=en");
  }

  for (const [url, marker] of EN_FEEDS) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`EN feed 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    check(`EN feed content ${url}`, body.includes(marker), `missing "${marker}"`);
  }

  for (const [url, present, absent] of FR_PAGES) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    const text = decode(body);
    check(`FR 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    for (const marker of present) check(`FR content ${url}: ${marker}`, text.includes(marker), "missing");
    for (const marker of absent) check(`FR no English ${url}: ${marker}`, !text.includes(marker), "still present");
    check(`FR lang ${url}`, body.includes('lang="fr"'), "missing lang=fr");
    check(`FR noindex ${url}`, /name="robots" content="noindex"/.test(body), "missing noindex");
  }

  // Locale invariant on every page, not only the homes (plan F14).
  const found = new Set();
  const pages = [...EN_PAGES.map(([url]) => [url, "en"]), ...FR_PAGES.map(([url]) => [url, "fr"])];
  for (const [url, locale] of pages) {
    const urls = internalUrls(await (await ctx.get(url)).text());
    urls.forEach((u) => found.add(u));
    const pageUrls = urls.filter(isPageUrl);
    check(`${url}: found internal page URLs`, pageUrls.length > 0, "none found");
    const wrong =
      locale === "fr"
        ? pageUrls.filter((u) => !u.startsWith("/fr/"))
        : pageUrls.filter((u) => u.startsWith("/fr/") || u === "/fr"); // switcher ships in PR 3
    check(`${url}: page URLs stay in locale "${locale}"`, wrong.length === 0, wrong.join(", "));
  }
  // Every internal URL found resolves (the payload base is a prefix, not a page).
  for (const u of [...found].filter((u) => !u.endsWith("/artists/")).sort()) {
    const resp = await ctx.get(u);
    check(`resolves ${u}`, resp.status() === 200, `status ${resp.status()}`);
  }
} finally {
  await ctx.dispose();
  server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
