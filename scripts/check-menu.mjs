#!/usr/bin/env node
// Checks of the menu on phones (Header, Hamburger, Menu), on dist/ served on
// loopback, in Chromium, in both locales:
// - closed, it takes no focus and covers nothing but its button; open, every
//   link has a visible name and icon, is 44 px high or more and can be reached,
//   also on a phone held sideways; the page's own link is the only one marked;
// - the button, the shade, Escape, leaving by Tab and going back all close it,
//   and the page behind does not scroll; with a photo open, Escape closes the
//   menu only;
// - from 768 px it is a row: no button, no shade, names or icons, not both; printed too.
//
// Usage: npm run build && node scripts/check-menu.mjs
// (CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs)

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { chromium } from "playwright";

const DIST = path.join(process.cwd(), "dist");
const PHONES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 667, height: 330 },
];
const LOCALES = [
  { locale: "en", url: "", names: ["Home", "Street Art", "Fonts", "Map", "About", "GitHub"] },
  { locale: "fr", url: "fr/", names: ["Accueil", "Street Art", "Typo", "Carte", "À propos", "GitHub"] },
];
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".woff2": "font/woff2" };

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.error("dist/index.html not found: run `npm run build` first.");
  process.exit(1);
}
const photo = fs.readdirSync(path.join(DIST, "streetart"), { withFileTypes: true }).find((entry) => entry.isDirectory()).name;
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

async function open(url, viewport, options = {}) {
  const context = await browser.newContext({ viewport, ...options });
  await context.route((target) => !target.href.startsWith(baseUrl), (route) => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(baseUrl + url, { waitUntil: "load" });
  const close = async () => {
    assert.deepEqual(errors, [], "page errors");
    await context.close();
  };
  return { page, close };
}

const button = (page) => page.locator("#hamburger");
const links = (page) =>
  page.locator("#menu a").evaluateAll((all) => all.map((a) => {
    const shown = (element) => {
      const r = element.getBoundingClientRect();
      return getComputedStyle(element).visibility === "visible" && r.width > 1 && r.height > 1;
    };
    return { name: a.textContent.trim(), nameShown: shown(a.querySelector("span")), icon: shown(a.querySelector("svg")), height: a.getBoundingClientRect().height, current: a.getAttribute("aria-current") };
  }));
async function assertOpen(page, expected, why) {
  const state = await page.evaluate(() => [
    document.getElementById("menu").classList.contains("expanded"),
    document.getElementById("hamburger").getAttribute("aria-expanded") === "true",
    getComputedStyle(document.getElementById("menu")).visibility === "visible",
    getComputedStyle(document.getElementById("menu-shade")).display !== "none",
  ]);
  assert.deepEqual(state, Array(4).fill(expected), why);
}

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

for (const { locale, url, names } of LOCALES) {
  for (const size of PHONES) {
    await check(`${locale}: ${size.width} x ${size.height}`, async () => {
      const { page, close } = await open(`${url}about/`, size);
      await assertOpen(page, false, "at first");
      const box = await button(page).boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, `button ${box.width} x ${box.height}`);
      const header = await page.locator("#header").boundingBox();
      assert.ok(header.width <= 48 && header.height <= 48, `closed, the header covers ${header.width} x ${header.height}`);

      await button(page).click();
      await assertOpen(page, true, "after a tap");
      const all = await links(page);
      assert.deepEqual(all.map((link) => link.name), names);
      assert.ok(all.every((link) => link.nameShown && link.icon && link.height >= 44), JSON.stringify(all));
      for (const link of await page.locator("#menu a").all()) {
        await link.scrollIntoViewIfNeeded();
        await link.click({ trial: true });
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "scrolls sideways");
      await button(page).click();
      await assertOpen(page, false, "after a second tap");
      await close();
    });
  }

  await check(`${locale}: the page's own link is marked`, async () => {
    for (const [where, index, value] of [["", 0, "page"], ["streetart/", 1, "page"], [`streetart/${photo}/`, 1, "true"], ["fonts/", 2, "page"], ["map/", 3, "page"], ["about/", 4, "page"], ["artists/ador/", -1]]) {
      const { page, close } = await open(url + where, PHONES[1]);
      const marks = (await links(page)).map((link) => link.current);
      assert.deepEqual(marks, names.map((_, i) => (i === index ? value : null)), where);
      await close();
    }
  });
}

await check("ways to close", async () => {
  const { page, close } = await open("streetart/", PHONES[1]);
  await button(page).click();
  await page.mouse.click(370, 700);
  await assertOpen(page, false, "a tap on the shade");
  assert.equal(await page.evaluate(() => document.body.classList.contains("detail-open")), false, "the tap opened a photo");

  await button(page).click();
  await page.keyboard.press("Escape");
  await assertOpen(page, false, "Escape");
  assert.equal(await page.evaluate(() => document.activeElement.id), "hamburger", "focus after Escape");

  await page.keyboard.press("Enter");
  await assertOpen(page, true, "Enter on the button");
  for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
  await assertOpen(page, true, "Tab, on the last link");
  await page.keyboard.press("Tab");
  await assertOpen(page, false, "Tab, past the last link");
  await close();
});

await check("the page behind stays", async () => {
  const { page, close } = await open("streetart/", PHONES[1]);
  await button(page).click();
  await page.mouse.move(370, 600);
  await page.mouse.wheel(0, 500);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => scrollY), 0, "menu open");
  await button(page).click();
  await page.mouse.move(370, 600);
  await page.mouse.wheel(0, 500);
  await page.waitForFunction(() => scrollY > 0, null, { timeout: 5000 });
  await close();
});

await check("with a photo open, Escape closes the menu only", async () => {
  const { page, close } = await open("streetart/", PHONES[1]);
  const photoOpen = () => page.evaluate(() => document.body.classList.contains("detail-open"));
  await page.locator(".thumbnail").nth(6).click();
  await page.waitForFunction(() => document.body.classList.contains("detail-open"));
  await button(page).click();
  const shown = () => page.evaluate(() => document.querySelector(".detail.open").id || location.href);
  const before = await shown();
  await page.keyboard.press("ArrowRight");
  assert.equal(await shown(), before, "an arrow changed the photo");
  await page.keyboard.press("Escape");
  await assertOpen(page, false, "first Escape");
  assert.equal(await photoOpen(), true, "first Escape closed the photo");
  await page.keyboard.press("Escape");
  assert.equal(await photoOpen(), false, "second Escape");
  await close();
});

await check("closed when the page is left", async () => {
  const { page, close } = await open("about/", PHONES[1]);
  await button(page).click();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
  await assertOpen(page, false, "pagehide");
  await close();
});

await check("a row from 768 px", async () => {
  const { page, close } = await open("streetart/", PHONES[1]);
  await button(page).click();
  await page.setViewportSize({ width: 768, height: 1024 });
  assert.equal(await button(page).isVisible(), false, "button");
  assert.equal(await page.locator("#menu-shade").isVisible(), false, "shade");
  const all = await links(page);
  assert.deepEqual(all.map((link) => [link.icon, link.nameShown]), [[true, false], [false, true], [false, true], [false, true], [false, true], [true, false]]);
  await page.mouse.move(400, 600);
  await page.mouse.wheel(0, 500);
  await page.waitForFunction(() => scrollY > 0, null, { timeout: 5000 });
  await page.setViewportSize(PHONES[1]);
  await assertOpen(page, false, "turned back");
  await close();
});

await check("printed, the header stays small", async () => {
  for (const width of [700, 1200]) {
    const { page, close } = await open("about/", { width, height: 900 });
    await page.emulateMedia({ media: "print" });
    const { height } = await page.locator("#header").boundingBox();
    assert.ok(height <= 80, `${width} px: ${height} px high`);
    assert.ok(await page.locator("#menu svg").evaluateAll((all) => all.every((svg) => svg.getBoundingClientRect().height <= 22)), `${width} px: icons`);
    await close();
  }
});

await browser.close();
server.close();
if (failures.length) {
  console.error(`${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("Menu: all checks passed.");
