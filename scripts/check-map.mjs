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
// - dist/map/index.html and dist/fr/map/index.html are under 50 KB gzip (D17);
// - phase 2 PR 2, the legend's check boxes: unchecking fonts hides them
//   (0 on screen), writes ?show=streetart and disables the street-art box
//   (D8–D10); keyboard (Space) works; /map/?show=fonts opens with street art
//   hidden and the language switcher keeps ?show=; near me measures and
//   frames among the shown category, and a toggle while located updates the
//   distance without moving the map (D15); a location revoked after the first
//   position removes the dot and shows the message (D6);
// - phase 2 PR 3, filters: /map/?artist=<slug> shows the pins holding one of
//   that artist's photos and no font, framed on them (at most zoom 15), with
//   the chip "Artist: <name>" and both check boxes disabled (D11–D14, D19);
//   ?q=<city> likewise with "Search: <city>"; ?artist=<tag of an artist
//   without a page> by its tag; a partial pin's popup lists only its matching
//   photos under a recounted title (D13); each chip's ✕ removes its parameter,
//   restores the counts and the toggle state (?show= kept while filtered);
//   ?q=zzz shows "No photos match." and "Clear filters", which clears both;
//   ?artist=nobody shows the whole map and is dropped from the URL (D20); near
//   me measures among the matches, then among all once cleared (D15); with
//   two chips the map still fills the first screen at 390 x 800, and wrapped
//   chips keep their own tap areas; the legend's street-art count is the
//   places shown and a filter change is announced; every map photo's search
//   text and tags equal the gallery's.
// Nearby list (docs/nearby-plan.md, PR 1): no list before a position; after
//   one, the 10 nearest shown places in order, with their distance, photo
//   count and newest photo's link (in dist/); the message links to the list,
//   in at most two lines; a 10 m move changes nothing, a 100 m move sorts the
//   list and the message again from the dot, the map still and the focused
//   item still focused; "Show 10 more" adds 10 and focuses the first new one;
//   unchecking fonts and ?artist= are followed, ?q=zzzz hides the list.
// Needs network access to tiles.openfreemap.org.
//
// Usage: npm run build && node scripts/check-map.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { chromium } from "playwright";
import { matches, tokenize } from "../src/lib/gallery-search.mjs";
import { normalizeName } from "../src/lib/artist-name.mjs";

const DIST = path.join(process.cwd(), "dist");
const TILE_HOST = "tiles.openfreemap.org";
const WIDTHS = [390, 412, 768, 1200, 1440]; // 412: the legend wraps differently
const HEIGHT = 800;
const MAX_GZIP = 50_000; // phase 2 D17
const NANTES = { latitude: 47.2184, longitude: -1.5536, accuracy: 40 };
const NANTES_MOVED = { latitude: 47.2193, longitude: -1.5536, accuracy: 40 }; // 100 m north
const BERLIN = { latitude: 52.52, longitude: 13.405, accuracy: 40 };
const BUBBLE_SHIFT = 18; // site-map-client.ts: pins drawn aside below zoom 16
const PIN_RADIUS = 10; // a pin's drawn half-size, outline included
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
      // Phase 2 D8: the check boxes, shown once the map has started, keep the
      // legend's size: hiding them again changes neither it nor the map's top.
      const stable = await page.evaluate(() => {
        const measure = () => [document.querySelector(".map-legend").getBoundingClientRect().height, document.getElementById("site-map").getBoundingClientRect().top];
        const boxes = [...document.querySelectorAll(".map-legend input[data-category]")];
        const shown = measure();
        boxes.forEach((box) => (box.hidden = true));
        const hidden = measure();
        boxes.forEach((box) => (box.hidden = false));
        return { shown, hidden, visible: boxes.every((box) => getComputedStyle(box).visibility === "visible") };
      });
      if (!stable.visible) errors.push(`${label}: the check boxes are not visible once the map has started`);
      if (stable.shown.join() !== stable.hidden.join()) errors.push(`${label}: the legend changes size when the check boxes appear (height and map top ${stable.hidden.join("/")} → ${stable.shown.join("/")})`);
      const targets = await page.locator(".map-legend .legend-toggle").evaluateAll((labels) => labels.map((l) => l.getBoundingClientRect()).map((r) => [r.width, r.height]));
      for (const [w, h] of targets) if (w < 44 || h < 44) errors.push(`${label}: a check box target is ${w}x${h} px, under 44x44`);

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

// D7: the same formats as near-me-client.ts.
function formatDistance(m, locale) {
  if (m < 1000) return new Intl.NumberFormat(locale, { style: "unit", unit: "meter", maximumFractionDigits: 0 }).format(m);
  return new Intl.NumberFormat(locale, { style: "unit", unit: "kilometer", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(m / 1000);
}

function nearestPins(data, position, categories = ["streetart", "fonts"]) {
  const here = [position.longitude, position.latitude];
  const all = categories.flatMap((category) => data[category].features.map((f) => [category, f]));
  return all
    .map(([category, feature]) => ({ category, pin: feature.geometry.coordinates, m: metres(here, feature.geometry.coordinates) }))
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
async function locateAndCheck(page, data, position, locale, label, categories) {
  const errors = [];
  await page.locator("#site-map .site-map-locate").click();
  await waitForDataset(page, "locate", "on");
  const state = await dataset(page);
  const bounds = state.bounds.split(",").map(Number);
  const nearest = nearestPins(data, position, categories);
  const expected = data.locate.nearest.replace("{distance}", formatDistance(nearest[0].m, locale));
  const text = await message(page);
  if (text !== expected) errors.push(`${label}: message "${text}", expected "${expected}"`);
  if (!inBounds(bounds, [position.longitude, position.latitude])) errors.push(`${label}: the position is outside the view (${state.bounds})`);
  nearest.forEach(({ pin }, i) => {
    if (!inBounds(bounds, pin)) errors.push(`${label}: nearest pin ${i + 1} (${pin.join(",")}) is outside the view (${state.bounds})`);
  });
  const dot = state.dot.split(",").map(Number);
  if (Math.abs(dot[0] - position.longitude) > 1e-5 || Math.abs(dot[1] - position.latitude) > 1e-5) errors.push(`${label}: dot at ${state.dot}`);
  errors.push(...(await checkDrawn(page, state, position, nearest, label)));
  return { errors, nearest, state };
}

// The halo's drawn radius: on a screenshot around the dot, how far the blue
// tint (blue well above red) reaches from the centre, median of 4 directions.
async function haloOnScreen(page, x, y, expected) {
  const box = await page.locator("#site-map .site-map-canvas").boundingBox();
  const reach = Math.ceil(expected * 1.5) + 20;
  const clip = { x: box.x + x - reach, y: box.y + y - reach, width: 2 * reach, height: 2 * reach };
  const png = (await page.screenshot({ clip })).toString("base64");
  return page.evaluate(async ({ png, reach }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const scale = image.width / (2 * reach);
    const pixels = context.getImageData(0, 0, image.width, image.height).data;
    const tinted = (px, py) => {
      const i = (Math.round(py * scale) * image.width + Math.round(px * scale)) * 4;
      return pixels[i + 2] - pixels[i] > 15;
    };
    const radii = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([ux, uy]) => {
      let r = 13; // past the dot and its white outline
      while (r < reach - 1 && tinted(reach + ux * (r + 1), reach + uy * (r + 1))) r++;
      return r;
    });
    radii.sort((a, b) => a - b);
    return (radii[1] + radii[2]) / 2;
  }, { png, reach });
}

// Web Mercator y of a latitude, for screen positions from the view's bounds.
const mercatorY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

// What is drawn: the dot where the position is, a halo of the accuracy's
// radius, and the 3 nearest pins clear of the message, the buttons and the
// attribution (D5, D6, D7).
async function checkDrawn(page, state, position, nearest, label) {
  const errors = [];
  const [w, s, e, n] = state.bounds.split(",").map(Number);
  const zoom = Number(state.zoom);
  const boxes = await page.evaluate(() => {
    const canvas = document.querySelector("#site-map .site-map-canvas").getBoundingClientRect();
    const rel = (el) => {
      const r = el?.getBoundingClientRect();
      return r && r.width > 0 ? { left: r.left - canvas.left, top: r.top - canvas.top, right: r.right - canvas.left, bottom: r.bottom - canvas.top } : null;
    };
    const message = document.querySelector("#site-map .site-map-message");
    return {
      width: canvas.width,
      height: canvas.height,
      covers: [
        ["the message", message.hidden ? null : rel(message)],
        ["the buttons", rel(document.querySelector("#site-map .maplibregl-ctrl-top-right"))],
        ["the attribution", rel(document.querySelector("#site-map .maplibregl-ctrl-bottom-right"))],
      ].filter(([, box]) => box),
    };
  });
  const screen = ([lng, lat]) => ({
    x: ((lng - w) / (e - w)) * boxes.width,
    y: ((mercatorY(n) - mercatorY(lat)) / (mercatorY(n) - mercatorY(s))) * boxes.height,
  });
  const expectedDot = screen([position.longitude, position.latitude]);
  if (state.dotDrawn !== "true") errors.push(`${label}: no dot drawn at the position (query found nothing)`);
  const [dx, dy] = (state.dotScreen || "NaN,NaN").split(",").map(Number);
  if (!(Math.abs(dx - expectedDot.x) <= 2 && Math.abs(dy - expectedDot.y) <= 2)) errors.push(`${label}: dot drawn at ${state.dotScreen}, expected ${Math.round(expectedDot.x)},${Math.round(expectedDot.y)}`);
  // Accuracy in metres over metres per pixel at this zoom (512 px world).
  const halo = position.accuracy / ((2 * Math.PI * 6378137 * Math.cos((position.latitude * Math.PI) / 180)) / 512 / 2 ** zoom);
  const drawn = await haloOnScreen(page, dx, dy, halo);
  // Below the dot's own size the halo is hidden under it: nothing to measure.
  if (halo > 16 && !(Math.abs(drawn - halo) <= Math.max(3, halo * 0.08))) errors.push(`${label}: halo radius ${drawn} px, expected ${halo.toFixed(1)} px for ${position.accuracy} m at zoom ${zoom}`);
  nearest.forEach(({ pin, category }, i) => {
    const p = screen(pin);
    // Aside below zoom 16 only while both categories are shown (phase 2 D23).
    if (zoom < 16 && state.show === "both") p.x += category === "streetart" ? -BUBBLE_SHIFT : BUBBLE_SHIFT;
    if (p.x < PIN_RADIUS || p.y < PIN_RADIUS || p.x > boxes.width - PIN_RADIUS || p.y > boxes.height - PIN_RADIUS) errors.push(`${label}: nearest pin ${i + 1} is drawn at ${Math.round(p.x)},${Math.round(p.y)}, at the map's edge`);
    for (const [name, box] of boxes.covers) {
      if (p.x > box.left - PIN_RADIUS && p.x < box.right + PIN_RADIUS && p.y > box.top - PIN_RADIUS && p.y < box.bottom + PIN_RADIUS) errors.push(`${label}: nearest pin ${i + 1} at ${Math.round(p.x)},${Math.round(p.y)} is under ${name}`);
    }
  });
  return errors;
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
    page.on("request", (request) => requests.push(`${request.url()} ${request.postData() ?? ""}`));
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

      // 100 m away: the dot moves, the map does not, no error message (D5,
      // D6); the message is measured again from the dot (nearby plan D10).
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
      if (moved.dotDrawn !== "true") errors.push(`${label}: after the move, no dot drawn`);
      const movedText = await message(page);
      const movedNearest = nearestPins(data, NANTES_MOVED)[0].m;
      if (movedText !== data.locate.nearest.replace("{distance}", formatDistance(movedNearest, locale))) errors.push(`${label}: after the move, message "${movedText}", expected the distance from the dot (${Math.round(movedNearest)} m)`);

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

      // D4: no request URL or body holds the coordinates, written in full or
      // cut to 2 decimals.
      const cut = (value) => (Math.trunc(value * 100) / 100).toFixed(2);
      for (const position of [NANTES, NANTES_MOVED, BERLIN]) {
        const needles = [position.latitude, position.longitude].flatMap((value) => [String(value), cut(value)]);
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
        if (name === "no position") {
          // A press while waiting stops: no message, not pressed.
          await button.click();
          await waitForDataset(page, "locate", "waiting", 5000).catch(() => errors.push(`${label}: no "waiting" state after a press`));
          await button.click();
          await waitForDataset(page, "locate", "off", 5000).catch(() => errors.push(`${label}: a press while waiting did not stop`));
          if ((await message(page)) !== null) errors.push(`${label}: a message shows after a press while waiting`);
          if ((await button.getAttribute("aria-pressed")) !== "false") errors.push(`${label}: aria-pressed is not false after a press while waiting`);
        }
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
        if (name === "refused") {
          // The button stays usable: a new press asks again, and fails again.
          const attempt = Number(after.locateAttempt);
          await button.click();
          await waitForDataset(page, "locateAttempt", String(attempt + 1), 5000).catch(() => errors.push(`${label}: a second press after the refusal did not ask again`));
          await waitForDataset(page, "locate", "unavailable", 5000).catch(() => errors.push(`${label}: a second press after the refusal did not end "unavailable"`));
          if ((await message(page)) !== data.locate.unavailable) errors.push(`${label}: no message after the second press`);
        }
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

// Phase 2 PR 2: the category check boxes (D8–D10, D15) and a revoked
// location (D6).
async function checkToggle(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const url = new URL(`${prefix}map/`, baseUrl).href;
  const box = (page, category) => page.locator(`.map-legend input[data-category="${category}"]`);
  const boxState = (page, category) => box(page, category).evaluate((el) => ({ visible: !el.hidden, checked: el.checked, disabled: el.disabled, hidden: el.closest("li").classList.contains("category-hidden") }));
  const rendered = async (page, streetart, fonts, label) => {
    await page
      .waitForFunction(([sa, fo]) => {
        const d = document.getElementById("site-map").dataset;
        return d.renderedStreetart === String(sa) && d.renderedFonts === String(fo);
      }, [streetart, fonts], { timeout: 15000 })
      .catch(async () => {
        const d = await dataset(page);
        errors.push(`${label}: ${d.renderedStreetart} street-art and ${d.renderedFonts} font pins on screen, expected ${streetart} and ${fonts}`);
      });
  };
  for (const [width, height] of [
    [390, 800],
    [1440, 900],
  ]) {
    const label = `${locale} ${width}x${height} toggle`;
    const context = await browser.newContext({ viewport: { width, height }, permissions: ["geolocation"], geolocation: NANTES, locale });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    try {
      await page.goto(url, { waitUntil: "load" });
      if ((await waitForMap(page)).state !== "ready") {
        errors.push(`${label}: map not ready`);
        continue;
      }
      const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));
      const total = { streetart: data.streetart.features.length, fonts: data.fonts.features.length };
      for (const category of ["streetart", "fonts"]) {
        const st = await boxState(page, category);
        if (!st.visible || !st.checked || st.disabled) errors.push(`${label}: ${category} box at load ${JSON.stringify(st)}, expected visible, checked, enabled`);
      }

      // Uncheck fonts: hidden, ?show=streetart, the street-art box disabled (D9).
      await box(page, "fonts").click();
      await rendered(page, total.streetart, 0, `${label}, fonts unchecked`);
      const fonts = await boxState(page, "fonts");
      const streetart = await boxState(page, "streetart");
      if (fonts.checked || !fonts.hidden) errors.push(`${label}: fonts box after the click ${JSON.stringify(fonts)}`);
      if (!streetart.checked || !streetart.disabled) errors.push(`${label}: street-art box not checked and disabled while fonts are hidden ${JSON.stringify(streetart)}`);
      if (new URL(page.url()).search !== "?show=streetart") errors.push(`${label}: URL ${page.url()}, expected ?show=streetart`);
      await box(page, "streetart").click({ force: true });
      if (!(await boxState(page, "streetart")).checked) errors.push(`${label}: the last shown category could be unchecked`);

      // Keyboard: Space on each box.
      await box(page, "fonts").focus();
      await page.keyboard.press("Space");
      await rendered(page, total.streetart, total.fonts, `${label}, fonts checked again with Space`);
      if (new URL(page.url()).search !== "") errors.push(`${label}: URL ${page.url()} with both shown, expected no query`);
      await box(page, "streetart").focus();
      await page.keyboard.press("Space");
      await rendered(page, 0, total.fonts, `${label}, street art unchecked with Space`);
      if (new URL(page.url()).search !== "?show=fonts") errors.push(`${label}: URL ${page.url()}, expected ?show=fonts`);
      await page.keyboard.press("Space");
      await rendered(page, total.streetart, total.fonts, `${label}, street art checked again with Space`);

      // Other parameters and the hash survive a toggle; an unknown value is
      // dropped (D10).
      await page.goto(`${url}?show=xyz&foo=1#top`, { waitUntil: "load" });
      await waitForMap(page);
      if (new URL(page.url()).search !== "?foo=1") errors.push(`${label}: ?show=xyz&foo=1 became ${new URL(page.url()).search}, expected ?foo=1`);
      await box(page, "fonts").click();
      await rendered(page, total.streetart, 0, `${label}, fonts unchecked with other parameters`);
      const kept = new URL(page.url());
      if (kept.search !== "?foo=1&show=streetart" || kept.hash !== "#top") errors.push(`${label}: URL ${kept.search}${kept.hash} after the toggle, expected ?foo=1&show=streetart#top`);

      // ?show=fonts at load; the language switcher keeps it (D10).
      await page.goto(`${url}?show=fonts`, { waitUntil: "load" });
      await waitForMap(page);
      await rendered(page, 0, total.fonts, `${label}, ?show=fonts`);
      // D23: with one category shown, a pin is drawn at its exact position,
      // and a click there opens its popup; with both, 18 px aside.
      if (width === 1440) {
        for (const [query, category, shift] of [["", "fonts", BUBBLE_SHIFT], ["?show=fonts", "fonts", 0], ["?show=streetart", "streetart", 0]]) {
          await page.goto(`${url}${query}`, { waitUntil: "load" });
          await waitForMap(page);
          const st = await dataset(page);
          const sample = st[category === "streetart" ? "pinStreetart" : "pinFonts"];
          if (!sample) {
            errors.push(`${label} ${query || "both"}: no ${category} pin reachable by a click`);
            continue;
          }
          const [index, x, y] = sample.split(",").map(Number);
          const [w, s2, e, n] = st.bounds.split(",").map(Number);
          const box = await page.locator("#site-map .site-map-canvas").boundingBox();
          const [lng, lat] = data[category].features[index].geometry.coordinates;
          const exact = { x: ((lng - w) / (e - w)) * box.width, y: ((mercatorY(n) - mercatorY(lat)) / (mercatorY(n) - mercatorY(s2))) * box.height };
          const expectedShift = Number(st.zoom) < 16 ? shift : 0;
          if (Math.abs(x - exact.x - expectedShift) > 2 || Math.abs(y - exact.y) > 2) errors.push(`${label} ${query || "both"}: ${category} pin drawn at ${x},${y}, expected ${Math.round(exact.x + expectedShift)},${Math.round(exact.y)}`);
          await page.mouse.click(box.x + x, box.y + y);
          await page.locator("#site-map .site-map-popup").waitFor({ timeout: 5000 }).catch(() => errors.push(`${label} ${query || "both"}: a click on the ${category} pin at ${x},${y} opened no popup`));
          await page.keyboard.press("Escape");
        }
        await page.goto(`${url}?show=fonts`, { waitUntil: "load" });
        await waitForMap(page);
      }
      const sa = await boxState(page, "streetart");
      const fo = await boxState(page, "fonts");
      if (sa.checked || !fo.disabled) errors.push(`${label}: ?show=fonts boxes ${JSON.stringify({ streetart: sa, fonts: fo })}`);
      const switcher = await page.locator(".language-switcher a").getAttribute("href");
      if (!switcher?.endsWith("?show=fonts")) errors.push(`${label}: language switcher href "${switcher}" does not keep ?show=fonts`);

      // Near me among the street art only (D15), then fonts shown again while
      // located: the distance is measured again, the map does not move.
      await page.goto(`${url}?show=streetart`, { waitUntil: "load" });
      await waitForMap(page);
      const located = await locateAndCheck(page, data, NANTES, locale, `${label}, near me with fonts hidden`, ["streetart"]);
      errors.push(...located.errors);
      await box(page, "fonts").click();
      // Zoomed in on the position: some font pins come back on screen.
      await page
        .waitForFunction(() => Number(document.getElementById("site-map").dataset.renderedFonts) > 0, null, { timeout: 15000 })
        .catch(() => errors.push(`${label}: no font pin on screen after showing fonts while located`));
      const both = nearestPins(data, NANTES);
      // The case only tells the two states apart while a font pin is the
      // nearest overall and street art the nearest without fonts.
      if (both[0].category !== "fonts" || located.nearest[0].category !== "streetart") errors.push(`${label}: from Nantes the nearest pin is ${both[0].category} and the nearest street art ${located.nearest[0].category}: pick another position for this case`);
      const expected = data.locate.nearest.replace("{distance}", formatDistance(both[0].m, locale));
      const text = await message(page);
      if (text !== expected) errors.push(`${label}: after showing fonts while located, message "${text}", expected "${expected}"`);
      const after = await dataset(page);
      if (after.zoom !== located.state.zoom || after.center !== located.state.center) errors.push(`${label}: the map moved when fonts were shown while located`);

      // D6: location revoked after the first position.
      await context.clearPermissions();
      await context.setGeolocation(NANTES_MOVED);
      await waitForDataset(page, "locate", "unavailable", 10000).catch(async () => errors.push(`${label}: a revoked location did not stop near me (state "${(await dataset(page)).locate}")`));
      const revoked = await dataset(page);
      if (revoked.dot) errors.push(`${label}: the dot stays after the location was revoked`);
      if ((await message(page)) !== data.locate.unavailable) errors.push(`${label}: no "${data.locate.unavailable}" after the location was revoked`);

      for (const text of pageErrors) errors.push(`${label}: page error: ${text}`);
      console.log(`${label}: fonts and street art hidden in turn, ?show= written and read, switcher keeps it, near me on street art ${Math.round(located.nearest[0].m)} m then ${Math.round(both[0].m)} m with fonts, revoke handled`);
    } catch (error) {
      errors.push(`${label}: ${error.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }
  return errors;
}

// The gallery's strings (D20), as in src/i18n/ui.ts.
const NO_MATCH = { en: "No photos match. Clear filters", fr: "Aucune photo ne correspond. Effacer les filtres" };

// Phase 2 PR 3: the filters. Expected pins and photos come from the page
// data with the gallery's matching functions (D11).
const tagsOf = (tag) => tag.split("+").map((value) => value.trim());
function expectedMatches(data, { tags = null, q = "" }) {
  const tokens = tokenize(q);
  const ok = (photo) => (!tags || tagsOf(photo.tag).some((tag) => tags.includes(tag))) && matches(photo.search, tokens);
  const pins = [];
  data.popups.streetart.forEach((pin, index) => {
    const photos = pin.photos.filter(ok);
    if (photos.length > 0) pins.push({ index, photos });
  });
  return { pins, photos: pins.reduce((sum, pin) => sum + pin.photos.length, 0) };
}

async function checkFilters(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const url = new URL(`${prefix}map/`, baseUrl).href;
  const box = (page, category) => page.locator(`.map-legend input[data-category="${category}"]`);
  const boxState = (page, category) => box(page, category).evaluate((el) => ({ checked: el.checked, disabled: el.disabled }));
  const chips = (page) =>
    page.evaluate(() => ({
      row: !document.querySelector(".legend-filters").hidden,
      artist: document.querySelector('.filter-chip[data-filter="artist"]').hidden ? null : document.querySelector('.filter-chip[data-filter="artist"] .filter-chip-label').textContent,
      q: document.querySelector('.filter-chip[data-filter="q"]').hidden ? null : document.querySelector('.filter-chip[data-filter="q"] .filter-chip-label').textContent,
    }));
  const search = (page) => decodeURIComponent(new URL(page.url()).search.replace(/\+/g, " "));
  // The page's plural rules: "0 lieu" in French, "0 places" in English.
  const plural = new Intl.PluralRules(locale);
  const places = (data, n) => (plural.select(n) === "one" ? data.filter.placesOne : data.filter.placesOther).replace("{count}", String(n));
  // D24: what a filter change announces: each category drawn, with its places.
  const result = (data, show, streetartPins) =>
    [
      ...(show !== "fonts" ? [streetartPins === 0 ? data.filter.empty : `${data.filter.streetart} · ${places(data, streetartPins)}`] : []),
      ...(show !== "streetart" ? [`${data.filter.fonts} · ${places(data, data.fonts.features.length)}`] : []),
    ].join(", ");
  // The legend's street-art count, consistent with the filters.
  const legendCount = (page) => page.locator('.legend-count[data-category="streetart"]').textContent();
  // What the status region says after a filter change.
  const announced = async (page, expected, label) => {
    await page
      .waitForFunction((text) => document.querySelector("#site-map .site-map-announce")?.textContent === text, expected, { timeout: 5000 })
      .catch(async () => errors.push(`${label}: announced "${await page.locator("#site-map .site-map-announce").textContent()}", expected "${expected}"`));
  };
  const open = async (page, query) => {
    await page.goto(`${url}${query}`, { waitUntil: "load" });
    const state = await waitForMap(page);
    if (state.state !== "ready") throw new Error(`map state "${state.state}" for ${query}`);
    await page.waitForFunction(() => document.getElementById("site-map").dataset.renderedStreetart !== undefined, null, { timeout: 15000 });
    return dataset(page);
  };
  // A filtered map: the source holds the matches, all on screen (framed,
  // D19), no font, both boxes disabled (D12), the chips as expected (D14).
  const filtered = async (page, label, expected, chip, data) => {
    const st = await dataset(page);
    // D19: framed on the matches: below zoom 15, they span most of the
    // view's width or height (padding 48 px), not a corner of the site frame.
    if (Number(st.zoom) < 14.99 && expected.pins.length > 1) {
      const points = expected.pins.map((pin) => data.streetart.features[pin.index].geometry.coordinates);
      const [w, s2, e, n] = st.bounds.split(",").map(Number);
      const spanX = (Math.max(...points.map((p) => p[0])) - Math.min(...points.map((p) => p[0]))) / (e - w);
      const spanY = (mercatorY(Math.max(...points.map((p) => p[1]))) - mercatorY(Math.min(...points.map((p) => p[1])))) / (mercatorY(n) - mercatorY(s2));
      if (Math.max(spanX, spanY) < 0.6) errors.push(`${label}: the matches span ${Math.round(spanX * 100)} % x ${Math.round(spanY * 100)} % of the view at zoom ${st.zoom}: not framed on them (D19)`);
    }
    if (st.filter !== "on") errors.push(`${label}: data-filter "${st.filter}", expected on`);
    if (Number(st.streetartPins) !== expected.pins.length || Number(st.streetartPhotos) !== expected.photos) errors.push(`${label}: the source holds ${st.streetartPins} pins / ${st.streetartPhotos} photos, expected ${expected.pins.length} / ${expected.photos}`);
    if (Number(st.renderedStreetart) !== expected.pins.length) errors.push(`${label}: ${st.renderedStreetart} street-art pins on screen, expected all ${expected.pins.length} matches (D19)`);
    if (st.renderedFonts !== "0" || st.show !== "streetart") errors.push(`${label}: fonts shown while filtered (${st.renderedFonts} on screen, data-show ${st.show})`);
    if (Number(st.zoom) > 15.001) errors.push(`${label}: zoom ${st.zoom}, over 15 (D19)`);
    const sa = await boxState(page, "streetart");
    const fo = await boxState(page, "fonts");
    if (!sa.checked || !sa.disabled || fo.checked || !fo.disabled) errors.push(`${label}: boxes ${JSON.stringify({ streetart: sa, fonts: fo })}, expected street art checked, fonts unchecked, both disabled`);
    const shown = await chips(page);
    if (!shown.row || shown.artist !== chip.artist || shown.q !== chip.q) errors.push(`${label}: chips ${JSON.stringify(shown)}, expected ${JSON.stringify(chip)}`);
    const count = await legendCount(page);
    if (count !== `· ${places(data, expected.pins.length)}`) errors.push(`${label}: legend count "${count}", expected the ${expected.pins.length} places shown`);
    return st;
  };
  // After a clear: every pin, the site total in the legend, and the live
  // region says what is drawn (`show`: the categories the toggle shows).
  const unfiltered = async (page, label, data, show = "both") => {
    const total = data.streetart.features.length;
    await waitForDataset(page, "filter", "off", 10000).catch(() => {});
    const st = await dataset(page);
    if (st.filter !== "off" || Number(st.streetartPins) !== total) errors.push(`${label}: data-filter ${st.filter}, the source holds ${st.streetartPins} pins, expected off and ${total}`);
    if ((await chips(page)).row) errors.push(`${label}: the chips row is still shown`);
    const count = await legendCount(page);
    if (count !== `· ${places(data, total)}`) errors.push(`${label}: legend count "${count}", expected the site total ${total}`);
    await announced(page, result(data, show, total), label);
    return st;
  };

  for (const [width, height] of [
    [1440, 900],
    [390, 800],
  ]) {
    const label = `${locale} ${width}x${height} filters`;
    const context = await browser.newContext({ viewport: { width, height }, permissions: ["geolocation"], geolocation: NANTES, locale });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    try {
      await page.goto(url, { waitUntil: "load" });
      await waitForMap(page);
      const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));
      const total = data.streetart.features.length;

      // The artist with a page whose photos are on the most pins.
      const slugs = [...new Set(Object.values(data.artistLinks).map((a) => a.slug))];
      const tagsOfSlug = (slug) => Object.entries(data.artistLinks).filter(([, a]) => a.slug === slug).map(([tag]) => tag);
      const [slug, ador] = slugs.map((s) => [s, expectedMatches(data, { tags: tagsOfSlug(s) })]).sort((a, b) => b[1].pins.length - a[1].pins.length)[0];
      const name = Object.values(data.artistLinks).find((a) => a.slug === slug).name;
      const artistChip = data.filter.artist.replace("{name}", name);
      if (ador.pins.length < 2) errors.push(`${label}: the artist with the most pins (${slug}) has ${ador.pins.length}`);

      await open(page, `?artist=${slug}`);
      await filtered(page, `${label} ?artist=${slug}`, ador, { artist: artistChip, q: null }, data);
      if (search(page) !== `?artist=${slug}`) errors.push(`${label}: URL ${search(page)}, expected ?artist=${slug}`);
      const switcher = await page.locator(".language-switcher a").getAttribute("href");
      if (!switcher?.endsWith(`?artist=${slug}`)) errors.push(`${label}: language switcher href "${switcher}" does not keep ?artist=${slug}`);

      // The chip's ✕ (keyboard): the parameter goes, every pin and the fonts
      // come back, the focus goes to the street-art box.
      await page.locator('.filter-chip[data-filter="artist"]').focus();
      await page.keyboard.press("Enter");
      await unfiltered(page, `${label} artist chip cleared`, data);
      if (search(page) !== "") errors.push(`${label}: URL ${search(page)} after clearing the artist, expected none`);
      const afterClear = await dataset(page);
      if (afterClear.show !== "both") errors.push(`${label}: data-show ${afterClear.show} after clearing, expected both`);
      if ((await page.evaluate(() => document.activeElement?.dataset?.category)) !== "streetart") errors.push(`${label}: focus not on the street-art box after clearing the only chip`);

      if (width === 1440) {
        // ?q=<the city with the most pins, not all of them>.
        const cities = {};
        for (const pin of data.popups.streetart) cities[pin.place.split(",")[0]] = (cities[pin.place.split(",")[0]] ?? 0) + 1;
        const city = Object.entries(cities).sort((a, b) => b[1] - a[1])[0][0];
        const byCity = expectedMatches(data, { q: city });
        await open(page, `?q=${encodeURIComponent(city)}`);
        await filtered(page, `${label} ?q=${city}`, byCity, { artist: null, q: data.filter.search.replace("{text}", city) }, data);
        await page.locator('.filter-chip[data-filter="q"]').click();
        await unfiltered(page, `${label} search chip cleared`, data);
        if (search(page) !== "") errors.push(`${label}: URL ${search(page)} after clearing the search, expected none`);

        // ?artist=<tag of an artist without a page>, normalised (D11).
        const tag = data.popups.streetart
          .flatMap((pin) => pin.photos.flatMap((photo) => tagsOf(photo.tag)))
          .find((t) => !data.artistLinks[t] && normalizeName(t) !== "unknown" && /^[a-z0-9 ]+$/i.test(normalizeName(t)) && !slugs.includes(normalizeName(t)));
        if (!tag) errors.push(`${label}: no tag without an artist page`);
        else {
          const key = normalizeName(tag);
          const tags = [...new Set(data.popups.streetart.flatMap((pin) => pin.photos.flatMap((photo) => tagsOf(photo.tag))).filter((t) => normalizeName(t) === key))];
          await open(page, `?artist=${encodeURIComponent(key)}`);
          const shownTag = (await chips(page)).artist;
          if (!tags.some((t) => data.filter.artist.replace("{name}", t) === shownTag)) errors.push(`${label}: ?artist=${key} chip "${shownTag}", expected one of ${tags.join(", ")}`);
          await filtered(page, `${label} ?artist=${key}`, expectedMatches(data, { tags }), { artist: shownTag, q: null }, data);
        }

        // D13: a pin with some matching photos lists only those, recounted.
        const partial = data.popups.streetart
          .flatMap((pin, index) => (pin.photos.length < 2 ? [] : pin.photos.map((photo) => ({ index, q: photo.search }))))
          .find(({ index, q }) => {
            const found = expectedMatches(data, { q });
            return found.pins.length === 1 && found.pins[0].index === index && found.photos < data.popups.streetart[index].photos.length;
          });
        if (!partial) errors.push(`${label}: no query matching part of one pin only: pick another case`);
        else {
          const expected = expectedMatches(data, { q: partial.q }).pins[0];
          const st = await open(page, `?q=${encodeURIComponent(partial.q)}`);
          await filtered(page, `${label} partial pin`, { pins: [expected], photos: expected.photos.length }, { artist: null, q: data.filter.search.replace("{text}", partial.q) }, data);
          const [index, x, y] = (st.pinStreetart || ",,").split(",").map(Number);
          if (index !== partial.index) errors.push(`${label}: partial pin ${partial.index} not reachable by a click (${st.pinStreetart})`);
          else {
            const canvas = await page.locator("#site-map .site-map-canvas").boundingBox();
            await page.mouse.click(canvas.x + x, canvas.y + y);
            const popup = page.locator("#site-map .site-map-popup");
            await popup.waitFor({ timeout: 5000 });
            const title = (await popup.locator(".popup-title").textContent()).trim();
            const n = expected.photos.length;
            const want = (n === 1 ? data.filter.pinOne : data.filter.pinOther).replace("{count}", String(n));
            if (title !== want) errors.push(`${label}: partial popup title "${title}", expected "${want}"`);
            const hrefs = await popup.locator(".popup-photos a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
            if (hrefs.join() !== expected.photos.map((p) => p.url).join()) errors.push(`${label}: partial popup links ${hrefs.join(", ")}, expected ${expected.photos.map((p) => p.url).join(", ")}`);
            await page.keyboard.press("Escape");
          }
        }

        // D20: no match, then "Clear filters".
        if (data.popups.streetart.some((pin) => pin.photos.some((photo) => photo.search.includes("zzz")))) errors.push(`${label}: "zzz" matches a photo: pick another no-match query`);
        await open(page, "?q=zzz&artist=" + slug);
        const empty = page.locator("#site-map .site-map-empty");
        const st = await dataset(page);
        if (!(await empty.isVisible()) || st.streetartPins !== "0" || st.renderedStreetart !== "0" || st.renderedFonts !== "0") errors.push(`${label}: ?q=zzz: panel ${await empty.isVisible()}, ${st.streetartPins} pins in the source, ${st.renderedStreetart}/${st.renderedFonts} on screen`);
        const panel = (await empty.innerText()).replace(/\s+/g, " ").trim();
        if (panel !== NO_MATCH[locale]) errors.push(`${label}: no-match panel "${panel}", expected "${NO_MATCH[locale]}"`);
        await empty.locator("button").click();
        await unfiltered(page, `${label} Clear filters`, data);
        if (await empty.isVisible()) errors.push(`${label}: the no-match panel stays after "Clear filters"`);
        if (search(page) !== "") errors.push(`${label}: URL ${search(page)} after "Clear filters", expected none`);

        // D20: an unknown artist is ignored and dropped.
        const nobody = await open(page, "?artist=nobody");
        if (nobody.filter !== "off" || Number(nobody.renderedStreetart) !== total || Number(nobody.renderedFonts) !== data.fonts.features.length) errors.push(`${label}: ?artist=nobody: filter ${nobody.filter}, ${nobody.renderedStreetart}/${nobody.renderedFonts} on screen, expected the whole map`);
        if (search(page) !== "") errors.push(`${label}: ?artist=nobody left ${search(page)} in the URL`);

        // D20: ?show= ignored while filtered, kept, and back once cleared.
        await open(page, `?artist=${slug}&show=fonts`);
        await filtered(page, `${label} ?artist=${slug}&show=fonts`, ador, { artist: artistChip, q: null }, data);
        if (!new URL(page.url()).searchParams.has("show")) errors.push(`${label}: ?show=fonts dropped while filtered`);
        await page.locator('.filter-chip[data-filter="artist"]').click();
        await waitForDataset(page, "show", "fonts", 10000).catch(async () => errors.push(`${label}: data-show ${(await dataset(page)).show} after clearing, expected fonts (?show=fonts)`));
        // Street art is not drawn: the announcement names the fonts only.
        await unfiltered(page, `${label} cleared with ?show=fonts`, data, "fonts");
        if (search(page) !== "?show=fonts") errors.push(`${label}: URL ${search(page)} after clearing, expected ?show=fonts`);

        // With ?show=streetart the street-art box stays disabled after the
        // clear (D9): the focus goes to the fonts box, not to the page.
        await open(page, `?artist=${slug}&show=streetart`);
        await page.locator('.filter-chip[data-filter="artist"]').focus();
        await page.keyboard.press("Enter");
        await waitForDataset(page, "filter", "off", 10000).catch(() => {});
        const focused = await page.evaluate(() => {
          const el = document.activeElement;
          return { category: el?.dataset?.category ?? null, disabled: el?.disabled ?? null, tag: el?.tagName };
        });
        if (focused.category !== "fonts" || focused.disabled) errors.push(`${label}: with ?show=streetart, focus after the clear on ${JSON.stringify(focused)}, expected the fonts box`);
        await unfiltered(page, `${label} cleared with ?show=streetart`, data, "streetart");

        // Clearing one filter can leave no match: panel, "0 places", and the
        // status region says "No photos match.".
        await open(page, `?artist=${slug}&q=zzz`);
        await page.locator('.filter-chip[data-filter="artist"]').click();
        await waitForDataset(page, "streetartPins", "0", 10000).catch(() => {});
        if (!(await page.locator("#site-map .site-map-empty").isVisible())) errors.push(`${label}: no-match panel not shown after clearing the artist of ?artist=${slug}&q=zzz`);
        if ((await legendCount(page)) !== `· ${places(data, 0)}`) errors.push(`${label}: legend count "${await legendCount(page)}" with no match, expected 0`);
        await announced(page, data.filter.empty, `${label} artist cleared to no match`);
      }

      // D15: near me among the matches, then among every pin once cleared;
      // the map does not move.
      await open(page, `?artist=${slug}`);
      const matched = new Set(ador.pins.map((pin) => pin.index));
      const onlyMatches = { ...data, streetart: { ...data.streetart, features: data.streetart.features.filter((f) => matched.has(f.properties.pin)) } };
      const located = await locateAndCheck(page, onlyMatches, NANTES, locale, `${label}, near me filtered`, ["streetart"]);
      errors.push(...located.errors);
      await page.locator('.filter-chip[data-filter="artist"]').click();
      await unfiltered(page, `${label} cleared while located`, data);
      // The announcement has its own live region: the near-me message's
      // region is not read again with it, nor does it keep the count.
      const regions = await page.evaluate(() => ({
        status: document.querySelector("#site-map .site-map-status").textContent,
        inside: !!document.querySelector("#site-map .site-map-status .site-map-announce"),
        live: document.querySelector("#site-map .site-map-announce").getAttribute("aria-live"),
      }));
      if (regions.inside || regions.live !== "polite" || regions.status.includes(data.filter.streetart)) errors.push(`${label}: the announcement shares the near-me region ${JSON.stringify(regions)}`);
      const all = nearestPins(data, NANTES);
      if (all[0].m === located.nearest[0].m) errors.push(`${label}: from Nantes the nearest pin is a match of ${slug}: pick another position for this case`);
      const text = await message(page);
      const want = data.locate.nearest.replace("{distance}", formatDistance(all[0].m, locale));
      if (text !== want) errors.push(`${label}: after clearing while located, message "${text}", expected "${want}"`);
      const after = await dataset(page);
      if (after.zoom !== located.state.zoom || after.center !== located.state.center) errors.push(`${label}: the map moved when the filter was cleared`);

      // Two chips: the legend row grows, the map still fills the first screen.
      // A long search wraps them onto two lines at 390 px: each chip's tap
      // area must stay its own (the areas reach 8 px out).
      await open(page, `?artist=${slug}&q=${encodeURIComponent("nantes france 2024 rue de la")}`);
      const two = await chips(page);
      if (!two.artist || !two.q) errors.push(`${label}: two chips expected, got ${JSON.stringify(two)}`);
      const tops = await page.locator(".legend-filters .filter-chip").evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
      if (width === 390 && tops[0] === tops[1]) errors.push(`${label}: the two chips did not wrap at 390 px: the tap-area case does not test wrapped rows`);
      errors.push(...(await checkLayout(page, `${label} two chips`)));
      const targets = await page.locator(".legend-filters .filter-chip").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          const x = r.left + r.width / 2;
          const hit = (y) => document.elementFromPoint(x, y)?.closest(".filter-chip") === el;
          return hit(r.top + r.height / 2 - 21) && hit(r.top + r.height / 2 + 21);
        }),
      );
      if (targets.some((ok) => !ok)) errors.push(`${label}: a chip's tap area is under 44 px high`);
      // From two filters to one: the count and the announcement follow.
      await page.locator('.filter-chip[data-filter="q"]').click();
      await waitForDataset(page, "streetartPins", String(ador.pins.length), 10000).catch(async () => errors.push(`${label}: ${(await dataset(page)).streetartPins} pins after clearing the search of two chips, expected ${ador.pins.length}`));
      if ((await legendCount(page)) !== `· ${places(data, ador.pins.length)}`) errors.push(`${label}: legend count "${await legendCount(page)}" after clearing one of two chips`);
      await announced(page, result(data, "streetart", ador.pins.length), `${label} one of two chips cleared`);

      for (const text of pageErrors) errors.push(`${label}: page error: ${text}`);
      console.log(`${label}: ?artist=${slug} ${ador.pins.length} pins / ${ador.photos} photos, chips cleared, near me ${Math.round(located.nearest[0].m)} m filtered then ${Math.round(all[0].m)} m`);
    } catch (error) {
      errors.push(`${label}: ${error.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }
  return errors;
}

// Phase 2 D11: the map's filter data is the gallery's. For every street-art
// photo on the map, its search text equals the gallery item's data-search,
// and its tag values equal the item's chips, in both locales. A photo with
// no position is in the gallery only.
const unescapeHtml = (text) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function checkSearchData() {
  const errors = [];
  for (const { locale, prefix } of LOCALES) {
    const map = fs.readFileSync(path.join(DIST, prefix, "map", "index.html"), "utf8");
    const data = JSON.parse(map.match(/<script type="application\/json" id="site-map-data">(.*?)<\/script>/s)[1]);
    const gallery = new Map();
    const html = fs.readFileSync(path.join(DIST, prefix, "streetart", "index.html"), "utf8");
    for (const item of html.split(/<div class="item"/).slice(1)) {
      const id = item.match(/data-share-url="[^"]*\/streetart\/([^/"]+)\/"/)?.[1];
      const searchText = item.match(/data-search="([^"]*)"/)?.[1];
      const tags = [...new Set([...item.matchAll(/class="tag[^"]*" data-tag="([^"]*)"/g)].map((m) => unescapeHtml(m[1])))];
      if (id && searchText !== undefined) gallery.set(id, { search: unescapeHtml(searchText), tags });
    }
    if (gallery.size === 0) errors.push(`${locale}: no item with an id and data-search in dist/${prefix}streetart/index.html`);
    let compared = 0;
    for (const photo of data.popups.streetart.flatMap((pin) => pin.photos)) {
      const id = photo.url.split("/").filter(Boolean).at(-1);
      const item = gallery.get(id);
      if (!item) {
        errors.push(`${locale}: map photo ${id} is not in the gallery`);
        continue;
      }
      compared++;
      if (item.search !== photo.search) errors.push(`${locale}: ${id} search text "${photo.search}" on the map, "${item.search}" in the gallery`);
      const mapTags = [...new Set(tagsOf(photo.tag))];
      if (mapTags.sort().join("|") !== [...item.tags].sort().join("|")) errors.push(`${locale}: ${id} tags ${mapTags.join(", ")} on the map, ${item.tags.join(", ")} in the gallery`);
    }
    console.log(`${locale}: search text and tags of ${compared} map photos equal the gallery's (${gallery.size} gallery items)`);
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

// Nearby list (docs/nearby-plan.md, PR 1). Expected items come from the page
// data: every shown pin sorted by distance from where the list was sorted.
function expectedNearby(data, position, { categories = ["streetart", "fonts"], keep = null } = {}) {
  const here = [position.longitude, position.latitude];
  return categories
    .flatMap((category) => data[category].features.map((f) => ({ id: `${category}:${f.properties.pin}`, category, index: f.properties.pin, m: metres(here, f.geometry.coordinates) })))
    .filter((place) => !keep || keep(place))
    .sort((a, b) => a.m - b.m);
}
const nearbyState = (page) =>
  page.evaluate(() => {
    const section = document.getElementById("nearby");
    const links = [...section.querySelectorAll(".nearby-list a")];
    const message = document.querySelector("#site-map .site-map-message");
    const link = document.querySelector("#site-map .site-map-nearby-link");
    const lineHeight = parseFloat(getComputedStyle(message).lineHeight) || parseFloat(getComputedStyle(message).fontSize) * 1.2;
    return {
      hidden: section.hidden,
      places: section.dataset.places ? section.dataset.places.split(",") : [],
      from: section.dataset.from,
      hrefs: links.map((a) => a.getAttribute("href")),
      distances: links.map((a) => a.querySelector(".nearby-distance")?.textContent),
      texts: links.map((a) => a.textContent),
      more: !section.querySelector(".nearby-more").hidden,
      link: link.hidden ? null : link.textContent,
      about: !document.querySelector('#site-map .site-map-message a[href="#about-position"]').hidden,
      // The text only, not the route's button under it (docs/route-plan.md, PR 3).
      lines: message.hidden ? 0 : Math.round(message.querySelector(".site-map-message-line").getBoundingClientRect().height / lineHeight),
      focused: document.activeElement?.dataset?.place ?? null,
    };
  });

async function checkNearby(browser, baseUrl, { locale, prefix }) {
  const errors = [];
  const fsPath = (href) => path.join(DIST, decodeURIComponent(href), "index.html");
  for (const [width, height] of [
    [390, 800],
    [1440, 900],
  ]) {
    const label = `${locale} ${width}x${height} nearby`;
    const context = await browser.newContext({ viewport: { width, height }, permissions: ["geolocation"], geolocation: NANTES, locale });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    try {
      await page.goto(new URL(`${prefix}map/`, baseUrl).href, { waitUntil: "load" });
      if ((await waitForMap(page)).state !== "ready") {
        errors.push(`${label}: map not ready`);
        continue;
      }
      const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));
      // D3: no list without a position.
      if (!(await nearbyState(page)).hidden) errors.push(`${label}: the list is shown before a position`);

      await page.locator("#site-map .site-map-locate").click();
      await waitForDataset(page, "locate", "on");
      let state = await nearbyState(page);
      const all = expectedNearby(data, NANTES);
      const first = all.slice(0, 10).map((p) => p.id);
      if (state.hidden) errors.push(`${label}: no list after a position`);
      if (state.places.join(",") !== first.join(",")) errors.push(`${label}: items ${state.places.join(",")}, expected ${first.join(",")}`);
      all.slice(0, 10).forEach((p, i) => {
        if (state.distances[i] !== formatDistance(p.m, locale)) errors.push(`${label}: item ${i + 1} distance "${state.distances[i]}", expected "${formatDistance(p.m, locale)}"`);
        const pin = data.popups[p.category][p.index];
        if (state.hrefs[i] !== pin.photos[0].url) errors.push(`${label}: item ${i + 1} links to ${state.hrefs[i]}, expected the newest photo ${pin.photos[0].url}`);
        const count = (pin.photos.length === 1 ? data.filter.pinOne : data.filter.pinOther).replace("{count}", String(pin.photos.length));
        if (!state.texts[i]?.includes(count)) errors.push(`${label}: item ${i + 1} does not say "${count}"`);
        if (p.category === "fonts" && !state.texts[i]?.startsWith(data.nearby.font)) errors.push(`${label}: font item ${i + 1} does not start with "${data.nearby.font}"`);
      });
      for (const href of state.hrefs) if (!fs.existsSync(fsPath(href))) errors.push(`${label}: ${href} is not in dist/`);
      // D2: the message links to the list (not to the section below it), in at most two lines (phase 2 D7).
      if (state.link !== data.nearby.link.replace("{count}", "10")) errors.push(`${label}: message link "${state.link}"`);
      if (state.about) errors.push(`${label}: "About your position" still in the message line with the list`);
      if (state.lines > 2) errors.push(`${label}: the message takes ${state.lines} lines`);
      if (!state.more) errors.push(`${label}: no "more" button with ${all.length} places shown`);
      const mapState = await dataset(page);

      // D10: a 10 m move changes nothing; a 100 m move sorts again from the
      // dot and measures the message again; the map does not move.
      const near = { ...NANTES, latitude: NANTES.latitude + 0.00009 };
      await context.setGeolocation(near);
      await waitForDataset(page, "dot", `${near.longitude.toFixed(6)},${near.latitude.toFixed(6)}`).catch(() => errors.push(`${label}: the dot did not take the 10 m move`));
      await page.waitForTimeout(500);
      state = await nearbyState(page);
      if (state.from !== `${NANTES.longitude.toFixed(6)},${NANTES.latitude.toFixed(6)}`) errors.push(`${label}: a 10 m move sorted the list again (from ${state.from})`);
      // Risks: while a pointer is down on the list, a 100 m move waits; the
      // list is sorted on release.
      const movedFrom = `${NANTES_MOVED.longitude.toFixed(6)},${NANTES_MOVED.latitude.toFixed(6)}`;
      await page.locator(".nearby-list a").nth(1).scrollIntoViewIfNeeded();
      const box = await page.locator(".nearby-list a").nth(1).boundingBox();
      await page.mouse.move(box.x + 5, box.y + box.height / 2);
      await page.mouse.down();
      await context.setGeolocation(NANTES_MOVED);
      await waitForDataset(page, "dot", movedFrom).catch(() => errors.push(`${label}: the dot did not take the 100 m move`));
      await page.waitForTimeout(500);
      if ((await nearbyState(page)).from === movedFrom) errors.push(`${label}: the list was sorted again while a pointer was down on it`);
      await page.mouse.move(box.x + 5, box.y - 40); // off the link, so the release opens nothing
      await page.mouse.up();
      await page.waitForFunction((v) => document.getElementById("nearby").dataset.from === v, movedFrom, { timeout: 5000 }).catch(() => errors.push(`${label}: the list was not sorted on release`));
      // Back, then focus the 3rd item: a re-sort keeps it focused (D8).
      await context.setGeolocation(NANTES);
      await page.waitForFunction((v) => document.getElementById("nearby").dataset.from === v, `${NANTES.longitude.toFixed(6)},${NANTES.latitude.toFixed(6)}`, { timeout: 10000 }).catch(() => errors.push(`${label}: moving back did not sort the list again`));
      state = await nearbyState(page);
      const focusedId = state.places[2];
      await page.locator(".nearby-list a").nth(2).focus();
      await context.setGeolocation(NANTES_MOVED);
      await page.waitForFunction((v) => document.getElementById("nearby").dataset.from === v, `${NANTES_MOVED.longitude.toFixed(6)},${NANTES_MOVED.latitude.toFixed(6)}`, { timeout: 10000 }).catch(() => errors.push(`${label}: a 100 m move did not sort the list again`));
      state = await nearbyState(page);
      const moved = expectedNearby(data, NANTES_MOVED);
      if (state.places.join(",") !== moved.slice(0, 10).map((p) => p.id).join(",")) errors.push(`${label}: after the move, items ${state.places.join(",")}`);
      const movedText = await message(page);
      if (movedText !== data.locate.nearest.replace("{distance}", formatDistance(moved[0].m, locale))) errors.push(`${label}: after the move, message "${movedText}"`);
      if (state.places.includes(focusedId) && state.focused !== focusedId) errors.push(`${label}: the focused item ${focusedId} lost the focus on re-sort (focus on ${state.focused})`);
      const after = await dataset(page);
      if (after.zoom !== mapState.zoom || after.center !== mapState.center) errors.push(`${label}: the map moved with the list`);

      // D7: "Show 10 more" adds 10 and focuses the first new item.
      await page.locator("#nearby .nearby-more").click();
      state = await nearbyState(page);
      if (state.places.length !== Math.min(20, moved.length)) errors.push(`${label}: ${state.places.length} items after "more"`);
      if (state.focused !== state.places[10]) errors.push(`${label}: after "more", the focus is on ${state.focused}, expected ${state.places[10]}`);

      // D4: the list follows the check boxes.
      await page.locator('.map-legend input[data-category="fonts"]').click();
      await page.waitForTimeout(500);
      state = await nearbyState(page);
      if (state.places.some((id) => id.startsWith("fonts:"))) errors.push(`${label}: font items with fonts unchecked`);
      if (state.places[0] !== expectedNearby(data, NANTES_MOVED, { categories: ["streetart"] })[0].id) errors.push(`${label}: with fonts unchecked, first item ${state.places[0]}`);
      await page.locator('.map-legend input[data-category="fonts"]').click();

      // The link scrolls to the list; no horizontal scroll with the list.
      await page.evaluate(() => scrollTo(0, 0));
      await page.locator("#site-map .site-map-nearby-link").click();
      await page.waitForTimeout(800);
      const view = await page.evaluate(() => ({ top: document.getElementById("nearby").getBoundingClientRect().top, ih: innerHeight, w: document.documentElement.scrollWidth, iw: innerWidth }));
      if (view.top < -1 || view.top > view.ih / 2) errors.push(`${label}: the link did not bring the list into view (top ${Math.round(view.top)})`);
      if (view.w > view.iw) errors.push(`${label}: page scrolls horizontally with the list (${view.w} px)`);

      // The second press hides the list and brings back "About your position".
      await page.evaluate(() => scrollTo(0, 0));
      await page.locator("#site-map .site-map-locate").click();
      await waitForDataset(page, "locate", "off");
      if (!(await nearbyState(page)).hidden) errors.push(`${label}: the list stays after the second press`);
      for (const text of pageErrors) errors.push(`${label}: page error: ${text}`);
      console.log(`${label}: 10 nearest in order, re-sorted after 100 m (not 10 m), focus kept, "more" to 20, fonts toggle followed, link scrolls`);
    } catch (error) {
      errors.push(`${label}: ${error.message.split("\n")[0]}`);
    } finally {
      await context.close();
    }
  }

  // D4: the list follows the filters; with no match it is hidden.
  const label = `${locale} nearby filtered`;
  const context = await browser.newContext({ viewport: { width: 390, height: HEIGHT }, permissions: ["geolocation"], geolocation: NANTES, locale });
  const page = await context.newPage();
  try {
    await page.goto(new URL(`${prefix}map/?artist=ador`, baseUrl).href, { waitUntil: "load" });
    await waitForMap(page);
    const data = await page.evaluate(() => JSON.parse(document.getElementById("site-map-data").textContent));
    const tags = Object.entries(data.artistLinks).filter(([, a]) => a.slug === "ador").map(([tag]) => tag);
    const { pins } = expectedMatches(data, { tags });
    const kept = new Set(pins.map((p) => p.index));
    await page.locator("#site-map .site-map-locate").click();
    await waitForDataset(page, "locate", "on");
    const state = await nearbyState(page);
    const expected = expectedNearby(data, NANTES, { categories: ["streetart"], keep: (p) => kept.has(p.index) }).slice(0, 10).map((p) => p.id);
    if (state.places.join(",") !== expected.join(",")) errors.push(`${label}: ?artist=ador items ${state.places.join(",")}, expected ${expected.join(",")}`);
    // The item's link and count follow the filtered popup (newest matching photo).
    const firstPin = pins.find((p) => `streetart:${p.index}` === expected[0]);
    if (firstPin && state.hrefs[0] !== firstPin.photos[0].url) errors.push(`${label}: first item links to ${state.hrefs[0]}, expected ${firstPin.photos[0].url}`);
    if (state.places.length === 0) errors.push(`${label}: ?artist=ador lists nothing`);
    if (!state.texts.every((t) => t.includes("Ador"))) errors.push(`${label}: an item does not name Ador: ${state.texts.find((t) => !t.includes("Ador"))}`);
    if (state.lines > 2) errors.push(`${label}: the message takes ${state.lines} lines`);
    await page.goto(new URL(`${prefix}map/?q=zzzz`, baseUrl).href, { waitUntil: "load" });
    await waitForMap(page);
    await page.locator("#site-map .site-map-locate").click();
    await waitForDataset(page, "locate", "on");
    if (!(await nearbyState(page)).hidden) errors.push(`${label}: the list is shown with no match`);
    const noMatch = await message(page);
    if (noMatch !== data.locate.noPin) errors.push(`${label}: with no match, message "${noMatch}", expected "${data.locate.noPin}"`);
    console.log(`${label}: ?artist=ador lists ${state.places.length} Ador places, ?q=zzzz hides the list`);
  } catch (error) {
    errors.push(`${label}: ${error.message.split("\n")[0]}`);
  } finally {
    await context.close();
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
    // With a filter, so the chips would show if the fallback left them.
    await page.goto(new URL(`${prefix}map/?q=nantes`, baseUrl).href);
    const state = await waitForMap(page);
    if (state.state !== "failed") errors.push(`${locale} fallback: map state "${state.state}" with the tile host blocked`);
    const fallback = page.locator("#site-map .site-map-fallback:not([hidden])").first();
    if (!(await fallback.isVisible())) errors.push(`${locale} fallback: message not visible`);
    else {
      const hrefs = await fallback.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")));
      for (const href of [`/${prefix}streetart/`, `/${prefix}fonts/`]) if (!hrefs.includes(href)) errors.push(`${locale} fallback: no link to ${href} (${hrefs.join(", ")})`);
    }
    const boxes = await page.locator(".map-legend input[data-category]").evaluateAll((els) => els.map((el) => getComputedStyle(el).visibility));
    if (boxes.some((v) => v !== "hidden")) errors.push(`${locale} fallback: the legend check boxes are shown (${boxes.join(", ")})`);
    if (await page.locator(".legend-filters").isVisible()) errors.push(`${locale} fallback: filter chips shown`);
    console.log(`${locale}: fallback shown with the tile host blocked, no check box`);
  } catch (error) {
    errors.push(`${locale} fallback: ${error.message.split("\n")[0]}`);
  } finally {
    await context.close();
  }
  return errors;
}

const { server, baseUrl } = await serveDist();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errors = [...checkSize(), ...checkSearchData()];
try {
  for (const locale of LOCALES) {
    errors.push(...(await checkNearMe(browser, baseUrl, locale)));
    errors.push(...(await checkNearMeUnavailable(browser, baseUrl, locale)));
    errors.push(...(await checkToggle(browser, baseUrl, locale)));
    errors.push(...(await checkFilters(browser, baseUrl, locale)));
    errors.push(...(await checkNearby(browser, baseUrl, locale)));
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
