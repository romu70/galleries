#!/usr/bin/env node
// Checks for the map of an artist's works (docs/artist-map-plan.md, PR 2),
// on dist/ served on loopback, in Chromium, in both locales:
// - the map section is on /artists/ador/;
// - at 390 × 700 px, no map library, style or tile request before the
//   section is scrolled to, and tile requests after (D6, D13);
// - one marker per pin of #artist-map-data (D11);
// - the section height does not change when the map loads (D14).
// Needs network access to tiles.openfreemap.org.
//
// Usage: npm run build && node scripts/check-artist-map.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const TILE_HOST = "tiles.openfreemap.org";
const SLUG = "ador";
// Phone viewport, and the IntersectionObserver rootMargin of ArtistMap.astro.
const VIEWPORT = { width: 390, height: 700 };
const ROOT_MARGIN = 100;
const LOCALES = [
  { locale: "en", prefix: "" },
  { locale: "fr", prefix: "fr/" },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

function serveDist() {
  if (!fs.existsSync(path.join(DIST, "index.html"))) {
    console.error("dist/ not found: run `npm run build` first.");
    process.exit(1);
  }
  const server = http.createServer((req, res) => {
    let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(DIST)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) return res.writeHead(404).end("Not found");
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}/` })));
}

// A request made for the map: the style or tiles, or the MapLibre chunks.
const isMapRequest = (url) => url.includes(TILE_HOST) || /\/_astro\/maplibre-gl/.test(url);

async function checkLocale(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const url = new URL(`${prefix}artists/${SLUG}/`, baseUrl).href;
  const context = await browser.newContext({ viewport: VIEWPORT });
  const page = await context.newPage();
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(1500);

    const section = page.locator("#artist-map");
    if ((await section.count()) !== 1) {
      errors.push(`${locale}: no #artist-map section`);
      return errors;
    }
    const sectionTop = await section.evaluate((el) => el.getBoundingClientRect().top);
    if (sectionTop < VIEWPORT.height + ROOT_MARGIN) {
      errors.push(`${locale}: the section starts at ${Math.round(sectionTop)} px, inside the first screen (+${ROOT_MARGIN} px margin); the lazy-load check needs a longer page`);
    }
    const early = requests.filter(isMapRequest);
    if (early.length > 0) errors.push(`${locale}: ${early.length} map request(s) before scrolling, e.g. ${early[0]}`);

    const heightBefore = await section.evaluate((el) => el.getBoundingClientRect().height);
    // Tiles are fetched by the MapLibre worker, after the page's own requests.
    const tileRequest = page.waitForRequest((r) => r.url().includes(TILE_HOST) && /\.pbf$/.test(r.url()) && !r.url().includes("/fonts/"), { timeout: 20000 });
    await section.scrollIntoViewIfNeeded();
    await page.locator("#artist-map .maplibregl-canvas").waitFor({ timeout: 20000 });
    await page.waitForFunction(() => document.querySelectorAll("#artist-map .maplibregl-marker").length > 0, null, { timeout: 20000 });
    await page.waitForLoadState("networkidle");
    const heightAfter = await section.evaluate((el) => el.getBoundingClientRect().height);
    if (Math.abs(heightAfter - heightBefore) > 0.5) errors.push(`${locale}: section height ${heightBefore} px before the map loads, ${heightAfter} px after`);

    await tileRequest.catch(() => errors.push(`${locale}: no tile request within 20 s of scrolling`));
    if (await section.evaluate((el) => el.hidden)) errors.push(`${locale}: the section was hidden (style or map init failed)`);

    const pinCount = await page.evaluate(() => JSON.parse(document.getElementById("artist-map-data").textContent).pins.length);
    const markerCount = await page.locator("#artist-map .maplibregl-marker").count();
    if (pinCount === 0) errors.push(`${locale}: #artist-map-data has no pins`);
    if (markerCount !== pinCount) errors.push(`${locale}: ${markerCount} markers for ${pinCount} pins`);

    const attribution = (await page.locator("#artist-map .maplibregl-ctrl-attrib").innerText()).trim();
    if (!/OpenStreetMap/.test(attribution) || !/OpenFreeMap/.test(attribution)) errors.push(`${locale}: attribution "${attribution}" lacks OpenStreetMap or OpenFreeMap`);

    for (const message of pageErrors) errors.push(`${locale}: page error: ${message}`);
    console.log(`${locale}: section at ${Math.round(sectionTop)} px, height ${heightAfter} px, ${markerCount} markers / ${pinCount} pins`);
  } catch (error) {
    errors.push(`${locale}: ${error.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
  return errors;
}

const { server, baseUrl } = await serveDist();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
try {
  for (const locale of LOCALES) errors.push(...(await checkLocale(browser, baseUrl, locale)));
} finally {
  await browser.close();
  server.close();
}
if (errors.length > 0) {
  console.error(`check-artist-map: ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("check-artist-map: OK");
