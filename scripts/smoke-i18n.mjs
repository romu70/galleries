#!/usr/bin/env node
// Smoke test for the i18n routes (plan docs/french-language-plan.md, PR 1).
// Serves dist/ on loopback at the ROOT "/" (the site is served from the root
// since PR #84 — do not copy the outdated BASE_PATH = "/galleries/" from
// measure-load.mjs / check-artist-pages.mjs), then asserts over HTTP with
// Playwright's request API (no browser needed, the site is static):
//   - every pre-existing English URL returns 200 with its English content;
//   - every /fr/ route returns 200, <html lang="fr"> and a noindex meta;
//   - crawling internal links from both locale homes: no 404, links found on
//     /fr/ pages stay under /fr/, links on / pages do not point into /fr/.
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

const EN_PAGES = [
  ["/", "Galleries"],
  ["/streetart", "Street Art Gallery"],
  ["/fonts", "Fonts Gallery"],
  ["/about", "About"],
  ["/artists/ador", "Ador"],
];
// RSS feeds are XML, not HTML pages: no lang attribute, English content only (plan F6).
const EN_FEEDS = [
  ["/fonts/rss.xml", "Fonts Gallery"],
  ["/streetart/rss.xml", "Street Art Gallery"],
];
const FR_PAGES = ["/fr/", "/fr/streetart", "/fr/fonts", "/fr/about", "/fr/artists/ador"];

const failures = [];
function check(name, cond, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures.push(name);
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

function internalLinks(html) {
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
  return [...new Set(hrefs.filter((h) => h.startsWith("/") && !h.startsWith("//") && h !== "#"))];
}

const { server, baseUrl } = await serve();
const ctx = await request.newContext({ baseURL: baseUrl });
try {
  for (const [url, marker] of EN_PAGES) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`EN 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    check(`EN content ${url}`, body.includes(marker), `missing "${marker}"`);
    check(`EN lang ${url}`, body.includes('lang="en"'), "missing lang=en");
  }

  for (const [url, marker] of EN_FEEDS) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`EN feed 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    check(`EN feed content ${url}`, body.includes(marker), `missing "${marker}"`);
  }

  for (const url of FR_PAGES) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`FR 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    check(`FR lang ${url}`, body.includes('lang="fr"'), "missing lang=fr");
    check(`FR noindex ${url}`, /name="robots" content="noindex"/.test(body), "missing noindex");
  }

  const homeLinks = {};
  for (const home of ["/", "/fr/"]) {
    const resp = await ctx.get(home);
    homeLinks[home] = internalLinks(await resp.text());
    check(`crawl ${home}: found internal links`, homeLinks[home].length > 0, "no links found");
  }
  for (const home of ["/", "/fr/"]) {
    for (const href of homeLinks[home]) {
      const resp = await ctx.get(href);
      check(`crawl ${home} -> ${href}`, resp.status() === 200, `status ${resp.status()}`);
    }
  }
  // Shared assets (favicon, /_astro/) are intentionally root-based, not locale links.
  const isPageLink = (h) => !h.startsWith("/_astro/") && h !== "/favicon.svg";
  const frOutside = homeLinks["/fr/"].filter((h) => isPageLink(h) && !h.startsWith("/fr/"));
  check("crawl /fr/: all page links stay under /fr/", frOutside.length === 0, frOutside.join(", "));
  const enIntoFr = homeLinks["/"].filter((h) => isPageLink(h) && h.startsWith("/fr/"));
  check("crawl /: no page links point into /fr/ (switcher ships in PR 3)", enIntoFr.length === 0, enIntoFr.join(", "));
} finally {
  await ctx.dispose();
  server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
