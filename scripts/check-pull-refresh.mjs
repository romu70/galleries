#!/usr/bin/env node
// Checks of pull down to refresh (docs/pull-refresh-plan.md, PR 1), on dist/
// served on loopback, in Chromium, as the app installed on an iPhone or iPad
// (`navigator.standalone`), with touch events:
// - a pull of 80 px from the top loads the newest version of every kind of
//   screen, although the device keeps the older one (`max-age=600`), with the
//   filters and the kept route;
// - every other gesture of section 1 of the plan leaves the screen as it was;
// - a touch or a key during the fetch cancels the refresh and does its own work;
// - without a connection, or on an error, the screen stays and a message shows;
// - the ring hides no link of the header; nothing exists without `standalone`.
// The server writes its version in each page, so a check reads which one shows.
// Outside hosts are out of reach. Only the map checks replace answers (an empty
// style: a map that failed to start would have no filters), as Playwright turns
// the device's cache off when it does.
// What Chromium cannot tell (the bounce of iOS, the feel): on a real device.
//
// Usage: npm run build && node scripts/check-pull-refresh.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const PHONE = { width: 390, height: 664 };
const IPAD = { width: 834, height: 1194 };
const EMPTY_STYLE = { version: 8, sources: {}, layers: [], glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf" };

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("dist/index.html not found: run `npm run build` first.");
  process.exit(1);
}

const browser = await chromium.launch({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
});

/** An app of its own, with its server, so that checks can run side by side. */
async function open(url, { size = PHONE, standalone = true, locale = "en", map = false } = {}) {
  const host = { version: 1, delay: 0, delays: [], status: 200 };
  const server = http.createServer((req, res) => {
    let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(DIST)) return res.writeHead(403).end();
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) return res.writeHead(404).end("Not found");
    const html = file.endsWith(".html");
    const headers = { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "max-age=600" };
    if (!html) return fs.createReadStream(file).pipe(res.writeHead(200, headers));
    const { version, status } = host;
    setTimeout(() => res.writeHead(status, headers).end(fs.readFileSync(file, "utf8").replace("<html", `<html data-version="${version}"`)), host.delays.shift() ?? host.delay);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const context = await browser.newContext({ viewport: size, userAgent: IPHONE_UA, hasTouch: true, isMobile: true, locale });
  if (map) await context.route((target) => target.origin !== baseUrl, (route) =>
    route.request().url().includes("/styles/") ? route.fulfill({ json: EMPTY_STYLE }) : route.fulfill({ status: 200, body: "" }),
  );
  if (standalone) await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(baseUrl + url, { waitUntil: "load" });
  // The host has a newer page from now on; the device keeps the first one.
  host.version = 2;
  const cdp = await context.newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  /** One finger from x, y; `hold` leaves it on the screen. */
  const pull = async (x, y, { down = 100, aside = 0, hold = false } = {}) => {
    await touch("touchStart", { x, y });
    for (let i = 1; i <= 8; i++) {
      await touch("touchMove", { x: x + (aside * i) / 8, y: y + (down * i) / 8 });
      await page.waitForTimeout(16);
    }
    if (!hold) await touch("touchEnd");
  };
  const version = () => page.evaluate(() => Number(document.documentElement.dataset.version));
  const ring = () => page.evaluate(() => { const box = document.querySelector(".pull-refresh"); return box.hidden ? null : box.dataset.state; });
  const refreshed = async (why) => {
    await page.waitForFunction(() => document.documentElement?.dataset.version === "2", null, { timeout: 10_000 }).catch(() => assert.fail(`${why}: not refreshed`));
    await page.waitForLoadState();
  };
  const stayed = async (why) => {
    await page.waitForTimeout(700);
    assert.deepEqual([await version(), await ring()], [1, null], `${why}: the screen stays`);
  };
  const close = async () => {
    assert.deepEqual(errors, [], "page errors");
    await context.close();
    server.closeAllConnections();
    server.close();
  };
  return { host, page, context, touch, pull, version, ring, refreshed, stayed, close };
}

const mapReady = (page) => page.waitForFunction(() => document.getElementById("site-map").dataset.state === "ready", null, { timeout: 20_000 });

const checks = [];
const check = (name, run) => checks.push({ name, run });

// --- What refreshes ---
for (const [url, y] of [["/", 300], ["/about/", 300], ["/fonts/", 300], ["/artists/ador/", 150], ["/fr/streetart/", 300], ["/map/", 120], ["/fr/map/", 120]]) {
  check(`refreshes ${url}`, async () => {
    const app = await open(url);
    await app.pull(195, y);
    await app.refreshed(url);
    await app.close();
  });
}

check("refreshes a photo's own page", async () => {
  const id = fs.readdirSync(path.join(DIST, "streetart"), { withFileTypes: true }).find((entry) => entry.isDirectory()).name;
  const app = await open(`/streetart/${id}/`);
  await app.pull(195, 300);
  await app.refreshed(id);
  await app.close();
});

check("80 px are enough", async () => {
  const app = await open("/streetart/");
  await app.pull(195, 300, { down: 80 });
  await app.refreshed("80 px");
  await app.close();
});

check("70 px are not, and the finger can come back up", async () => {
  const app = await open("/streetart/");
  await app.pull(195, 300, { down: 70 });
  await app.stayed("70 px");
  await app.pull(195, 300, { down: 100, hold: true });
  assert.equal(await app.ring(), "pull");
  await app.touch("touchMove", { x: 195, y: 320 });
  await app.touch("touchEnd");
  await app.stayed("back up");
  await app.close();
});

check("street art keeps its search and artist", async () => {
  const app = await open("/streetart/?q=nantes&artist=ador");
  const shown = () => app.page.evaluate(() => [location.search, document.getElementById("gallery-search").value, document.getElementById("filter-label").textContent, document.getElementById("gallery-count").textContent]);
  const before = await shown();
  await app.pull(195, 400);
  await app.refreshed("filtered");
  assert.deepEqual(await shown(), before);
  assert.equal(before[1], "nantes");
  await app.close();
});

check("the map keeps its filters", async () => {
  const app = await open("/map/?artist=ador", { map: true });
  await mapReady(app.page);
  const shown = () => app.page.evaluate(() => [location.search, document.getElementById("site-map").dataset.streetartPins, document.getElementById("site-map").dataset.filter]);
  const before = await shown();
  await app.pull(195, 100);
  await app.refreshed("filtered map");
  await mapReady(app.page);
  assert.deepEqual(await shown(), before);
  assert.equal(before[2], "on");
  await app.close();
});

check("a kept route survives", async () => {
  const app = await open("/");
  const text = await app.page.evaluate(() => {
    const works = ["a", "b", "c"].map((id) => ["streetart", id]);
    const kept = JSON.stringify({ works, step: 1, filters: { artist: null, q: null, show: null }, time: Date.now() });
    localStorage.setItem("route", kept);
    return kept;
  });
  await app.pull(195, 300);
  await app.refreshed("home");
  assert.equal(await app.page.evaluate(() => localStorage.getItem("route")), text);
  assert.equal(await app.page.locator("#continue-route").isVisible(), true);
  await app.close();
});

// --- What does not ---
check("other gestures leave the screen", async () => {
  const app = await open("/streetart/");
  await app.pull(100, 300, { down: 90, aside: 200 });
  await app.stayed("sideways");
  await app.pull(195, 10, { down: 200 });
  await app.stayed("from the status bar's strip");
  await app.touch("touchStart", { x: 150, y: 300 });
  await app.touch("touchStart", { x: 150, y: 300 }, { x: 250, y: 300 });
  for (let i = 1; i <= 8; i++) await app.touch("touchMove", { x: 150, y: 300 + i * 15 }, { x: 250, y: 300 + i * 15 });
  await app.touch("touchEnd");
  await app.stayed("two fingers");
  const field = await app.page.locator("#gallery-search").boundingBox();
  await app.pull(field.x + 60, field.y + 10);
  await app.stayed("from the search field");
  await app.page.evaluate(() => scrollTo(0, 60));
  await app.pull(195, 300, { down: 200 });
  await app.stayed("scrolled down");
  await app.page.evaluate(() => scrollTo(0, 0));
  await app.page.locator("#hamburger").click();
  await app.pull(300, 400);
  await app.stayed("menu open");
  await app.close();
});

check("a zoomed-in screen stays", async () => {
  const app = await open("/streetart/");
  const cdp = await app.context.newCDPSession(app.page);
  await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1.5 });
  await app.page.waitForFunction(() => visualViewport.scale > 1);
  await app.pull(195, 300);
  await app.stayed("zoomed in");
  await app.close();
});

check("a pull from an artist's map leaves the screen", async () => {
  const app = await open("/artists/ador/", { size: IPAD, map: true });
  const { y, height } = await app.page.locator("#artist-map").boundingBox();
  assert.ok(y + 30 < IPAD.height, "the map is on the first screen");
  await app.pull(417, y + Math.min(30, height / 2));
  await app.stayed("artist's map");
  await app.close();
});

check("a menu left open does not count once it is a row", async () => {
  const app = await open("/streetart/");
  await app.page.locator("#hamburger").click();
  await app.page.setViewportSize({ width: 844, height: 390 });
  await app.pull(422, 110); // the title: a pull from the search field below stays
  await app.refreshed("sideways phone");
  await app.close();
});

check("a photo open on a phone stays, one opened inside the page on an iPad refreshes", async () => {
  for (const [size, x, stays] of [[PHONE, 195, true], [IPAD, 417, false]]) {
    const app = await open("/streetart/", { size });
    await app.page.locator(".thumbnail").first().locator("> *").first().click();
    await app.page.waitForFunction(() => document.body.classList.contains("detail-open"));
    await app.page.waitForTimeout(700); // the page scrolls to the photo
    await app.page.evaluate(() => scrollTo(0, 0));
    await app.pull(x, 300);
    if (stays) await app.stayed("phone");
    else await app.refreshed("iPad");
    await app.close();
  }
});

check("a sheet stays open", async () => {
  const app = await open("/");
  await app.page.locator("#send-photos-open").click();
  await app.page.waitForFunction(() => document.querySelector(".pull-refresh").inert);
  await app.pull(195, 300);
  await app.stayed("Send photos");
  assert.equal(await app.page.locator(".send-photos").isVisible(), true);
  await app.close();
});

check("the map moves, and its card stays", async () => {
  const app = await open("/map/", { map: true });
  await mapReady(app.page);
  const center = () => app.page.evaluate(() => document.getElementById("site-map").dataset.center);
  const before = await center();
  await app.pull(195, 350);
  await app.stayed("on the map");
  await app.page.waitForFunction((before) => document.getElementById("site-map").dataset.center !== before, before, { timeout: 5000 });
  await app.page.evaluate(() => { document.querySelector(".route-card").hidden = false; });
  const card = await app.page.locator(".route-card").boundingBox();
  await app.pull(195, card.y + 10);
  await app.stayed("on the route card");
  await app.close();
});

// --- During the fetch (D10) ---
check("a touch or a key during the fetch cancels it", async () => {
  const app = await open("/streetart/");
  const { page, host } = app;
  const start = async () => {
    await app.pull(195, 330);
    await page.waitForFunction(() => document.querySelector(".pull-refresh").dataset.state === "fetch");
  };
  const later = async (why) => {
    await page.waitForTimeout(2200);
    await app.stayed(why);
  };
  host.delay = 2000;
  await start();
  await page.keyboard.press("Shift");
  await later("a key");
  await start();
  await page.locator(".thumbnail").first().locator("> *").first().tap();
  await later("a photo");
  assert.equal(await page.evaluate(() => document.body.classList.contains("detail-open")), true, "the photo opened");
  await page.locator(".detail.open .close-button").click();
  await page.evaluate(() => scrollTo(0, 0));
  await start();
  await start();
  await app.refreshed("a second pull");
  await start();
  await page.locator("#gallery-map-link").tap();
  await page.waitForURL(/\/map\//, { timeout: 5000 });
  await app.close();
});

check("a photo tapped while the new page is on its way stays open", async () => {
  const app = await open("/streetart/");
  const { page, host } = app;
  const asked = page.waitForRequest((request) => request.isNavigationRequest());
  // The fetch is answered at once, the reload is not.
  host.delays = [0, 2000];
  const photo = await page.locator(".thumbnail").first().locator("> *").first().boundingBox();
  await app.pull(195, 330);
  await asked;
  // Not Playwright's tap, which waits for the new page.
  await app.touch("touchStart", { x: photo.x + 50, y: photo.y + 50 });
  await app.touch("touchEnd");
  await page.waitForTimeout(2500);
  await app.stayed("photo");
  assert.equal(await page.evaluate(() => document.body.classList.contains("detail-open")), true);
  await app.close();
});

// --- Without the page (D5, D7) ---
for (const [locale, url, message] of [["en", "/streetart/", "No connection"], ["fr", "/fr/streetart/", "Pas de connexion"]]) {
  check(`${locale}: offline, then an error of the host`, async () => {
    const app = await open(url, { locale });
    const says = async (why) => {
      await app.page.waitForFunction(() => document.querySelector(".pull-refresh").dataset.state === "offline", null, { timeout: 5000 });
      assert.equal(await app.version(), 1, why);
      const box = app.page.locator(".pull-refresh");
      assert.deepEqual([(await box.textContent()).trim(), await box.getAttribute("role")], [message, "status"], why);
      const { x, width } = await box.boundingBox();
      const right = await app.page.evaluate(() => document.querySelector(".language-switcher").getBoundingClientRect().left);
      const left = await app.page.evaluate(() => document.getElementById("hamburger").getBoundingClientRect().right);
      assert.ok(x >= left && x + width <= right, `${why}: the message covers the header`);
    };
    const gone = () => app.page.waitForFunction(() => document.querySelector(".pull-refresh").hidden, null, { timeout: 6000 });
    await app.context.setOffline(true);
    await app.pull(195, 300);
    await says("offline");
    await app.page.waitForTimeout(2500);
    // Again: the first message's end does not cut the second one short.
    await app.pull(195, 300);
    await says("offline again");
    await app.page.waitForTimeout(3000);
    assert.equal(await app.ring(), "offline", "shown for 4 s");
    await gone();
    await app.context.setOffline(false);
    app.host.status = 503;
    await app.pull(195, 300);
    await says("503");
    app.host.status = 200;
    // A tap while the message shows does its own work only.
    await app.page.locator(".thumbnail").first().locator("> *").first().tap();
    await gone();
    await app.stayed("a tap during the message");
    assert.equal(await app.page.evaluate(() => document.body.classList.contains("detail-open")), true, "the photo opened");
    await app.page.locator(".detail.open .close-button").click();
    await app.page.evaluate(() => scrollTo(0, 0));
    await app.pull(195, 300);
    await app.refreshed("back");
    await app.close();
  });
}

check("a host too slow: the message after 10 s", async () => {
  const app = await open("/about/");
  app.host.delay = 20_000;
  await app.pull(195, 300);
  await app.page.waitForTimeout(8000);
  assert.equal(await app.ring(), "fetch");
  await app.page.waitForFunction(() => document.querySelector(".pull-refresh").dataset.state === "offline", null, { timeout: 5000 });
  await app.close();
});

// --- The ring (D6) ---
check("the ring hides no link of the header", async () => {
  for (const [width, height] of [[320, 568], [390, 664], [744, 1133], [768, 1024], [834, 1194], [1194, 834]]) {
    for (const url of ["/map/", "/fr/map/"]) {
      const app = await open(url, { size: { width, height } });
      await app.pull(width / 2, 90, { hold: true });
      const hit = await app.page.evaluate(() => {
        const box = document.querySelector(".pull-refresh").getBoundingClientRect();
        const covered = [...document.querySelectorAll("#hamburger, #menu a, .language-switcher a")].filter((link) => {
          const r = link.getBoundingClientRect();
          return getComputedStyle(link).visibility === "visible" && r.width > 0 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
        });
        return { width: Math.round(box.width), covered: covered.map((link) => link.textContent.trim() || link.id) };
      });
      assert.deepEqual(hit, { width: 40, covered: [] }, `${width} px, ${url}`);
      await app.touch("touchCancel");
      await app.stayed("cancelled by the system");
      await app.close();
    }
  }
});

check("nothing in a browser", async () => {
  const app = await open("/streetart/", { standalone: false });
  await app.pull(195, 300, { hold: true });
  assert.equal(await app.ring(), null);
  await app.touch("touchEnd");
  await app.stayed("browser");
  await app.close();
});

let failed = 0;
const queue = [...checks];
// Three at a time: they mostly wait.
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    try {
      await next.run();
      console.log(`ok   ${next.name}`);
    } catch (error) {
      failed++;
      console.error(`FAIL ${next.name}: ${error.message}`);
    }
  }
}));
await browser.close();
if (failed > 0) {
  console.error(`\ncheck-pull-refresh: ${failed} check(s) failed`);
  process.exit(1);
}
console.log("\ncheck-pull-refresh: all checks passed");
