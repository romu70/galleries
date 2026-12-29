#!/usr/bin/env node
// Checks of "Send photos" on the home page (docs/visitor-upload-plan.md, PR 1),
// on dist/ served on loopback, in Chromium, in both locales:
// - at each size, the conditions and the button are in view, nothing scrolls
//   sideways, targets are 44 px high; the whole modal shows from 375 x 667;
//   where the tips do not fit, they scroll by wheel, finger and keys; the screen
//   behind stays where it was;
// - the link goes to the file request, in a new page, and the modal is still
//   open in the first one;
// - each way to close leaves the focus and the history as they were; "forward"
//   and a reload do not leave an empty step;
// - the button shows beside "Continue your route"; without JavaScript, a line
//   replaces it.
// Dropbox is not contacted: its page is replaced by an empty one.
//
// Usage: npm run build && node scripts/check-send-photos.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const SIZES = [
  { width: 390, height: 800 },
  { width: 375, height: 667 },
  { width: 375, height: 553 },
  { width: 800, height: 375, scrolls: true },
  { width: 820, height: 1180 },
  { width: 1440, height: 900 },
];
const LOCALES = [
  { locale: "en", url: "", contact: "To send photos, contact me on GitHub." },
  { locale: "fr", url: "fr/", contact: "Pour envoyer des photos, contactez-moi sur GitHub." },
];
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2" };

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("dist/index.html not found: run `npm run build` first.");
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
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});

async function open({ locale, url }, { width, height }, options = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale, reducedMotion: "reduce", ...options });
  const outside = [];
  await context.route((target) => !target.href.startsWith(baseUrl), (route) => {
    const target = route.request().url();
    if (!target.startsWith("https://www.dropbox.com/")) return route.abort();
    outside.push(target);
    return route.fulfill({ contentType: "text/html", body: "<title>file request</title>" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // A step before the home page, so that "back" has somewhere to go.
  await page.goto(`${baseUrl}${url}about/`);
  await page.goto(baseUrl + url, { waitUntil: "load" });
  const close = async () => {
    assert.deepEqual(errors, [], "page errors");
    await context.close();
  };
  return { context, page, outside, close };
}

const state = (page) =>
  page.evaluate(() => ({
    open: !document.querySelector(".send-photos").hidden,
    marked: Boolean(history.state?.sheet),
    inert: document.getElementById("content").inert && document.getElementById("header").inert,
    focus: document.activeElement.id || document.activeElement.className,
    url: location.href,
  }));
const until = (page, open) =>
  page.waitForFunction((open) => document.querySelector(".send-photos").hidden !== open && Boolean(history.state?.sheet) === open, open, { timeout: 5000 });
const openModal = async (page) => {
  await page.locator("#send-photos-open").click();
  await until(page, true);
};
const scrolled = (page) => page.evaluate(() => [document.querySelector(".send-photos-tips").scrollTop, scrollY]);

const failures = [];
async function check(name, run) {
  try {
    await run();
    console.log(`ok   ${name}`);
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}: ${error.message}`);
  }
}

for (const where of LOCALES) {
  for (const size of SIZES) {
    await check(`${where.locale}: ${size.width} x ${size.height}`, async () => {
      const { context, page, close } = await open(where, size, { hasTouch: true });
      const button = await page.locator("#send-photos-open").boundingBox();
      assert.ok(button.height >= 44, `button ${button.height} px`);
      const icon = await page.locator("#send-photos-open svg").boundingBox();
      assert.deepEqual([icon.width, icon.height], [18, 18], "the button's icon");
      await openModal(page);
      const now = await page.evaluate(() => {
        const box = (selector) => {
          const { top, bottom, left, right, height } = document.querySelector(selector).getBoundingClientRect();
          return { top, bottom, left, right, height };
        };
        const tips = document.querySelector(".send-photos-tips");
        return { panel: box(".send-photos-panel"), bottom: box(".send-photos-bottom"), close: box(".send-photos-close"), choose: box(".send-photos-choose"), hidden: tips.scrollHeight - tips.clientHeight, wide: document.documentElement.scrollWidth, inside: tips.scrollWidth - tips.clientWidth };
      });
      const { width, height } = size;
      for (const part of ["panel", "bottom", "close", "choose"]) {
        const { top, bottom, left, right } = now[part];
        assert.ok(top >= 0 && bottom <= height && left >= 0 && right <= width, `${part} in view: ${JSON.stringify(now[part])}`);
      }
      assert.ok(now.close.height >= 44 && now.choose.height >= 44, "targets of 44 px");
      assert.ok(now.wide <= width && now.inside <= 0, "sideways scroll");
      if (height >= 667) assert.equal(now.hidden, 0, "the whole modal shows");
      if (size.scrolls) assert.ok(now.hidden > 0, "this size no longer checks the scroll of the tips");

      // By wheel, then by finger, well past the end of the tips; on the tips,
      // then on the conditions, which do not scroll.
      const { x, y, width: w, height: h } = await page.locator(".send-photos-tips").boundingBox();
      const low = await page.locator(".send-photos-bottom p").first().boundingBox();
      const cdp = await context.newCDPSession(page);
      const by = {
        wheel: async (px, py) => {
          await page.mouse.move(px, py);
          for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 200);
        },
        finger: async (px, py) => {
          const touch = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
          for (let turn = 0; turn < 2; turn++) {
            await touch("touchStart", [{ x: px, y: py }]);
            for (let i = 1; i <= 10; i++) {
              await touch("touchMove", [{ x: px, y: py - i * 15 }]);
              await page.waitForTimeout(16);
            }
            await touch("touchEnd", []);
          }
        },
      };
      const behind = await page.evaluate(() => scrollY);
      for (const [way, scroll] of Object.entries(by)) {
        await page.evaluate(() => { document.querySelector(".send-photos-tips").scrollTop = 0; });
        await scroll(low.x + 20, low.y + low.height / 2);
        await page.waitForTimeout(200);
        assert.deepEqual(await scrolled(page), [0, behind], `${way}, on the conditions`);
        await scroll(x + w / 2, y + h / 2);
        await page.waitForTimeout(300);
        const [tips, screen] = await scrolled(page);
        assert.ok(Math.abs(tips - now.hidden) <= 1, `${way}: the tips scrolled by ${tips} of ${now.hidden} px`);
        assert.equal(screen, behind, `${way}: the screen behind moved`);
      }
      // By keys: nothing from "Close", the tips once they have the focus.
      await page.evaluate(() => { document.querySelector(".send-photos-tips").scrollTop = 0; });
      for (const [part, expected] of [[".send-photos-close", 0], [".send-photos-tips", now.hidden]]) {
        await page.locator(part).focus();
        for (const key of ["ArrowDown", "PageDown", "End"]) await page.keyboard.press(key);
        await page.waitForTimeout(300);
        const [tips, screen] = await scrolled(page);
        assert.ok(Math.abs(tips - expected) <= 1, `keys on ${part}: the tips scrolled by ${tips} of ${expected} px`);
        assert.equal(screen, behind, `keys on ${part}: the screen behind moved`);
      }
      await close();
    });
  }

  await check(`${where.locale}: the link to the file request`, async () => {
    const { context, page, outside, close } = await open(where, SIZES[0]);
    await openModal(page);
    const [request] = await Promise.all([context.waitForEvent("page"), page.locator(".send-photos-choose").click()]);
    await request.waitForLoadState();
    assert.match(request.url(), /^https:\/\/www\.dropbox\.com\/request\/\w+$/);
    assert.deepEqual(outside, [request.url()]);
    assert.equal(await request.evaluate(() => window.opener), null);
    const now = await state(page);
    assert.deepEqual([now.open, now.marked, now.url], [true, true, baseUrl + where.url]);
    await close();
  });

  await check(`${where.locale}: the ways to close`, async () => {
    const { page, close } = await open(where, SIZES[0]);
    const url = page.url();
    const length = await page.evaluate(() => history.length);
    const middle = async (selector) => {
      const { x, y, width, height } = await page.locator(selector).boundingBox();
      return [x + width / 2, y + height / 2];
    };
    const doubleTap = async ([x, y]) => {
      await page.mouse.click(x, y);
      await page.waitForTimeout(150);
      await page.mouse.click(x, y);
    };
    const language = await middle("[data-switch-locale]");
    const ways = {
      Close: () => page.locator(".send-photos-close").click(),
      "a double tap on Close": async () => doubleTap(await middle(".send-photos-close")),
      // On the header's link to the other language, under the modal.
      "a double tap above": () => doubleTap(language),
      Escape: () => page.keyboard.press("Escape"),
      "Escape repeated": () => page.evaluate(() => [1, 2, 3].forEach(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })))),
      "a tap above": () => page.mouse.click(200, 20),
      Back: () => page.goBack(),
    };
    for (const [way, leave] of Object.entries(ways)) {
      await openModal(page);
      let now = await state(page);
      assert.deepEqual([now.inert, now.focus, now.url], [true, "send-photos-close", url], way);
      await leave();
      await until(page, false);
      await page.waitForTimeout(500); // a second step back would show by now, and taps count again
      now = await state(page);
      assert.deepEqual([now.open, now.inert, now.focus, now.url], [false, false, "send-photos-open", url], way);
      assert.equal(await page.evaluate(() => history.length), length + 1, way);
    }
    // A tap in the panel, or a drag from it to the outside, does not close.
    await openModal(page);
    await page.locator(".send-photos-tips p").click();
    await page.mouse.move(...(await middle(".send-photos-tips p")));
    await page.mouse.down();
    await page.mouse.move(200, 20);
    await page.mouse.up();
    await page.waitForTimeout(300);
    assert.equal((await state(page)).open, true, "a drag that started in the panel");

    // A reload with the modal open, and "forward", leave no empty step.
    for (const [when, go] of [["reload", () => page.reload()], ["forward", () => page.evaluate(() => history.forward())]]) {
      await go();
      await page.waitForTimeout(500);
      await until(page, false);
      const now = await state(page);
      assert.deepEqual([now.open, now.inert, now.url], [false, false, url], when);
    }
    await page.goBack();
    assert.equal(page.url(), `${baseUrl}${where.url}about/`, "one more back leaves the home page");
    await close();
  });

  await check(`${where.locale}: with a route kept`, async () => {
    const { page, close } = await open(where, SIZES[0]);
    // As saved-route.mjs keeps it; the works do not matter here.
    await page.evaluate(() => {
      const works = ["a", "b", "c"].map((id) => ["streetart", id]);
      localStorage.setItem("route", JSON.stringify({ works, step: 0, filters: { artist: null, q: null, show: null }, time: Date.now() }));
    });
    await page.reload();
    const send = await page.locator("#send-photos-open").boundingBox();
    const go = await page.locator("#continue-route a").boundingBox();
    assert.ok(send.y + send.height + 8 <= go.y, "one under the other");
    await openModal(page);
    await page.locator(".send-photos-close").click();
    await until(page, false);
    await page.waitForTimeout(500); // taps count again
    await page.locator("#continue-route a").click();
    await page.waitForURL(`${baseUrl}${where.url}map/`);
    await close();
  });

  await check(`${where.locale}: without JavaScript`, async () => {
    const { page, close } = await open(where, SIZES[0], { javaScriptEnabled: false });
    assert.equal(await page.locator("#send-photos-open").isVisible(), false);
    assert.equal(await page.locator(".send-photos").isVisible(), false);
    assert.equal(await page.locator("#send-photos-contact").textContent(), where.contact);
    assert.equal(await page.locator("#send-photos-contact").isVisible(), true);
    await close();
  });
}

await browser.close();
server.close();
if (failures.length > 0) {
  console.error(`\ncheck-send-photos: ${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\ncheck-send-photos: all checks passed");
