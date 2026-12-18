#!/usr/bin/env node
// Checks for the map of every photo (docs/map-plan.md, PR 3), on dist/ served
// on loopback, in Chromium, in both locales:
// - the menu links to the map page of the same locale (D17), on the home
//   page, a gallery, the About page and a photo page;
// - at 390, 768, 1200 and 1440 px: the map starts, tiles are requested, the
//   page scrolls neither way (D14), and per category the pins on screen plus
//   the bubble counts equal the pins in #site-map-data: no pin lost (D6, D18);
// - the legend gives each category's number of places and links to its
//   gallery (D8, D20); the attribution names OpenStreetMap and OpenFreeMap;
// - a click on a bubble zooms in (D6);
// - PR 4: every popup entry links to a photo page of the same locale that
//   exists in dist/, one popup per pin; a click on a pin of each category
//   opens its popup (count, place, photos newest first, links), the focus
//   goes into it, and Escape closes it (D7);
// - with the style unreachable, the message and both gallery links show (D16).
// Needs network access to tiles.openfreemap.org.
//
// Usage: npm run build && node scripts/check-map.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const TILE_HOST = "tiles.openfreemap.org";
const WIDTHS = [390, 768, 1200, 1440];
const HEIGHT = 800;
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
  if (!fs.existsSync(path.join(DIST, "map", "index.html"))) {
    console.error("dist/map/index.html not found: run `npm run build` first.");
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

// One photo page, for the menu check.
const photoId = fs
  .readdirSync(path.join(DIST, "streetart"), { withFileTypes: true })
  .find((entry) => entry.isDirectory() && /^\d{4}-\d{2}-\d{2}-/.test(entry.name))?.name;

async function waitForMap(page) {
  await page.waitForFunction(() => document.getElementById("site-map")?.dataset.state, null, { timeout: 30000 });
  return page.evaluate(() => ({ ...document.getElementById("site-map").dataset }));
}

async function checkMenu(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 1440, height: HEIGHT } });
  const page = await context.newPage();
  const expected = `/${prefix}map`;
  const pages = ["", "streetart/", "about/", ...(photoId ? [`streetart/${photoId}/`] : [])];
  if (!photoId) errors.push("no photo page found in dist/streetart/");
  try {
    for (const url of pages) {
      await page.goto(new URL(`${prefix}${url}`, baseUrl).href);
      const hrefs = await page.locator("#menu a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      if (!hrefs.some((href) => href.replace(/\/$/, "") === expected)) errors.push(`${locale} /${prefix}${url}: no menu link to ${expected} (menu: ${hrefs.join(", ")})`);
    }
  } finally {
    await context.close();
  }
  return errors;
}

async function checkMap(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const url = new URL(`${prefix}map/`, baseUrl).href;
  for (const width of WIDTHS) {
    const label = `${locale} ${width}px`;
    const context = await browser.newContext({ viewport: { width, height: HEIGHT } });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    try {
      const tileRequest = page.waitForRequest((r) => r.url().includes(TILE_HOST) && /\.pbf$/.test(r.url()) && !r.url().includes("/fonts/"), { timeout: 30000 });
      await page.goto(url, { waitUntil: "load" });
      const state = await waitForMap(page);
      if (state.state !== "ready") {
        errors.push(`${label}: map state "${state.state}"`);
        continue;
      }
      await tileRequest.catch(() => errors.push(`${label}: no tile request`));

      const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));
      const pins = { streetart: data.streetart.features.length, fonts: data.fonts.features.length };
      if (pins.streetart === 0 || pins.fonts === 0) errors.push(`${label}: #site-map-data has ${pins.streetart} street-art and ${pins.fonts} font pins`);
      if (Number(state.renderedStreetart) !== pins.streetart) errors.push(`${label}: ${state.renderedStreetart} street-art pins on screen (bubbles counted), ${pins.streetart} in the data`);
      if (Number(state.renderedFonts) !== pins.fonts) errors.push(`${label}: ${state.renderedFonts} font pins on screen (bubbles counted), ${pins.fonts} in the data`);

      const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, iw: innerWidth, ih: innerHeight }));
      if (size.w > size.iw) errors.push(`${label}: page scrolls horizontally (${size.w} px wide)`);
      if (size.h > size.ih + 1) errors.push(`${label}: page scrolls vertically (${size.h} px tall for ${size.ih} px)`);

      const legend = await page.locator(".map-legend li").evaluateAll((items) => items.map((li) => ({ text: li.textContent.replace(/\s+/g, " ").trim(), href: li.querySelector("a")?.getAttribute("href") })));
      const expectedLegend = [
        [pins.streetart, `/${prefix}streetart/`],
        [pins.fonts, `/${prefix}fonts/`],
      ];
      expectedLegend.forEach(([count, href], i) => {
        if (!legend[i] || !legend[i].text.includes(`${count} `)) errors.push(`${label}: legend item ${i} "${legend[i]?.text}" lacks the count ${count}`);
        if (legend[i]?.href !== href) errors.push(`${label}: legend item ${i} links to "${legend[i]?.href}", expected "${href}"`);
      });

      const attribution = (await page.locator("#site-map .maplibregl-ctrl-attrib").innerText()).trim();
      if (!/OpenStreetMap/.test(attribution) || !/OpenFreeMap/.test(attribution)) errors.push(`${label}: attribution "${attribution}" lacks OpenStreetMap or OpenFreeMap`);

      // D7: popup data, one entry per pin, links to existing photo pages.
      for (const [category, collection] of [["streetart", "streetart"], ["fonts", "fonts"]]) {
        const popups = data.popups[category];
        if (popups.length !== pins[category]) errors.push(`${label}: ${popups.length} ${category} popups for ${pins[category]} pins`);
        for (const [i, pin] of popups.entries()) {
          if (!pin.place) errors.push(`${label}: ${category} pin ${i} has no place`);
          if (!pin.label.startsWith(`${pin.photos.length} `)) errors.push(`${label}: ${category} pin ${i} label "${pin.label}" for ${pin.photos.length} photos`);
          for (const photo of pin.photos) {
            const prefixOk = photo.url.startsWith(`/${prefix}${collection}/`);
            const file = path.join(DIST, decodeURIComponent(photo.url), "index.html");
            if (!prefixOk || !fs.existsSync(file)) errors.push(`${label}: ${category} pin ${i} links to ${photo.url}, not a ${collection} photo page of this locale in dist/`);
          }
        }
      }

      // D7: a click on a pin opens its popup; Escape closes it.
      if (width === 1440 || width === 390) {
        const box = await page.locator("#site-map .site-map-canvas").boundingBox();
        for (const category of ["streetart", "fonts"]) {
          const sample = state[category === "streetart" ? "pinStreetart" : "pinFonts"];
          if (!sample) {
            // On a phone every pin of a category can be inside a bubble at
            // the opening view; at 1440 px both categories have lone pins.
            if (width === 1440) errors.push(`${label}: no ${category} pin reachable by a click at the opening view`);
            continue;
          }
          const [index, x, y] = sample.split(",").map(Number);
          const expected = data.popups[category][index];
          await page.mouse.click(box.x + x, box.y + y);
          const popup = page.locator("#site-map .site-map-popup");
          try {
            await popup.waitFor({ timeout: 5000 });
          } catch {
            errors.push(`${label}: clicking the ${category} pin ${index} at ${x},${y} opened no popup`);
            continue;
          }
          const title = (await popup.locator(".popup-title").textContent()).trim();
          const place = (await popup.locator(".popup-place").textContent()).trim();
          if (title !== expected.label) errors.push(`${label}: ${category} popup title "${title}", expected "${expected.label}"`);
          if (place !== expected.place) errors.push(`${label}: ${category} popup place "${place}", expected "${expected.place}"`);
          const hrefs = await popup.locator(".popup-photos a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
          if (hrefs.join() !== expected.photos.map((p) => p.url).join()) errors.push(`${label}: ${category} popup links ${hrefs.join(", ")}, expected ${expected.photos.map((p) => p.url).join(", ")}`);
          const dates = await popup.locator(".popup-photos time").evaluateAll((els) => els.map((el) => el.getAttribute("datetime")));
          if (dates.join() !== [...dates].sort().reverse().join()) errors.push(`${label}: ${category} popup photos are not newest first: ${dates.join(", ")}`);
          if (!(await popup.evaluate((el) => el.contains(document.activeElement)))) errors.push(`${label}: focus is not in the ${category} popup`);
          await page.keyboard.press("Escape");
          await popup.waitFor({ state: "detached", timeout: 5000 }).catch(() => errors.push(`${label}: Escape did not close the ${category} popup`));
        }
      }

      // D6: a click on a bubble zooms in.
      if (width === 1440) {
        const [category, x, y] = (state.bubble ?? "").split(",");
        if (!category) errors.push(`${label}: no bubble on screen at the opening view`);
        else {
          const box = await page.locator("#site-map .site-map-canvas").boundingBox();
          const before = Number(state.zoom);
          await page.mouse.click(box.x + Number(x), box.y + Number(y));
          await page
            .waitForFunction((z) => Number(document.getElementById("site-map").dataset.zoom) > z + 0.5, before, { timeout: 10000 })
            .catch(() => errors.push(`${label}: clicking the ${category} bubble at ${x},${y} did not zoom in (zoom ${before})`));
        }
      }

      for (const message of pageErrors) errors.push(`${label}: page error: ${message}`);
      console.log(`${label}: ${state.renderedStreetart}/${pins.streetart} street-art and ${state.renderedFonts}/${pins.fonts} font pins on screen, zoom ${state.zoom}`);
    } catch (error) {
      errors.push(`${label}: ${error.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }
  return errors;
}

// D16: the style cannot be fetched.
async function checkFallback(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const context = await browser.newContext({ viewport: { width: 390, height: HEIGHT } });
  const page = await context.newPage();
  try {
    await page.route((url) => url.hostname === TILE_HOST, (route) => route.abort());
    await page.goto(new URL(`${prefix}map/`, baseUrl).href);
    const state = await waitForMap(page);
    if (state.state !== "failed") errors.push(`${locale} fallback: map state "${state.state}" with the tile host blocked`);
    const fallback = page.locator("#site-map .site-map-fallback:not([hidden])").first();
    if (!(await fallback.isVisible())) errors.push(`${locale} fallback: message not visible`);
    else {
      const hrefs = await fallback.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      for (const href of [`/${prefix}streetart/`, `/${prefix}fonts/`]) if (!hrefs.includes(href)) errors.push(`${locale} fallback: no link to ${href} (${hrefs.join(", ")})`);
    }
    console.log(`${locale}: fallback shown with the tile host blocked`);
  } catch (error) {
    errors.push(`${locale} fallback: ${error.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
  return errors;
}

const { server, baseUrl } = await serveDist();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [];
try {
  for (const locale of LOCALES) {
    errors.push(...(await checkMenu(browser, baseUrl, locale)));
    errors.push(...(await checkMap(browser, baseUrl, locale)));
    errors.push(...(await checkFallback(browser, baseUrl, locale)));
  }
} finally {
  await browser.close();
  server.close();
}
if (errors.length > 0) {
  console.error(`check-map: ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log("check-map: OK");
