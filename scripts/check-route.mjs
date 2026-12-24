#!/usr/bin/env node
// Checks of the suggested 30-minute route on the map (docs/route-plan.md, PR 3),
// on dist/ served on loopback, in Chromium, in both locales, at 390 x 800 and
// 1440 x 900:
// - located in Nantes, the button is enabled, and starts the route that
//   route.mjs gives for the same position, places and distances: card, list and
//   numbers on the map; the whole route is in view, no number under the card
//   or the buttons; an open popup closes;
// - "Next" to the end and back; the ends are disabled; a tap on a number shows
//   its place, opens no popup and leaves the map still;
// - "Directions" ask for walking, to the work, and never hold the position;
//   none on the last step; Apple Maps on an iPhone;
// - a move of 100 m, and the location turned off, keep the route; a refused
//   location shows in the card; a filter then stops it with its message;
// - a check box makes a new route among what is shown, or stops the route;
// - a tap on the current number, over others, stays on it; other pins do not
//   react during a route; a phone held sideways frames the route too;
// - a photo of the card or of the list opens in a sheet (PR 4), with what the
//   photo's page says; each of the four ways to close leaves the route, the
//   focus and the history as they were; "forward" and a reload do not leave an
//   empty step; the photo's page unreachable keeps the small photo and the name;
// - a route is kept on the device (PR 5): back at the same place after a change
//   of language and from the home screen, with its filters, without a position
//   in what is saved; "Stop" and 3 hours erase it; without storage, the route
//   still works;
// - fewer than 3 places, painted-over works (D14, D15) and unreachable
//   distances, or those of another version of the map, disable the button, with the reason;
// - no request holds the coordinates; no horizontal scroll; targets of 44 px;
//   /route-data.json is under 40 KB gzip.
// The map's style and tiles are replaced by an empty style: these checks are
// about the route, and need no other server.
//
// Usage: npm run build && node scripts/check-route.mjs [part of a check's name]
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { chromium } from "playwright";
import { splitTag } from "../src/lib/artist-name.mjs";
import { METRES_PER_MINUTE, MIN_PLACES, suggestRoute, walkBetween } from "../src/lib/route.mjs";
import { lngLatDistanceM } from "../src/lib/site-map.mjs";

const DIST = path.join(process.cwd(), "dist");
const MAX_GZIP = 40_000;
const WARN_GZIP = 20_000;
const NANTES = [-1.5536, 47.2184];
const SIZES = [
  { width: 390, height: 800 },
  { width: 1440, height: 900 },
  // A browser that refuses storage: nothing else changes.
  { width: 390, height: 800, storage: false },
];
const LOCALES = [
  { locale: "en", prefix: "" },
  { locale: "fr", prefix: "fr/" },
];
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2" };
const EMPTY_STYLE = { version: 8, sources: {}, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", layers: [{ id: "background", type: "background", paint: { "background-color": "#303030" } }] };

if (!fs.existsSync(path.join(DIST, "route-data.json"))) {
  console.error("dist/route-data.json not found: run `npm run build` first.");
  process.exit(1);
}
const server = http.createServer((req, res) => {
  let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(DIST)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;

const routeData = fs.readFileSync(path.join(DIST, "route-data.json"));
const walk = walkBetween(JSON.parse(routeData));

// --- What the page should show, from its own data

const siteData = (prefix) => {
  const html = fs.readFileSync(path.join(DIST, prefix, "map", "index.html"), "utf8");
  return JSON.parse(html.match(/<script type="application\/json" id="site-map-data">([\s\S]*?)<\/script>/)[1]);
};
// The places whose newest matching photo still there stands for them (D14).
function placesOf(data, { categories = ["streetart", "fonts"], keep = () => true } = {}) {
  return categories.flatMap((category) =>
    data[category].features.flatMap((feature) => {
      const index = feature.properties.pin;
      const photos = data.popups[category][index].photos.filter(keep);
      if (photos.length === 0) return [];
      return [{ category, index, at: feature.geometry.coordinates, photo: photos.find((photo) => !photo.gone) }];
    }),
  );
}
const expectedRoute = (at, places) => suggestRoute(at, places.filter((place) => place.photo), walk);
// A start in Nantes, 80 m south of a work, whose route has a place, not the
// last, 150 m or more from the others: the number drawn on top answers a tap,
// so the tap needs a number clear of the others.
function spreadRoute(places) {
  for (const { at: [lon, lat] } of places) {
    if (lngLatDistanceM([lon, lat], NANTES) > 5000) continue;
    const at = [lon, lat - 0.0007];
    const expected = expectedRoute(at, places);
    const points = expected?.stops.map((stop) => stop.place.at) ?? [];
    const apart = points.findIndex((a, i) => i < points.length - 1 && points.every((b, j) => i === j || lngLatDistanceM(a, b) > 150));
    if (points.length > MIN_PLACES && apart >= 0) return { at, expected, apart };
  }
  throw new Error("no such route in the data");
}
const idOf = ({ category, index }) => `${category}:${index}`;
const idsOf = (route) => route.stops.map((stop) => idOf(stop.place));
const byArtist = (tags) => (photo) => splitTag(photo.tag ?? "").some((tag) => tags.includes(tag));
const tagsOf = (data, param) => {
  const bySlug = Object.entries(data.artistLinks).filter(([, artist]) => artist.slug === param);
  return bySlug.length > 0 ? bySlug.map(([tag]) => tag) : [param];
};

// --- Reading the page

const state = (page) =>
  page.evaluate(() => {
    const shown = (element) => element !== null && element.getClientRects().length > 0;
    const text = (selector) => {
      const element = document.querySelector(selector);
      return shown(element) ? element.textContent.trim() : null;
    };
    const section = document.getElementById("site-map");
    const directions = document.querySelector(".route-directions");
    return {
      map: `${section.dataset.zoom} ${section.dataset.center}`,
      message: text(".site-map-message-text"),
      suggest: shown(document.querySelector(".route-suggest")) ? !document.querySelector(".route-suggest").disabled : null,
      reason: text(".route-reason"),
      offerLeftOut: text(".route-offer .route-left-out"),
      card: shown(document.querySelector(".route-card")),
      step: document.querySelector(".route-card").dataset.step,
      position: text(".route-position"),
      photo: shown(document.querySelector(".route-photo")) ? document.querySelector(".route-photo img").getAttribute("src") : null,
      name: text(".route-name"),
      leg: text(".route-leg"),
      notice: text(".route-notice"),
      href: directions.getAttribute("href"),
      disabled: [".route-previous", ".route-directions", ".route-next"].map((s) => document.querySelector(s).getAttribute("aria-disabled")),
      list: shown(document.getElementById("route")) ? [...document.querySelectorAll(".route-list li[data-place]")].map((li) => li.dataset.place) : null,
      listLinks: [...document.querySelectorAll(".route-list a")].map((a) => a.href),
      listLeftOut: text("#route .route-left-out"),
      summary: text(".route-summary"),
      nearby: shown(document.getElementById("nearby")),
      popup: document.querySelector(".site-map-popup") !== null,
      scrolls: document.documentElement.scrollWidth > innerWidth,
      focus: document.activeElement.className || document.activeElement.id,
    };
  });
const idle = async (page) => {
  // The map reports on each idle; two equal readings mean that it has settled.
  let before;
  for (let i = 0; i < 60; i++) {
    const now = await page.evaluate(() => JSON.stringify({ ...document.getElementById("site-map").dataset }));
    if (now === before) return;
    before = now;
    await page.waitForTimeout(250);
  }
  throw new Error("the map does not settle");
};
const drawnNumbers = async (page) => (await page.evaluate(() => document.getElementById("site-map").dataset.routeDrawn)).split(" ").map((p) => (p === "-" ? null : p.split(",").map(Number)));

// Where the numbers are drawn: all of them, in view, clear of the card and the
// buttons.
async function clearNumbers(page, count) {
  const numbers = await drawnNumbers(page);
  const boxes = await page.evaluate(() => {
    const map = document.querySelector(".site-map-canvas").getBoundingClientRect();
    return [".route-card", ".maplibregl-ctrl-top-right"].map((s) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return { s, left: r.left - map.left, right: r.right - map.left, top: r.top - map.top, bottom: r.bottom - map.top };
    });
  });
  assert.equal(numbers.length, count);
  const [xs, ys] = [0, 1].map((axis) => numbers.map((point) => point?.[axis] ?? 0));
  assert.ok(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) > 40, `the map is not framed on the route: ${numbers.join(" ")}`);
  numbers.forEach((point, i) => {
    assert.ok(point, `number ${i + 1} is not drawn`);
    const [x, y] = point;
    for (const box of boxes) assert.ok(!(x + 14 > box.left && x - 14 < box.right && y + 14 > box.top && y - 14 < box.bottom), `number ${i + 1} at ${x},${y} is under ${box.s}`);
  });
  return numbers;
}

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

// One page on the map, located at `at` when it is given.
async function open({ locale, prefix }, size, { query = "", at = NANTES, distances = true, stale = false, storage = true, userAgent } = {}) {
  const [longitude, latitude] = at;
  const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, permissions: ["geolocation"], geolocation: { longitude, latitude, accuracy: 20 }, locale, reducedMotion: "reduce", ...(userAgent ? { userAgent } : {}) });
  const requests = [];
  context.on("request", (request) => requests.push(request.url()));
  await context.route(/tiles\.openfreemap\.org/, (route) =>
    route.request().url().includes("/styles/") ? route.fulfill({ json: EMPTY_STYLE }) : route.fulfill({ status: 200, body: "" }),
  );
  await context.route(/rsms\.me/, (route) => route.abort());
  if (!distances) await context.route(/route-data\.json/, (route) => (stale ? route.fulfill({ json: { ...JSON.parse(routeData), pins: "other" } }) : route.abort()));
  if (!storage)
    await context.addInitScript(() =>
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("refused", "SecurityError");
        },
      }),
    );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL(`${prefix}map/${query}`, baseUrl).href, { waitUntil: "load" });
  await page.waitForFunction(() => document.getElementById("site-map")?.dataset.state === "ready", null, { timeout: 30000 });
  const locate = page.locator(".site-map-locate");
  const moveTo = ([lon, lat]) => context.setGeolocation({ longitude: lon, latitude: lat, accuracy: 20 });
  await locate.click();
  await page.waitForFunction(() => document.getElementById("site-map").dataset.locate === "on", null, { timeout: 20000 });
  if (distances) await page.waitForFunction(() => !document.querySelector(".route-suggest").disabled || !document.querySelector(".route-reason").hidden, null, { timeout: 10000 });
  else await page.waitForFunction(() => !document.querySelector(".route-reason").hidden, null, { timeout: 10000 });
  await idle(page);
  const start = async () => {
    await page.locator(".route-suggest").click();
    await page.waitForFunction(() => document.getElementById("site-map").dataset.routeDrawn.split(" ").length === document.querySelectorAll(".route-list li[data-place]").length, null, { timeout: 10000 });
    await idle(page);
  };
  const close = async () => {
    assert.deepEqual(errors, [], "page errors");
    await context.close();
    return requests;
  };
  return { page, context, locate, moveTo, start, close };
}

// --- The checks

const failures = [];
const only = process.argv[2]; // a part of the names, to run some of the checks
async function check(name, run) {
  if (only && !name.includes(only)) return;
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

await check("/route-data.json size", async () => {
  const bytes = zlib.gzipSync(routeData, { level: 9 }).length;
  if (bytes > WARN_GZIP) console.warn(`warning: route-data.json is ${bytes} bytes gzip`);
  assert.ok(bytes < MAX_GZIP, `${bytes} bytes gzip, limit ${MAX_GZIP}`);
});

for (const where of LOCALES) {
  const data = siteData(where.prefix);
  const all = placesOf(data);
  const words = data.route;

  for (const size of SIZES) {
    const { storage = true } = size;
    const label = `${where.locale} ${size.width}px${storage ? "" : " without storage"}`;

    await check(`${label}: the route, step by step`, async () => {
      const { at, expected, apart } = spreadRoute(all);
      const moved = [at[0], at[1] + 0.0009]; // 100 m north
      const { page, moveTo, locate, start, close } = await open(where, size, { at, storage });
      let now = await state(page);
      assert.equal(now.suggest, true);
      assert.equal(now.reason, null);
      assert.equal(now.offerLeftOut, null, "without a filter, no work is left out");
      assert.equal(now.scrolls, false);

      await start();
      now = await state(page);
      assert.deepEqual(now.list, idsOf(expected));
      assert.equal(now.message, null, "the message line is hidden");
      assert.equal(now.nearby, false, "the nearby list is hidden");
      assert.equal(now.scrolls, false);
      assert.equal(now.focus, "route-card");
      assert.equal(now.summary.includes(String(Math.round(expected.minutes))), true);

      const numbers = await clearNumbers(page, expected.stops.length);

      // Each step, then the way back.
      const small = await page.locator(".route-card :is(button, a), .route-list :is(button, a)").evaluateAll((elements) => elements.map((e) => [e.className || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.width < 44 || r.height < 44).map(([n, r]) => `${n} ${r.width}x${r.height}`));
      assert.deepEqual(small, [], "targets under 44 px");
      const legMinutes = (metres) => String(Math.max(1, Math.round(metres / METRES_PER_MINUTE)));
      for (const [i, { place, metres }] of expected.stops.entries()) {
        now = await state(page);
        assert.equal(now.step, String(i));
        assert.equal(now.position, words.position.replace("{n}", i + 1).replace("{count}", expected.stops.length).replace("{minutes}", Math.round(expected.minutes)));
        assert.equal(now.photo, place.photo.thumb);
        assert.ok(now.leg.includes(` ${legMinutes(metres)} min`), now.leg);
        if (place.category === "fonts") assert.equal(now.name, data.nearby.font);
        const [lon, lat] = place.at;
        assert.equal(now.href, `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=walking`);
        assert.equal(now.listLinks[i], now.href);
        assert.deepEqual(now.disabled, [String(i === 0), "false", "false"]);
        await page.locator(".route-next").click();
      }
      now = await state(page);
      assert.equal(now.position, words.end);
      assert.equal(now.name, words.back);
      assert.equal(now.photo, null);
      assert.equal(now.href, null, "no directions to the start");
      assert.deepEqual(now.disabled, ["false", "true", "true"]);
      await page.locator(".route-next").click({ force: true });
      assert.equal((await state(page)).step, String(expected.stops.length), "Next does nothing on the last step");
      await page.locator(".route-previous").click();
      assert.equal((await state(page)).step, String(expected.stops.length - 1));

      // A tap on a number: its place, no popup, the map still.
      const before = (await state(page)).map;
      const map = await page.locator(".site-map-canvas").boundingBox();
      await page.mouse.click(map.x + numbers[apart][0], map.y + numbers[apart][1]);
      await idle(page);
      now = await state(page);
      assert.equal(now.step, String(apart));
      assert.equal(now.popup, false);
      assert.equal(now.map, before, "the map moved");

      // The link to the list adds no step to the history.
      const history = await page.evaluate(() => [window.history.length, location.hash]);
      await page.locator(".route-to-list").click();
      assert.deepEqual(await page.evaluate(() => [window.history.length, location.hash]), history);
      assert.equal((await state(page)).focus, "route-title");
      await page.evaluate(() => scrollTo(0, 0));

      // Walking, then the location turned off, on again: the route stays.
      await moveTo(moved);
      await page.waitForFunction((dot) => document.getElementById("site-map").dataset.dot === dot, moved.map((v) => v.toFixed(6)).join(), { timeout: 10000 });
      await locate.click();
      now = await state(page);
      assert.deepEqual([now.card, now.step, now.list], [true, String(apart), idsOf(expected)]);
      await locate.click();
      await page.waitForFunction(() => document.getElementById("site-map").dataset.locate === "on");
      await idle(page);
      now = await state(page);
      assert.deepEqual([now.card, now.list, now.map], [true, idsOf(expected), before], "located again: same route, map still");

      await page.locator(".route-stop").click();
      now = await state(page);
      assert.deepEqual([now.card, now.list, now.nearby, now.suggest], [false, null, true, true]);
      assert.equal(now.focus, "route-suggest");

      const requests = await close();
      const held = requests.filter((url) => [...at, ...moved].some((value) => decodeURIComponent(url).includes(value.toFixed(4).slice(0, -1))));
      assert.deepEqual(held, [], "requests with the position");
    });
  }

  const phone = SIZES[0];
  const label = where.locale;

  await check(`${label}: a popup closes when the route starts`, async () => {
    const { page, start, close } = await open(where, SIZES[1]);
    const [, x, y] = (await page.evaluate(() => document.getElementById("site-map").dataset.pinStreetart)).split(",").map(Number);
    const map = await page.locator(".site-map-canvas").boundingBox();
    await page.mouse.click(map.x + x, map.y + y);
    await page.locator(".site-map-popup").waitFor({ timeout: 5000 });
    await start();
    assert.equal((await state(page)).popup, false);
    const [, x2, y2] = (await page.evaluate(() => document.getElementById("site-map").dataset.pinStreetart)).split(",").map(Number);
    await page.mouse.click(map.x + x2, map.y + y2);
    await idle(page);
    assert.equal((await state(page)).popup, false, "a pin opens its popup during a route");
    await close();
  });

  await check(`${label}: numbers over each other, and a small phone, or one held sideways`, async () => {
    const { stops } = expectedRoute(NANTES, all); // works a few metres apart
    for (const size of [phone, { width: 375, height: 553 }, { width: 844, height: 390 }, { width: 667, height: 375 }]) {
      const { page, start, close } = await open(where, size);
      await start();
      const numbers = await clearNumbers(page, stops.length);
      const map = await page.locator(".site-map-canvas").boundingBox();
      for (const [i, [x, y]] of size === phone ? numbers.entries() : []) {
        await page.waitForFunction((step) => document.getElementById("site-map").dataset.routeStep === step, String(i), { timeout: 10000 });
        await page.mouse.click(map.x + x, map.y + y);
        // MapLibre reports a tap in the same task; the step is then read.
        assert.equal((await state(page)).step, String(i), `${size.width}px: a tap on the current number ${i + 1} leaves it`);
        await page.locator(".route-next").click();
      }
      await close();
    }
  });

  // In one of the languages, with a browser that refuses storage.
  await check(`${label}: the photo sheet`, async () => {
    const { page, start, close } = await open(where, phone, { storage: where.locale === "en" });
    const sheet = () =>
      page.evaluate(() => {
        const layer = document.querySelector(".photo-sheet");
        const text = (name) => layer.querySelector(`.photo-sheet-${name}`).textContent;
        const image = layer.querySelector(".photo-sheet-image");
        return { open: !layer.hidden, marked: Boolean(history.state?.photoSheet), url: location.href, focus: document.activeElement.className, inert: document.getElementById("content").inert && document.getElementById("header").inert, src: image.getAttribute("src"), wide: image.naturalWidth, place: text("place"), label: text("label"), who: text("who"), date: text("date") };
      });
    const until = (open) => page.waitForFunction((open) => document.querySelector(".photo-sheet").hidden !== open && Boolean(history.state?.photoSheet) === open, open, { timeout: 5000 });
    const loaded = () => page.waitForFunction(() => document.querySelector(".photo-sheet-image").srcset !== "", null, { timeout: 10000 });
    await start();
    await page.locator(".route-next").click();
    const { list } = await state(page);
    const url = page.url();
    const length = await page.evaluate(() => history.length);

    const doubleTap = async (x, y) => {
      await page.mouse.click(x, y);
      await page.waitForTimeout(150);
      await page.mouse.click(x, y);
    };
    const underneath = await page.locator("[data-switch-locale]").boundingBox();
    const ways = {
      Close: () => page.locator(".photo-sheet-close").click(),
      "a double tap on Close": async () => {
        const { x, y, width, height } = await page.locator(".photo-sheet-close").boundingBox();
        await doubleTap(x + width / 2, y + height / 2);
      },
      // On the header's link to the other language, under the sheet.
      "a double tap above": async () => {
        const { x, y, width, height } = underneath;
        await doubleTap(x + width / 2, y + height / 2);
      },
      Escape: () => page.keyboard.press("Escape"),
      "Escape repeated": () => page.evaluate(() => [1, 2, 3].forEach(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))),
      "a tap above": () => page.mouse.click(200, 20),
      Back: () => page.goBack(),
    };
    for (const [way, leave] of Object.entries(ways)) {
      await page.locator(".route-photo").click();
      await until(true);
      let now = await sheet();
      assert.deepEqual([now.inert, now.focus, now.url], [true, "photo-sheet-close", url], way);
      await leave();
      await until(false);
      await page.waitForTimeout(500); // a second step back would show by now, and taps count again
      now = await sheet();
      assert.deepEqual([now.open, now.inert, now.focus, now.url], [false, false, "route-photo", url], way);
      // Still one step ahead, the one that was left: the map's own is current.
      assert.deepEqual([(await state(page)).step, await page.evaluate(() => history.length)], ["1", length + 1], way);
    }

    // The same photo and words as the photo's own page, for each place.
    for (const [i, id] of list.entries()) {
      const [category, index] = id.split(":");
      const place = all.find((place) => place.category === category && place.index === Number(index));
      const html = fs.readFileSync(path.join(DIST, decodeURIComponent(new URL(place.photo.url, baseUrl).pathname), "index.html"), "utf8");
      await page.locator(".route-list li button").nth(i).click();
      await until(true);
      await loaded();
      const now = await sheet();
      const who = await page.locator(".route-list .nearby-who").nth(i).textContent();
      assert.ok(now.place && html.includes(`${now.place}</h1>`), `place "${now.place}"`);
      assert.ok(now.date === place.photo.dateText && now.label && now.who, JSON.stringify(now));
      assert.ok(html.includes(now.src) && now.wide > 160, "the large photo");
      if (category === "streetart" && who !== data.nearby.unknownArtist) assert.equal(now.who, who);
      await (i % 2 === 0 ? page.keyboard.press("Escape") : page.locator(".photo-sheet-close").click());
      await until(false);
      await page.waitForTimeout(450); // taps count again
      assert.equal(await page.evaluate((i) => document.activeElement === document.querySelectorAll(".route-list li button")[i], i), true, "focus on the photo of the list");
    }

    // After "All places", and with "#…" in the address: the focus comes back.
    await page.evaluate(() => history.replaceState(history.state, "", "#nearby"));
    await page.locator(".route-to-list").click();
    const first = page.locator(".route-list li button").first();
    await first.click();
    await until(true);
    await page.locator(".photo-sheet-close").click();
    await until(false);
    await page.waitForTimeout(500);
    assert.equal(await first.evaluate((button) => button === document.activeElement), true, "focus with #nearby in the address");

    // "Forward" opens nothing and leaves no empty step.
    const forward = async (when) => {
      await page.evaluate(() => history.forward());
      await page.waitForTimeout(400);
      const now = await sheet();
      assert.deepEqual([now.open, now.marked, now.url], [false, false, page.url()], when);
      return now.url;
    };
    assert.equal(await forward("after closing"), url);
    await page.locator('input[data-category="fonts"]').click();
    const filtered = await page.evaluate(() => location.href);
    assert.notEqual(filtered, url);
    assert.equal(await forward("after a check box"), filtered);
    await page.locator(".route-stop").click();
    assert.equal(await forward("after Stop"), filtered);

    // A reload with the sheet open.
    await page.locator(".route-suggest").click();
    await page.locator(".route-photo").click();
    await until(true);
    await page.reload();
    await page.waitForFunction(() => document.getElementById("site-map").dataset.state === "ready", null, { timeout: 30000 });
    const now = await sheet();
    assert.deepEqual([now.open, now.marked, now.url], [false, false, filtered], "reload");
    // One more "back" leaves the map.
    await page.goBack();
    assert.ok(!page.url().includes("/map"), page.url());
    await close();
  });

  await check(`${label}: the photo sheet, two artists, and its page unreachable`, async () => {
    // A place whose photos still there are by several artists: the sheet names
    // the one of the photo shown, with a filter on an older one and without.
    const names = (photo) => splitTag(photo.tag).map((tag) => data.artistLinks[tag]?.name ?? tag);
    const several = placesOf(data, { categories: ["streetart"] }).filter(({ index }) => new Set(data.popups.streetart[index].photos.filter((photo) => !photo.gone).map((photo) => photo.tag)).size > 1);
    let found;
    for (const place of several) {
      for (const photo of data.popups.streetart[place.index].photos) {
        const [tag] = splitTag(photo.tag);
        if (photo.gone || tag.toLowerCase() === "unknown" || splitTag(place.photo.tag).includes(tag)) continue;
        const param = data.artistLinks[tag]?.slug ?? tag;
        const route = expectedRoute(place.at, placesOf(data, { categories: ["streetart"], keep: byArtist(tagsOf(data, param)) }));
        const step = route?.stops.findIndex((stop) => stop.place.index === place.index) ?? -1;
        if (step >= 0) found ??= { param, place, step, photo: route.stops[step].place.photo };
      }
    }
    if (!found) return console.log("     no such place on a route in the data");
    for (const query of [`?artist=${encodeURIComponent(found.param)}`, "?show=streetart"]) {
      const { page, start, close } = await open(where, phone, { query, at: found.place.at });
      await start();
      const button = page.locator(`.route-list li[data-place="${idOf(found.place)}"] button`);
      if ((await button.count()) > 0) {
        await button.click();
        await page.waitForFunction(() => document.querySelector(".photo-sheet-place").textContent !== "", null, { timeout: 10000 });
        const expected = query.startsWith("?artist") ? found.photo : found.place.photo;
        const shown = await page.locator(".photo-sheet-who").textContent();
        if (splitTag(expected.tag)[0].toLowerCase() !== "unknown") assert.equal(shown, names(expected).join(", "), query);
      } else console.log(`     the place is not on the route with ${query}`);
      await close();
    }

    const { page, start, close } = await open(where, phone);
    await page.route(/\/(streetart|fonts)\/[^/]+\/$/, (route) => route.abort());
    await start();
    const before = await state(page);
    const failed = page.waitForEvent("requestfailed", { predicate: (request) => /\/(streetart|fonts)\//.test(request.url()), timeout: 5000 });
    await page.locator(".route-photo").click();
    await failed;
    await page.waitForTimeout(100);
    assert.deepEqual(await page.evaluate(() => [document.querySelector(".photo-sheet-image").getAttribute("src"), ...["who", "place", "date"].map((name) => document.querySelector(`.photo-sheet-${name}`).textContent)]), [before.photo, before.name, "", ""]);
    await page.locator(".photo-sheet-close").click();
    await close();
  });

  await check(`${label}: the route is continued`, async () => {
    const other = LOCALES.find((l) => l !== where);
    const { page, locate, start, close } = await open(where, phone);
    const ready = async () => {
      await page.waitForFunction(() => document.getElementById("site-map")?.dataset.state === "ready", null, { timeout: 30000 });
      await idle(page);
    };
    const go = async (path) => page.goto(new URL(path, baseUrl).href);
    const continueLink = page.locator("#continue-route a");
    await start();
    await page.locator(".route-next").click();
    await page.locator(".route-next").click();
    const walked = await state(page);
    const text = await page.evaluate(() => localStorage.getItem("route"));
    assert.deepEqual(Object.keys(JSON.parse(text)).sort(), ["filters", "step", "time", "works"]);
    assert.deepEqual(JSON.parse(text).works.length, walked.list.length);
    assert.doesNotMatch(text, /\d\.\d/, "a decimal number, such as a coordinate, is saved");

    // The other language: same place, no start, no total, distances between works.
    await page.locator("[data-switch-locale]").click();
    await ready();
    let now = await state(page);
    const words2 = siteData(other.prefix).route;
    assert.ok(page.url().includes(`/${other.prefix}map/`));
    assert.deepEqual([now.card, now.step, now.list, now.photo, now.message], [true, "2", walked.list, walked.photo, null]);
    assert.equal(now.position, words2.positionOnly.replace("{n}", 3).replace("{count}", now.list.length));
    assert.equal(now.summary, words2.summaryOnly.replace("{count}", now.list.length));
    await page.waitForFunction(() => document.querySelector(".route-leg").textContent !== "", null, { timeout: 5000 });
    await clearNumbers(page, now.list.length);
    assert.equal(await page.evaluate(() => localStorage.getItem("route")), text, "opening the map does not count as a step");
    // To the last work, which is the last step.
    for (let i = 3; i < now.list.length; i++) await page.locator(".route-next").click();
    now = await state(page);
    assert.deepEqual([now.step, now.disabled], [String(now.list.length - 1), ["false", "false", "true"]]);
    // The first work has a distance once located; the route and the map stay.
    for (let i = 1; i < now.list.length; i++) await page.locator(".route-previous").click();
    now = await state(page);
    assert.deepEqual([now.step, now.leg], ["0", ""]);
    await locate.click();
    await page.waitForFunction(() => document.getElementById("site-map").dataset.locate === "on", null, { timeout: 20000 });
    await idle(page);
    const located = await state(page);
    assert.notEqual(located.leg, "");
    assert.deepEqual([located.card, located.list, located.map], [true, now.list, now.map]);
    await page.locator(".route-next").click();

    // The home screen, after the map was closed.
    await go(where.prefix);
    assert.equal(await continueLink.isVisible(), true);
    assert.equal((await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)), false);
    await continueLink.click();
    await ready();
    now = await state(page);
    assert.deepEqual([now.card, now.step, now.list], [true, "1", walked.list]);

    // A map with other filters obeys them; its link brings the route back.
    await go(`${where.prefix}map/?show=streetart`);
    await ready();
    now = await state(page);
    assert.deepEqual([now.card, now.list], [false, null]);
    const link = page.locator(".route-continued a");
    assert.equal(await link.isVisible(), true);
    await link.click();
    await ready();
    now = await state(page);
    assert.deepEqual([now.card, now.step, now.list, new URL(page.url()).search], [true, "1", walked.list, ""]);
    assert.equal(await link.isVisible(), false);

    // A route made with a filter, from the home screen.
    await locate.click();
    await page.waitForFunction(() => document.getElementById("site-map").dataset.locate === "on", null, { timeout: 20000 });
    await page.locator('input[data-category="fonts"]').click();
    await idle(page);
    const filtered = await state(page);
    assert.notDeepEqual(filtered.list, walked.list);
    await go(where.prefix);
    await continueLink.click();
    await ready();
    assert.equal(new URL(page.url()).search, "?show=streetart");
    assert.deepEqual((await state(page)).list, filtered.list);

    // "Stop" erases it. So do 3 hours, seen when the home screen comes back.
    await page.locator(".route-stop").click();
    assert.equal(await page.evaluate(() => localStorage.getItem("route")), null);
    await go(where.prefix);
    assert.equal(await continueLink.isVisible(), false);
    const age = (hours) =>
      page.evaluate(([text, hours]) => {
        localStorage.setItem("route", JSON.stringify({ ...JSON.parse(text), time: Date.now() - hours * 3600_000 }));
        document.dispatchEvent(new Event("visibilitychange"));
      }, [text, hours]);
    await age(2.9);
    assert.equal(await continueLink.isVisible(), true);
    await age(3.1);
    assert.equal(await continueLink.isVisible(), false);
    assert.equal(await page.evaluate(() => localStorage.getItem("route")), null);
    await page.evaluate((text) => localStorage.setItem("route", JSON.stringify({ ...JSON.parse(text), time: Date.now() - 3.1 * 3600_000 })), text);
    await go(`${where.prefix}map/`);
    await ready();
    assert.deepEqual([(await state(page)).card, await page.evaluate(() => localStorage.getItem("route"))], [false, null]);

    // A map left open: checked when the app comes back into view.
    await page.evaluate((text) => localStorage.setItem("route", JSON.stringify({ ...JSON.parse(text), time: Date.now() - 2.9 * 3600_000 })), text);
    await page.setViewportSize({ width: 375, height: 553 });
    await page.reload();
    await ready();
    assert.equal((await state(page)).card, true);
    await clearNumbers(page, walked.list.length); // framed on a small phone too
    const back = (minutes) =>
      page.evaluate((minutes) => {
        const now = Date.now;
        Date.now = () => now() + minutes * 60_000;
        document.dispatchEvent(new Event("visibilitychange"));
        Date.now = now;
      }, minutes);
    await back(5);
    assert.equal((await state(page)).card, true, "2 h 59");
    await back(7);
    assert.deepEqual([(await state(page)).card, await page.evaluate(() => localStorage.getItem("route"))], [false, null], "3 h 01");
    await page.setViewportSize(phone);

    // Works no longer on the site: fewer than 3 left.
    await page.evaluate((text) => {
      const saved = JSON.parse(text);
      localStorage.setItem("route", JSON.stringify({ ...saved, time: Date.now(), works: saved.works.map(([category, id], i) => [category, i < 2 ? id : "gone"]) }));
    }, text);
    await page.reload();
    await ready();
    assert.deepEqual([(await state(page)).card, await page.evaluate(() => localStorage.getItem("route"))], [false, null]);
    await close();
  });

  await check(`${label}: a kept route without distances, and a filter while they load`, async () => {
    const kept = await open(where, phone);
    await kept.start();
    await kept.context.route(/route-data\.json/, (route) => route.abort());
    const { list } = await state(kept.page);
    await kept.page.reload();
    await kept.page.waitForFunction(() => document.getElementById("site-map").dataset.state === "ready", null, { timeout: 30000 });
    await idle(kept.page);
    await kept.page.locator(".route-next").click();
    const now = await state(kept.page);
    assert.deepEqual([now.card, now.list, now.leg], [true, list, ""]);

    // The distances slow to come: the filter's route shows once they are here.
    await kept.context.unroute(/route-data\.json/);
    let arrive;
    const wait = new Promise((resolve) => (arrive = resolve));
    await kept.context.route(/route-data\.json/, async (route) => {
      await wait;
      await route.continue();
    });
    await kept.page.reload();
    await kept.page.waitForFunction(() => document.getElementById("site-map").dataset.state === "ready", null, { timeout: 30000 });
    await kept.locate.click();
    await kept.page.waitForFunction(() => document.getElementById("site-map").dataset.locate === "on", null, { timeout: 20000 });
    await kept.page.locator('input[data-category="fonts"]').click();
    assert.equal((await state(kept.page)).card, true, "the route stays while the distances load");
    arrive();
    const streetart = idsOf(expectedRoute(NANTES, placesOf(data, { categories: ["streetart"] })));
    await kept.page.waitForFunction((count) => document.querySelectorAll(".route-list li[data-place]").length === count, streetart.length, { timeout: 5000 });
    assert.deepEqual((await state(kept.page)).list, streetart);
    await kept.close();
  });

  await check(`${label}: a check box makes a new route, or stops it`, async () => {
    const { page, start, close } = await open(where, phone);
    await start();
    await page.locator(".route-next").click();
    await page.locator('input[data-category="fonts"]').click();
    await idle(page);
    let now = await state(page);
    const streetart = expectedRoute(NANTES, placesOf(data, { categories: ["streetart"] }));
    assert.deepEqual([now.card, now.step, now.list], [true, "0", idsOf(streetart)]);
    await close();

    // Where both categories give a route and fonts alone do not.
    const at = all.filter((place) => place.photo).map((place) => place.at).find((point) => expectedRoute(point, all) && !expectedRoute(point, placesOf(data, { categories: ["fonts"] })));
    assert.ok(at, "no such place in the data");
    const second = await open(where, phone, { at });
    await second.start();
    await second.page.locator('input[data-category="streetart"]').click();
    await idle(second.page);
    now = await state(second.page);
    assert.deepEqual([now.card, now.list, now.suggest, now.reason], [false, null, false, words.tooFew]);
    await second.close();
  });

  await check(`${label}: location refused, then a filter`, async () => {
    const { page, context, locate, start, close } = await open(where, phone);
    await start();
    await locate.click();
    await context.clearPermissions();
    await locate.click();
    await page.waitForFunction(() => document.getElementById("site-map").dataset.locate === "unavailable");
    let now = await state(page);
    assert.deepEqual([now.card, now.notice], [true, data.locate.unavailable]);
    await page.locator('input[data-category="fonts"]').click();
    now = await state(page);
    assert.deepEqual([now.card, now.message, now.suggest], [false, words.stopped, null]);
    await close();
  });

  await check(`${label}: fewer than 3 places, with a painted-over work`, async () => {
    const tags = new Set(data.popups.streetart.flatMap((pin) => pin.photos.flatMap((photo) => splitTag(photo.tag))));
    const artists = [...new Set([...tags].filter((tag) => tag.toLowerCase() !== "unknown").map((tag) => data.artistLinks[tag]?.slug ?? tag))];
    const shownBy = (param) => placesOf(data, { categories: ["streetart"], keep: byArtist(tagsOf(data, param)) });
    const few = artists.find((tag) => shownBy(tag).length >= MIN_PLACES && shownBy(tag).filter((place) => place.photo).length < MIN_PLACES);
    if (few) {
      const { page, close } = await open(where, phone, { query: `?artist=${encodeURIComponent(few)}`, at: shownBy(few)[0].at });
      const now = await state(page);
      assert.deepEqual([now.suggest, now.reason], [false, words.tooFew], few);
      assert.ok(now.offerLeftOut, `${few}: no line on the works left out`);
      await close();
    } else console.log("     no artist has 3 places of which fewer than 3 are left");

    const single = artists.find((tag) => shownBy(tag).length === 1 && shownBy(tag)[0].photo);
    const { page, close } = await open(where, phone, { query: `?artist=${encodeURIComponent(single)}`, at: shownBy(single)[0].at });
    const now = await state(page);
    assert.deepEqual([now.suggest, now.reason, now.offerLeftOut], [false, words.tooFew, null], single);
    await close();
  });

  await check(`${label}: a painted-over work is not in the route`, async () => {
    // An artist with a painted-over work beside which there is still a route.
    const params = [...new Set(Object.values(data.artistLinks).map((artist) => artist.slug))];
    let found;
    for (const param of params) {
      const places = placesOf(data, { categories: ["streetart"], keep: byArtist(tagsOf(data, param)) });
      for (const lost of places.filter((place) => !place.photo)) {
        const route = expectedRoute(lost.at, places);
        // In reach: were the work still there, the route would pass by it.
        if (route && lngLatDistanceM(lost.at, route.stops[0].place.at) < 450) found ??= { param, lost, route };
      }
    }
    assert.ok(found, "no such artist in the data");
    const { page, start, close } = await open(where, phone, { query: `?artist=${found.param}`, at: found.lost.at });
    assert.ok((await state(page)).offerLeftOut);
    await start();
    const now = await state(page);
    assert.deepEqual(now.list, idsOf(found.route));
    assert.ok(!now.list.includes(idOf(found.lost)));
    assert.ok(now.listLeftOut);
    await close();
  });

  await check(`${label}: distances unreachable`, async () => {
    const { page, close } = await open(where, phone, { distances: false });
    const now = await state(page);
    assert.deepEqual([now.suggest, now.reason], [false, words.failed]);
    await close();
    const old = await open(where, phone, { distances: false, stale: true });
    assert.equal((await state(old.page)).reason, words.failed, "distances of another version");
    await old.close();
  });
}

await check("Apple Maps on an iPhone", async () => {
  const { page, start, close } = await open(LOCALES[0], SIZES[0], { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" });
  await start();
  const [lon, lat] = expectedRoute(NANTES, placesOf(siteData(""))).stops[0].place.at;
  assert.equal((await state(page)).href, `https://maps.apple.com/directions?destination=${lat},${lon}&mode=walking`);
  await close();
});

await browser.close();
server.close();
if (failures.length > 0) {
  console.error(`\ncheck-route: ${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\ncheck-route: all checks passed");
