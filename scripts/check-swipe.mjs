#!/usr/bin/env node
// Checks of the swipe between photos (docs/swipe-plan.md, PR 1), on dist/
// served on loopback, in Chromium, as the app installed on an iPhone or iPad
// (`navigator.standalone`), with touch events:
// - 60 px to the left open the next photo, to the right the previous one, from
//   anywhere on the open photo, following the filters, in both galleries;
// - the picture follows the finger and nothing gets wider than the screen;
// - every other gesture of section 1 of the plan leaves the photo as it was,
//   and scrolling, zooming and pull down to refresh still work;
// - the buttons and the arrow keys work as before.
// What Chromium cannot tell (the feel, the system's back swipe): on a real device.
//
// Usage: npm run build && node scripts/check-swipe.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".woff2": "font/woff2" };
const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const PHONE = { width: 390, height: 664 };
const IPAD = { width: 834, height: 1194 };

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("dist/index.html not found: run `npm run build` first.");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(DIST)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) return res.writeHead(404).end("Not found");
  fs.createReadStream(file).pipe(res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" }));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
});

/** A gallery with the photo at `position` of its visible ones open. */
async function open(url, { size = PHONE, position = 5, reducedMotion = "no-preference" } = {}) {
  const context = await browser.newContext({ viewport: size, userAgent: IPHONE_UA, hasTouch: true, isMobile: true, reducedMotion });
  await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  const page = await context.newPage();
  const errors = [];
  let loads = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("load", () => loads++);
  await page.goto(baseUrl + url, { waitUntil: "load" });
  /** The photos of the grid, by index, as filtered. */
  const visible = await page.evaluate(() => [...document.querySelectorAll(".item")].filter((item) => item.style.display !== "none").map((item) => Number(item.dataset.index)));
  const current = () => page.evaluate(() => { const panel = document.querySelector(".detail.open"); return panel ? Number(panel.dataset.index) : null; });
  const show = async (at) => {
    await page.evaluate((index) => document.querySelector(`.thumbnail[data-index="${index}"]`).children[0].click(), visible[at]);
    await page.waitForTimeout(size === IPAD ? 900 : 100); // an iPad's page scrolls to it
    assert.equal(await current(), visible[at]);
  };
  await show(position);
  const cdp = await context.newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  /** One finger along `path`, as moves from x, y; `hold` leaves it on the screen. */
  const drag = async (x, y, path, { hold = false } = {}) => {
    await touch("touchStart", { x, y });
    for (const [dx, dy] of path) {
      await touch("touchMove", { x: x + dx, y: y + dy });
      await page.waitForTimeout(12);
    }
    if (!hold) await touch("touchEnd");
  };
  const line = (dx, dy = 0) => Array.from({ length: 10 }, (_, i) => [(dx * (i + 1)) / 10, (dy * (i + 1)) / 10]);
  const swipe = (dx, dy = 0, { x = 195, y = 250, hold } = {}) => drag(x, y, line(dx, dy), { hold });
  /** The photo now open, by its place in the grid, once it has stopped moving. */
  const at = async (expected, why) => {
    await page.waitForTimeout(450); // a click after a swipe is ignored for 400 ms
    assert.equal(await current(), expected === null ? null : visible[expected], why);
    const left = await page.evaluate(() => [document.querySelectorAll(".detail.sliding").length, [...document.querySelectorAll(".detail-left img")].filter((img) => img.style.transform || img.getAnimations().length).length]);
    assert.deepEqual(left, [0, 0], `${why}: a picture is left out of place`);
  };
  const offset = async () => {
    await page.waitForTimeout(100); // the last move is handled
    return page.evaluate(() => new DOMMatrix(getComputedStyle(document.querySelector(".detail.open .detail-left img")).transform).e);
  };
  const close = async () => {
    assert.deepEqual(errors, [], "page errors");
    await context.close();
  };
  return { page, cdp, visible, current, show, touch, drag, swipe, at, offset, loads: () => loads, close };
}

/** Opens an upright photo with a wall's history: its screen scrolls on a phone. */
async function showTall({ page, visible, show }) {
  const position = await page.evaluate((visible) => visible.findIndex((index, i) => {
    const panel = document.querySelector(`.detail[data-index="${index}"]`);
    const img = panel.querySelector("img");
    return i > 0 && panel.querySelector(".wall") && Number(img.getAttribute("height")) > Number(img.getAttribute("width"));
  }), visible);
  await page.locator(".detail.open .close-button").click();
  await show(position);
  return position;
}

const checks = [];
const check = (name, run) => checks.push({ name, run });

// --- What changes the photo ---
for (const url of ["/streetart/", "/fonts/", "/fr/streetart/", "/fr/fonts/", "/streetart/?artist=ador", "/streetart/?q=nantes"]) {
  check(`next and previous on ${url}`, async () => {
    const app = await open(url, { position: 1 });
    if (url.includes("?")) assert.ok(app.visible.length < (await app.page.locator(".item").count()), "the filter hides photos");
    await app.swipe(-150);
    await app.at(2, "left");
    await app.swipe(150);
    await app.at(1, "right");
    await app.swipe(-70);
    await app.at(2, "70 px");
    await app.close();
  });
}

check("on an iPad", async () => {
  const app = await open("/streetart/", { size: IPAD });
  const box = await app.page.locator(".detail.open .detail-left").boundingBox();
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await app.swipe(-150, 0, from);
  await app.page.waitForTimeout(700);
  await app.at(6, "left");
  await app.close();
});

check("from a button, a link and the wall's dates, which do not react", async () => {
  const app = await open("/streetart/");
  const { page } = app;
  const position = await page.evaluate((visible) => visible.findIndex((index, i) => i > 0 && i < visible.length - 1 && document.querySelector(`.detail[data-index="${index}"] .wall-button:not(:disabled)`)), app.visible);
  await page.locator(".detail.open .close-button").click();
  let popups = 0;
  page.on("popup", () => popups++);
  for (const target of [".share-button", ".map-link", ".wall-button:not(:disabled)", ".detail-left img"]) {
    await app.show(position);
    const element = page.locator(`.detail.open ${target}`).first();
    await element.scrollIntoViewIfNeeded();
    const box = await element.boundingBox();
    const x = Math.min(330, box.x + box.width / 2);
    const side = x > 150 ? -1 : 1;
    await app.swipe(side * 100, 0, { x, y: Math.max(box.y, 0) + 15 });
    await app.at(position - side, target);
    await page.locator(".detail.open .close-button").click();
  }
  assert.equal(popups, 0, "nothing opened");
  await app.close();
});

check("a real tap right after a swipe counts", async () => {
  const app = await open("/fonts/");
  await app.swipe(-150);
  // Synthetic: Chromium sends no click for a tap this close to a fast swipe.
  await app.page.evaluate(() => {
    const button = document.querySelector(".detail.open .next-button");
    const touch = new Touch({ identifier: 1, target: button, clientX: 90, clientY: 400 });
    button.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch], changedTouches: [touch] }));
    button.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [touch] }));
    button.click();
  });
  await app.at(7, "swipe, then the button");
  await app.close();
});

check("a click that follows a swipe is ignored", async () => {
  const app = await open("/streetart/");
  await app.swipe(-150);
  // Chromium sends none by itself; another browser could.
  assert.equal(await app.page.evaluate(() => document.querySelector(".detail.open .detail-left a").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))), false);
  await app.at(6, "click");
  await app.close();
});

// --- The movement (D4, D6) ---
check("the picture follows the finger, inside its box", async () => {
  for (const [size, y] of [[PHONE, 250], [IPAD, 600]]) {
    const app = await open("/streetart/", { size });
    const wide = () => app.page.evaluate(() => { const panel = document.querySelector(".detail.open"); return [document.documentElement.scrollWidth, panel.scrollWidth - panel.clientWidth]; });
    const before = await wide();
    await app.swipe(150, 0, { y, hold: true });
    assert.ok(Math.abs((await app.offset()) - 150) <= 2, `follows: ${await app.offset()} px`);
    assert.deepEqual(await wide(), before, "wider than the screen");
    const covers = await app.page.evaluate(() => {
      const box = document.querySelector(".detail.open .detail-left");
      return getComputedStyle(box).overflowX === "hidden";
    });
    assert.ok(covers, "clipped to its box");
    await app.touch("touchCancel");
    await app.at(5, "cancelled by the system");
    await app.close();
  }
});

check("nothing else moves on a tall photo", async () => {
  const app = await open("/streetart/");
  const { page } = app;
  const place = () => page.evaluate(() => {
    const panel = document.querySelector(".detail.open");
    return [panel.querySelector(".detail-left").offsetHeight, panel.querySelector(".title").offsetTop, Math.round(panel.scrollTop)];
  });
  const position = await showTall(app);
  await page.evaluate(() => { document.querySelector(".detail.open").scrollTop = 150; });
  const before = await place();
  assert.equal(before[2], 150, "the photo scrolls");
  await app.swipe(-50, 0, { hold: true });
  assert.notEqual(await app.offset(), 0);
  assert.deepEqual(await place(), before, "during the swipe");
  await app.touch("touchEnd");
  await app.at(position, "50 px");
  assert.deepEqual(await place(), before, "after it");
  await app.close();
});

check("first and last photos stay, and move less", async () => {
  const app = await open("/fonts/", { position: 0 });
  await app.swipe(150, 0, { hold: true });
  assert.ok(Math.abs((await app.offset()) - 50) <= 2, `a third: ${await app.offset()} px`);
  await app.touch("touchEnd");
  await app.at(0, "first");
  await app.page.locator(".detail.open .close-button").click();
  const last = app.visible.length - 1;
  await app.show(last);
  await app.swipe(-150);
  await app.at(last, "last");
  await app.close();
});

check("no movement with reduced motion", async () => {
  const app = await open("/streetart/", { reducedMotion: "reduce" });
  await app.swipe(-150, 0, { hold: true });
  assert.equal(await app.offset(), 0);
  await app.touch("touchEnd");
  assert.equal(await app.page.evaluate(() => document.querySelector(".detail.open .detail-left img").getAnimations().length), 0);
  await app.at(6, "reduced motion");
  await app.close();
});

check("several fast swipes", async () => {
  const app = await open("/streetart/");
  for (let i = 0; i < 4; i++) await app.swipe(-100);
  await app.at(9, "four");
  await app.close();
});

check("a photo opens at its top", async () => {
  const app = await open("/streetart/");
  const position = await showTall(app);
  const top = () => app.page.evaluate(() => document.querySelector(".detail.open").scrollTop);
  // One finger still scrolls the photo's screen.
  await app.swipe(0, -200, { y: 400 });
  await app.at(position, "scrolled");
  assert.ok((await top()) > 100, `scrolls: ${await top()} px`);
  await app.swipe(-150);
  await app.at(position + 1, "next");
  await app.swipe(150);
  await app.at(position, "back");
  assert.equal(await top(), 0);
  await app.close();
});

// --- What does not change it (D5) ---
check("other gestures leave the photo", async () => {
  const app = await open("/streetart/");
  await app.swipe(-50);
  await app.at(5, "50 px");
  await app.drag(300, 250, [[-50, 0], [-120, 0], [-60, 0], [-20, 0]]);
  await app.at(5, "the finger comes back");
  await app.swipe(-80, 150);
  await app.at(5, "mostly down");
  await app.swipe(150, 0, { x: 10 });
  await app.at(5, "from the left edge");
  await app.swipe(-150, 0, { x: PHONE.width - 10 });
  await app.at(5, "from the right edge");
  await app.touch("touchStart", { x: 250, y: 250 });
  await app.touch("touchMove", { x: 200, y: 250 });
  await app.touch("touchStart", { x: 200, y: 250 }, { x: 300, y: 400 });
  for (let i = 1; i <= 8; i++) await app.touch("touchMove", { x: 200 - i * 15, y: 250 }, { x: 300 - i * 15, y: 400 });
  await app.touch("touchEnd");
  await app.at(5, "two fingers");
  await app.close();
});

check("a text selection leaves the photo", async () => {
  const app = await open("/streetart/");
  await app.page.evaluate(() => getSelection().selectAllChildren(document.querySelector(".detail.open .title")));
  await app.swipe(-150);
  await app.at(5, "selection");
  // One left in a closed photo does not count.
  await app.page.locator(".detail.open .next-button").click();
  await app.page.evaluate(() => getSelection().selectAllChildren(document.querySelector(".detail:not(.open) .title")));
  await app.swipe(-150);
  await app.at(7, "selection in a closed photo");
  await app.close();
});

check("zoomed in, one finger moves the view", async () => {
  const app = await open("/streetart/");
  await app.cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
  await app.page.waitForFunction(() => document.documentElement.classList.contains("zoomed-in"));
  const left = () => app.page.evaluate(() => visualViewport.offsetLeft);
  const before = await left();
  await app.swipe(-150);
  await app.at(5, "zoomed in");
  assert.ok((await left()) > before + 20, `the view moves: ${before} to ${await left()} px`);
  await app.cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
  await app.page.waitForFunction(() => !document.documentElement.classList.contains("zoomed-in"));
  await app.swipe(-150);
  await app.at(6, "zoomed out again");
  await app.close();
});

check("Escape in the middle of a swipe closes the photo", async () => {
  const app = await open("/streetart/");
  await app.swipe(-100, 0, { hold: true });
  await app.page.keyboard.press("Escape");
  await app.touch("touchEnd");
  await app.at(null, "closed");
  await app.show(5);
  assert.equal(await app.offset(), 0, "back in place");
  await app.close();
});

// --- With pull down to refresh, on an iPad (PullRefresh.astro) ---
check("one gesture never changes the photo and refreshes", async () => {
  const paths = {
    // As synthetic events: Chromium holds back the first moves of a real touch.
    "sideways, then down": { path: [[-9, 5], [-20, 25], [-70, 100]], photo: 5, loads: 2 },
    "sideways and down": { path: [[-15, 5], [-80, 50], [-150, 100]], photo: 6, loads: 1 },
    "down, then sideways": { path: [[0, 20], [-20, 60], [-150, 100]], photo: 5, loads: 1 },
    "down": { path: [[0, 20], [-5, 60], [-10, 100]], photo: 5, loads: 2 },
  };
  for (const [why, { path, photo, loads }] of Object.entries(paths)) {
    const app = await open("/streetart/", { size: IPAD, position: 5 });
    await app.page.evaluate(() => scrollTo(0, 0));
    await app.page.waitForTimeout(100);
    const target = app.visible[photo];
    const opened = await app.page.evaluate((path) => {
      const target = document.querySelector(".detail.open .detail-left img");
      const send = (type, x, y) => {
        const touch = new Touch({ identifier: 1, target, clientX: x, clientY: y });
        target.dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === "touchend" ? [] : [touch], changedTouches: [touch] }));
      };
      send("touchstart", 400, 300);
      for (const [dx, dy] of path) send("touchmove", 400 + dx, 300 + dy);
      send("touchend", 400, 300);
      return Number(document.querySelector(".detail.open").dataset.index);
    }, path);
    assert.equal(opened, target, `${why}: photo`);
    await app.page.waitForTimeout(1000);
    assert.equal(app.loads(), loads, `${why}: refresh`);
    await app.close();
  }
});

check("the buttons and the arrow keys", async () => {
  const app = await open("/streetart/", { position: 1 });
  const { page } = app;
  await page.locator(".detail.open .next-button").click();
  await app.at(2, "next");
  await page.keyboard.press("ArrowLeft");
  await app.at(1, "left arrow");
  await page.locator(".detail.open .previous-button").click();
  await app.at(0, "previous");
  assert.equal(await page.locator(".detail.open .previous-button").isDisabled(), true);
  await page.keyboard.press("ArrowLeft");
  await app.at(0, "left arrow on the first");
  await page.keyboard.press("ArrowRight");
  await app.at(1, "right arrow");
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
server.close();
if (failed) {
  console.error(`${failed} of ${checks.length} checks failed.`);
  process.exit(1);
}
console.log(`All ${checks.length} checks passed.`);
