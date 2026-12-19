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
// - with the style unreachable, the message and both gallery links show (D16);
// - phase 2 PR 1 (docs/map-phase2-plan.md), near me, at 390 x 800 and
//   1440 x 900: a position in Nantes frames the 3 nearest pins and names the
//   nearest distance; a move of 100 m moves the dot only (D5, D6); a second
//   press removes the dot; a position in Berlin gives km; a refusal, and no
//   position, show "Location not available" and leave the map where it was
//   (D6, D7); the message's link scrolls to the section below the map (D22);
//   no request URL holds the coordinates (D4);
// - the map's bottom is 1rem above the viewport's bottom, and only the
//   "About your position" section lies below it (phase 1 D14, phase 2 D22);
// - dist/map/index.html and dist/fr/map/index.html are under 50 KB gzip (D17).
// Needs network access to tiles.openfreemap.org.
//
// Usage: npm run build && node scripts/check-map.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const TILE_HOST = "tiles.openfreemap.org";
const WIDTHS = [390, 768, 1200, 1440];
const HEIGHT = 800;
const MAX_GZIP = 50_000; // phase 2 D17
const NANTES = { latitude: 47.2184, longitude: -1.5536 };
const NANTES_MOVED = { latitude: 47.2193, longitude: -1.5536 }; // 100 m north
const BERLIN = { latitude: 52.52, longitude: 13.405 };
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

      errors.push(...(await checkLayout(page, label)));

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

// Phase 1 D14 and phase 2 D22, before any scroll: no horizontal scroll; the
// map ends 1rem above the viewport's bottom; below it, only the section.
async function checkLayout(page, label) {
  const errors = [];
  const layout = await page.evaluate(() => {
    const map = document.getElementById("site-map").getBoundingClientRect();
    const about = document.getElementById("about-position");
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const below = [...document.body.querySelectorAll("*")]
      .filter((el) => !about.contains(el) && !el.closest("#site-map") && el.getClientRects().length > 0)
      .filter((el) => {
        const rect = el.getBoundingClientRect();
        return rect.height > 0 && rect.width > 0 && rect.top >= map.bottom - 0.5;
      })
      .map((el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + (el.className && typeof el.className === "string" ? `.${el.className.split(" ")[0]}` : ""));
    return {
      w: document.documentElement.scrollWidth,
      iw: innerWidth,
      ih: innerHeight,
      gap: innerHeight - map.bottom,
      rem,
      aboutTop: about?.getBoundingClientRect().top ?? null,
      below,
    };
  });
  if (layout.w > layout.iw) errors.push(`${label}: page scrolls horizontally (${layout.w} px wide)`);
  if (Math.abs(layout.gap - layout.rem) > 1) errors.push(`${label}: the map ends ${layout.gap.toFixed(1)} px above the viewport's bottom, expected 1rem (${layout.rem} px)`);
  if (layout.aboutTop === null) errors.push(`${label}: no #about-position section`);
  else if (layout.aboutTop < layout.ih - layout.gap - 0.5) errors.push(`${label}: #about-position starts above the map's bottom`);
  if (layout.below.length > 0) errors.push(`${label}: below the map, besides the section: ${layout.below.join(", ")}`);
  return errors;
}

const dataset = (page) => page.evaluate(() => ({ ...document.getElementById("site-map").dataset }));
const waitForDataset = (page, key, value, timeout = 20000) =>
  page.waitForFunction(([k, v]) => document.getElementById("site-map").dataset[k] === v, [key, value], { timeout });

function metres(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// D7: the same formats as site-map-client.ts.
function formatDistance(m, locale) {
  if (m < 1000) return new Intl.NumberFormat(locale, { style: "unit", unit: "meter", maximumFractionDigits: 0 }).format(m);
  return new Intl.NumberFormat(locale, { style: "unit", unit: "kilometer", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(m / 1000);
}

function nearestPins(data, position) {
  const here = [position.longitude, position.latitude];
  return [...data.streetart.features, ...data.fonts.features]
    .map((feature) => ({ pin: feature.geometry.coordinates, m: metres(here, feature.geometry.coordinates) }))
    .sort((a, b) => a.m - b.m)
    .slice(0, 3);
}

const inBounds = (bounds, [lng, lat]) => lng >= bounds[0] && lng <= bounds[2] && lat >= bounds[1] && lat <= bounds[3];
const message = (page) =>
  page.evaluate(() => {
    const el = document.querySelector("#site-map .site-map-message");
    return el.hidden ? null : el.querySelector(".site-map-message-text").textContent;
  });

// Press the button with a position set, and check the framing and the message.
async function locateAndCheck(page, data, position, locale, label) {
  const errors = [];
  await page.locator("#site-map .site-map-locate").click();
  await waitForDataset(page, "locate", "on");
  const state = await dataset(page);
  const bounds = state.bounds.split(",").map(Number);
  const nearest = nearestPins(data, position);
  const expected = data.locate.nearest.replace("{distance}", formatDistance(nearest[0].m, locale));
  const text = await message(page);
  if (text !== expected) errors.push(`${label}: message "${text}", expected "${expected}"`);
  if (!inBounds(bounds, [position.longitude, position.latitude])) errors.push(`${label}: the position is outside the view (${state.bounds})`);
  nearest.forEach(({ pin }, i) => {
    if (!inBounds(bounds, pin)) errors.push(`${label}: nearest pin ${i + 1} (${pin.join(",")}) is outside the view (${state.bounds})`);
  });
  const dot = state.dot.split(",").map(Number);
  if (Math.abs(dot[0] - position.longitude) > 1e-5 || Math.abs(dot[1] - position.latitude) > 1e-5) errors.push(`${label}: dot at ${state.dot}`);
  return { errors, nearest, state };
}

async function checkNearMe(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const url = new URL(`${prefix}map/`, baseUrl).href;
  for (const [width, height] of [
    [390, 800],
    [1440, 900],
  ]) {
    const label = `${locale} ${width}x${height} near me`;
    const requests = [];
    const context = await browser.newContext({ viewport: { width, height }, permissions: ["geolocation"], geolocation: NANTES, locale });
    const page = await context.newPage();
    page.on("request", (request) => requests.push(request.url()));
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    try {
      await page.goto(url, { waitUntil: "load" });
      if ((await waitForMap(page)).state !== "ready") {
        errors.push(`${label}: map not ready`);
        continue;
      }
      errors.push(...(await checkLayout(page, label)));
      const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));

      // Nantes: under 1 km, the 3 nearest pins in view.
      const nantes = await locateAndCheck(page, data, NANTES, locale, `${label}, Nantes`);
      errors.push(...nantes.errors);
      if (nantes.nearest[0].m >= 1000) errors.push(`${label}: the nearest pin to Nantes is ${Math.round(nantes.nearest[0].m)} m away in the data`);

      // 100 m away: the dot moves, the map does not, no error message (D5, D6).
      await context.setGeolocation(NANTES_MOVED);
      const expectedDot = `${NANTES_MOVED.longitude.toFixed(6)},${NANTES_MOVED.latitude.toFixed(6)}`;
      await waitForDataset(page, "dot", expectedDot).catch(() => errors.push(`${label}: the dot did not move to ${expectedDot}`));
      await page.waitForTimeout(1000);
      const moved = await dataset(page);
      if (moved.zoom !== nantes.state.zoom || moved.center !== nantes.state.center) errors.push(`${label}: the map moved with the position (zoom ${nantes.state.zoom} → ${moved.zoom}, centre ${nantes.state.center} → ${moved.center})`);
      const movedBounds = moved.bounds.split(",").map(Number);
      nantes.nearest.forEach(({ pin }, i) => {
        if (!inBounds(movedBounds, pin)) errors.push(`${label}: after the move, nearest pin ${i + 1} left the view`);
      });
      const movedText = await message(page);
      if (movedText !== data.locate.nearest.replace("{distance}", formatDistance(nantes.nearest[0].m, locale))) errors.push(`${label}: after the move, message "${movedText}"`);

      // A second press removes the dot and the message.
      await page.locator("#site-map .site-map-locate").click();
      await waitForDataset(page, "locate", "off");
      const off = await dataset(page);
      if (off.dot) errors.push(`${label}: the dot is still at ${off.dot} after the second press`);
      if ((await message(page)) !== null) errors.push(`${label}: the message stays after the second press`);
      if ((await page.locator("#site-map .site-map-locate").getAttribute("aria-pressed")) !== "false") errors.push(`${label}: aria-pressed is not false after the second press`);

      // Berlin: far from every pin, distance in km.
      await context.setGeolocation(BERLIN);
      const berlin = await locateAndCheck(page, data, BERLIN, locale, `${label}, Berlin`);
      errors.push(...berlin.errors);
      if (berlin.nearest[0].m < 1000) errors.push(`${label}: a pin is under 1 km from Berlin in the data: the km case is not tested`);
      await page.locator("#site-map .site-map-locate").click();
      await waitForDataset(page, "locate", "off");

      // D4: no request URL holds the coordinates.
      for (const position of [NANTES, NANTES_MOVED, BERLIN]) {
        const needles = [position.latitude.toFixed(3), position.longitude.toFixed(3)];
        const leak = requests.find((request) => needles.some((needle) => request.includes(needle)));
        if (leak) errors.push(`${label}: a request URL holds the coordinates: ${leak}`);
      }
      for (const text of pageErrors) errors.push(`${label}: page error: ${text}`);
      console.log(`${label}: Nantes ${Math.round(nantes.nearest[0].m)} m, Berlin ${Math.round(berlin.nearest[0].m / 1000)} km, map still after a 100 m move, ${requests.length} requests without coordinates`);
    } catch (error) {
      errors.push(`${label}: ${error.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }
  return errors;
}

// D6, D7, D22: refusal, then no position; the link scrolls to the section.
async function checkNearMeUnavailable(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const url = new URL(`${prefix}map/`, baseUrl).href;
  for (const [width, height] of [
    [390, 800],
    [1440, 900],
  ]) {
    for (const [name, options] of [
      ["refused", {}],
      ["no position", { permissions: ["geolocation"] }],
    ]) {
      const label = `${locale} ${width}x${height} ${name}`;
      const context = await browser.newContext({ viewport: { width, height }, locale, ...options });
      if (name === "no position") await context.setGeolocation(null);
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: "load" });
        if ((await waitForMap(page)).state !== "ready") {
          errors.push(`${label}: map not ready`);
          continue;
        }
        const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));
        const before = await dataset(page);
        const button = page.locator("#site-map .site-map-locate");
        const start = Date.now();
        await button.click();
        // The client waits up to 20 s for a first position (its timeout).
        await waitForDataset(page, "locate", "unavailable", 30000).catch(() => errors.push(`${label}: state "${before.locate}" → no "unavailable"`));
        const seconds = ((Date.now() - start) / 1000).toFixed(1);
        await page.waitForTimeout(500);
        const after = await dataset(page);
        const text = await message(page);
        if (text !== data.locate.unavailable) errors.push(`${label}: message "${text}", expected "${data.locate.unavailable}"`);
        if (after.zoom !== before.zoom || after.center !== before.center) errors.push(`${label}: the map moved (zoom ${before.zoom} → ${after.zoom}, centre ${before.center} → ${after.center})`);
        if (await button.isDisabled()) errors.push(`${label}: the button is disabled`);
        if ((await button.getAttribute("aria-pressed")) !== "false") errors.push(`${label}: aria-pressed is not false`);
        if (after.dot) errors.push(`${label}: a dot is shown at ${after.dot}`);
        if (width === 390) {
          await page.locator('#site-map .site-map-message a[href="#about-position"]').click();
          await page.waitForTimeout(500);
          const top = await page.evaluate(() => ({ top: document.getElementById("about-position").getBoundingClientRect().top, ih: innerHeight, y: scrollY }));
          if (!(top.y > 0 && top.top >= -1 && top.top < top.ih)) errors.push(`${label}: the link did not scroll to the section (scrollY ${top.y}, section top ${top.top})`);
        }
        console.log(`${label}: "${text}" after ${seconds} s, map unchanged, button enabled`);
      } catch (error) {
        errors.push(`${label}: ${error.message.split("\n")[0]}`);
      } finally {
        await context.close();
      }
    }
  }
  return errors;
}

// D17: page size.
function checkSize() {
  const errors = [];
  for (const file of ["map/index.html", "fr/map/index.html"]) {
    const size = zlib.gzipSync(fs.readFileSync(path.join(DIST, file)), { level: 9 }).length;
    if (size > MAX_GZIP) errors.push(`dist/${file} is ${size} bytes gzip, over ${MAX_GZIP}`);
    console.log(`dist/${file}: ${size} bytes gzip (limit ${MAX_GZIP})`);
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
const errors = [...checkSize()];
try {
  for (const locale of LOCALES) {
    errors.push(...(await checkNearMe(browser, baseUrl, locale)));
    errors.push(...(await checkNearMeUnavailable(browser, baseUrl, locale)));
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
