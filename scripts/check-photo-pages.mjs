#!/usr/bin/env node
// Photo pages (docs/photo-pages-plan.md, PR 3), checked on dist/ after `npm run build`.
//
// Static checks, on every photo page of both collections and both locales:
//   - one page per content file (src/content/streetarts/*.json, src/content/fonts/*.md),
//     at /streetart/<id>/, /fonts/<id>/ and their /fr/ copies;
//   - <html lang> of the locale, exactly one <h1>, no dialog, no previous/next/close controls;
//   - every wall link points to an existing photo page of the same locale;
//   - the hreflang alternates and the language switcher point to the same photo in the other locale;
//   - the gallery's panel is still a dialog (the page variant did not leak into it);
//   - link preview (PR 4, decisions 14 and 16): <title> = alt text + " · Galleries" / " · Galeries",
//     og:title, og:description, og:url = canonical = the page's absolute URL, twitter:card, and an
//     absolute og:image that is the largest file of the photo's own srcset (no extra image) and
//     exists in dist/.
//   - RSS feeds (PR 5, decision 17): /streetart/rss.xml and /fonts/rss.xml have one item per
//     content file, no "undefined", and each item links to its English photo page (which
//     exists) and is titled with that page's alt text; no two items share a link.
//   - Share button (docs/share-button-plan.md, PR 1): on every photo page and in every panel of
//     the four gallery pages, one button right after "See on the map", hidden until its script
//     runs, followed by a role="status" element, sharing the absolute URL of the photo's page in
//     the same locale (one per entry, each page in dist/).
// Browser checks, in Chromium, on one street-art photo with a wall and one fonts photo, both
// locales: the photo loads, and nothing scrolls horizontally at 390, 768, 1200 and 1440 px.
// Share button, both locales, with navigator.share and the clipboard stubbed (a headless browser
// has no system share menu): the menu gets { url } only; cancelling it shows nothing; without
// it, Enter and Space copy the link and show "Link copied" for 2 s, the gallery panel staying
// open on the same photo, with no horizontal scroll at the four widths; a refused copy says so.
// RSS button (share button plan, PR 2), on the four gallery pages: a hidden copy-only button
// for the feed's absolute URL, labelled "Copy the RSS feed link" / "Copier le lien du flux RSS",
// followed by a role="status" element; in Chromium it copies that
// URL, shows "RSS link copied" / "Lien RSS copié", opens no share menu and no alert(), with no
// horizontal scroll at 390 and 1440 px.
//
// Usage: node scripts/check-photo-pages.mjs   (CHROMIUM_PATH optional, as in the other checks)

import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".woff2": "font/woff2",
};

// Route folder -> content folder and extension (src/content.config.ts).
const COLLECTIONS = [
  { route: "streetart", dir: "src/content/streetarts", ext: ".json" },
  { route: "fonts", dir: "src/content/fonts", ext: ".md" },
];
const LOCALES = [
  { locale: "en", prefix: "" },
  { locale: "fr", prefix: "/fr" },
];
const WIDTHS = [390, 768, 1200, 1440];
// The site's origin, as configured (astro.config.mjs `site`).
const SITE = fs.readFileSync(path.join(ROOT, "astro.config.mjs"), "utf8").match(/site:\s*"([^"]+)"/)[1].replace(/\/+$/, "");
const SITE_NAME = { en: "Galleries", fr: "Galeries" };

let failures = 0;
const fail = (msg) => {
  failures++;
  if (failures <= 50) console.log(`FAIL ${msg}`);
};

const read = (urlPath) => {
  const file = path.join(DIST, urlPath, "index.html");
  return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
};
const count = (html, re) => (html.match(re) ?? []).length;
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const meta = (html, attr, name) => {
  const m = html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`));
  return m ? decode(m[1]) : null;
};
const otherPrefix = (prefix) => (prefix === "" ? "/fr" : "");
// Share button (share button plan, decisions 5, 10, 12): right after the map link, hidden,
// then its status. Returns the shared URLs in page order.
const SHARE_RE = /<a class="map-link"[^>]*>[\s\S]*?<\/a><button type="button" class="share-button" data-share-url="([^"]*)" hidden[^>]*>[\s\S]*?<\/button><span class="share-status link-status" role="status"/g;
const shareUrls = (html) => [...html.matchAll(SHARE_RE)].map((m) => decode(m[1]));

// --- Static checks on every page ---------------------------------------------

let pages = 0;
let wallLinks = 0;
let withWall = null; // a street-art id whose page has wall links, for the browser checks
for (const { route, dir, ext } of COLLECTIONS) {
  const ids = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length));
  if (ids.length === 0) fail(`${dir}: no entry found`);
  for (const id of ids) {
    for (const { locale, prefix } of LOCALES) {
      const url = `${prefix}/${route}/${id}/`;
      const html = read(url);
      if (html === null) {
        fail(`${url}: no page in dist/`);
        continue;
      }
      pages++;
      if (!html.includes(`<html lang="${locale}"`)) fail(`${url}: missing <html lang="${locale}">`);
      if (count(html, /<h1[\s>]/g) !== 1) fail(`${url}: ${count(html, /<h1[\s>]/g)} <h1>, expected 1`);
      if (html.includes('role="dialog"')) fail(`${url}: has role="dialog"`);
      if (/class="(controls|previous-button|next-button|close-button)"/.test(html)) fail(`${url}: has gallery controls`);

      // Link preview (PR 4).
      const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");
      const alt = decode(html.match(/<div class="detail-left"[\s\S]*?<img[^>]* alt="([^"]*)"/)?.[1] ?? "");
      if (!alt || title !== `${alt} · ${SITE_NAME[locale]}`) fail(`${url}: <title> is "${title}", expected the alt text "${alt}" + " · ${SITE_NAME[locale]}"`);
      if (meta(html, "property", "og:title") !== title) fail(`${url}: og:title differs from <title>`);
      if (!meta(html, "property", "og:description")) fail(`${url}: no og:description`);
      const absolute = `${SITE}${url}`;
      const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
      if (canonical !== absolute) fail(`${url}: canonical is ${canonical}, expected ${absolute}`);
      if (meta(html, "property", "og:url") !== absolute) fail(`${url}: og:url is ${meta(html, "property", "og:url")}, expected ${absolute}`);
      const shares = shareUrls(html);
      if (count(html, /class="map-link"/g) !== 1 || shares.length !== 1 || shares[0] !== absolute) {
        fail(`${url}: share buttons ${JSON.stringify(shares)}, expected one right after "See on the map", sharing ${absolute}`);
      }
      if (meta(html, "name", "twitter:card") !== "summary_large_image") fail(`${url}: twitter:card missing`);
      const ogImage = meta(html, "property", "og:image") ?? "";
      const srcset = html.match(/<div class="detail-left"[\s\S]*?<img[^>]* srcset="([^"]*)"/)?.[1] ?? "";
      const largest = srcset.split(",").map((s) => s.trim().split(" ")[0]).filter(Boolean).pop();
      if (!ogImage.startsWith(`${SITE}/`)) fail(`${url}: og:image "${ogImage}" is not an absolute URL on ${SITE}`);
      else if (ogImage.slice(SITE.length) !== largest) fail(`${url}: og:image ${ogImage} is not the photo's largest srcset file ${largest}`);
      else if (!fs.existsSync(path.join(DIST, decodeURIComponent(largest)))) fail(`${url}: og:image file ${largest} not in dist/`);

      const other = `${otherPrefix(prefix)}/${route}/${id}/`;
      const alternate = html.match(new RegExp(`<link rel="alternate" hreflang="${locale === "en" ? "fr" : "en"}" href="([^"]+)"`));
      if (!alternate || new URL(alternate[1]).pathname !== other) fail(`${url}: hreflang alternate is ${alternate?.[1]}, expected …${other}`);
      const switcher = html.match(/<a href="([^"]+)"[^>]*data-switch-locale/);
      if (!switcher || switcher[1] !== other) fail(`${url}: language switcher links to ${switcher?.[1]}, expected ${other}`);

      const links = [...html.matchAll(/<a[^>]*class="wall-(?:dot|button)[^"]*"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
      for (const href of links) {
        wallLinks++;
        if (!href.startsWith(`${prefix}/streetart/`)) fail(`${url}: wall link ${href} leaves the locale or the collection`);
        else if (read(href) === null) fail(`${url}: wall link ${href} has no page`);
      }
      if (links.length && route === "streetart" && withWall === null) withWall = id;
    }
  }
}

for (const { prefix } of LOCALES) {
  const gallery = read(`${prefix}/streetart/`);
  if (gallery === null) fail(`${prefix}/streetart/: no gallery page`);
  else if (!gallery.includes('role="dialog"')) fail(`${prefix}/streetart/: the gallery panel lost role="dialog"`);
}
if (wallLinks === 0) fail("no wall link on any photo page");
let galleryShares = 0;
for (const { route, dir, ext } of COLLECTIONS) {
  const ids = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length));
  for (const { prefix } of LOCALES) {
    const url = `${prefix}/${route}/`;
    const html = read(url);
    if (html === null) continue; // reported above for street art; fonts: by smoke-i18n
    const shares = shareUrls(html);
    galleryShares += shares.length;
    const maps = count(html, /class="map-link"/g);
    if (shares.length !== maps || maps !== ids.length) fail(`${url}: ${shares.length} share buttons after ${maps} map links, expected ${ids.length} of each`);
    const expected = new Set(ids.map((id) => `${SITE}${prefix}/${route}/${id}/`));
    const missing = [...expected].filter((u) => !shares.includes(u));
    if (missing.length) fail(`${url}: no share button for ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""}`);
    const feed = `${SITE}/${route}/rss.xml`;
    const rss = html.match(/<button type="button" class="rss-button" data-copy-url="([^"]*)" data-copied-key="heading.rss.copied" hidden[^>]*>[\s\S]*?<\/button><span class="link-status" role="status"/);
    if (!rss || decode(rss[1]) !== feed) fail(`${url}: RSS button copies ${rss ? decode(rss[1]) : "nothing"}, expected a hidden button copying ${feed}, then its status`);
    // Its accessible name: the button holds only an icon.
    const rssLabel = { en: "Copy the RSS feed link", fr: "Copier le lien du flux RSS" }[prefix ? "fr" : "en"];
    const label = rss?.[0].match(/aria-label="([^"]*)"/)?.[1];
    if (rss && (label === undefined ? undefined : decode(label)) !== rssLabel) fail(`${url}: RSS button label ${JSON.stringify(label)}, expected "${rssLabel}"`);
    for (const share of shares) {
      if (!expected.has(share)) fail(`${url}: share button for ${share}, not a photo of this gallery and locale`);
      else if (read(share.slice(SITE.length)) === null) fail(`${url}: share button for ${share}, which has no page`);
    }
  }
}
console.log(`static: ${pages} photo pages, ${wallLinks} wall links, ${galleryShares} gallery share buttons checked`);

let feedItems = 0;
for (const { route, dir, ext } of COLLECTIONS) {
  const feedUrl = `/${route}/rss.xml`;
  const feedFile = path.join(DIST, route, "rss.xml");
  if (!fs.existsSync(feedFile)) {
    fail(`${feedUrl}: not in dist/`);
    continue;
  }
  const xml = fs.readFileSync(feedFile, "utf8");
  if (xml.includes("undefined")) fail(`${feedUrl}: contains "undefined"`);
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const expected = fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith(ext)).length;
  if (items.length !== expected) fail(`${feedUrl}: ${items.length} items, expected ${expected} (one per content file)`);
  const seen = new Set();
  for (const item of items) {
    feedItems++;
    const link = decode(item.match(/<link>([^<]*)<\/link>/)?.[1] ?? "");
    const title = decode(item.match(/<title>([^<]*)<\/title>/)?.[1] ?? "");
    if (seen.has(link)) fail(`${feedUrl}: two items link to ${link}`);
    seen.add(link);
    const urlPath = link.startsWith(`${SITE}/`) ? link.slice(SITE.length) : null;
    if (!urlPath || !new RegExp(`^/${route}/[^/]+/$`).test(urlPath)) {
      fail(`${feedUrl}: item link "${link}" is not a ${SITE}/${route}/<id>/ photo page`);
      continue;
    }
    const html = read(urlPath);
    if (html === null) {
      fail(`${feedUrl}: item link ${link} has no page`);
      continue;
    }
    const alt = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? "").replace(` · ${SITE_NAME.en}`, "");
    if (title !== alt) fail(`${feedUrl}: item title "${title}" differs from its page's alt text "${alt}"`);
  }
}
console.log(`static: ${feedItems} RSS items checked`);

// --- Browser checks: no horizontal scroll -------------------------------------

function serve() {
  const server = http.createServer((req, res) => {
    let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!fs.existsSync(file)) {
      res.writeHead(404).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` })));
}

const fontId = fs.readdirSync(path.join(ROOT, "src/content/fonts")).find((f) => f.endsWith(".md"))?.slice(0, -3);
const samples = [withWall && `/streetart/${withWall}/`, fontId && `/fonts/${fontId}/`].filter(Boolean);
const { server, baseUrl } = await serve();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  for (const sample of samples) {
    for (const { prefix } of LOCALES) {
      for (const width of WIDTHS) {
        const page = await browser.newPage({ viewport: { width, height: 900 } });
        // Third-party font stylesheet: not needed for layout checks.
        await page.route((u) => !u.href.startsWith(baseUrl), (r) => r.abort());
        const url = `${prefix}${sample}`;
        await page.goto(baseUrl + url, { waitUntil: "load" });
        const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        if (scrollWidth > innerWidth) fail(`${url} at ${width}px: scrolls horizontally (${scrollWidth} > ${innerWidth})`);
        // The photo is shown, loaded and decoded (not only present in the markup).
        const img = page.locator(".detail.page .detail-left img");
        if (!(await img.isVisible())) fail(`${url} at ${width}px: photo not visible`);
        else {
          const natural = await img.evaluate((i) => i.decode().then(() => i.naturalWidth, () => 0));
          if (!natural) fail(`${url} at ${width}px: photo did not load`);
        }
        await page.close();
      }
    }
  }
  console.log(`browser: ${samples.length * LOCALES.length * WIDTHS.length} page loads (${samples.join(", ")})`);

  // --- Share button ---------------------------------------------------------
  const SHARE_TEXT = { en: { copied: "Link copied", failed: "Couldn't copy the link" }, fr: { copied: "Lien copié", failed: "Impossible de copier le lien" } };
  // navigator.share stub: records what it got; rejects with AbortError when asked to (a cancel).
  const stubShare = (mode) => {
    if (mode === "none") {
      Object.defineProperty(Navigator.prototype, "share", { configurable: true, value: undefined });
      return;
    }
    Object.defineProperty(Navigator.prototype, "share", {
      configurable: true,
      value(data) {
        window.__shared = data;
        return mode === "cancel" ? Promise.reject(new DOMException("cancelled", "AbortError")) : Promise.resolve();
      },
    });
  };
  const refuseClipboard = () => Object.defineProperty(Navigator.prototype, "clipboard", {
    configurable: true,
    get: () => ({ writeText: () => Promise.reject(new DOMException("refused", "NotAllowedError")) }),
  });
  const openPage = async (url, { width = 390, share = "share", clipboard = "allow" } = {}) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
    await context.addInitScript(stubShare, share);
    if (clipboard === "refuse") await context.addInitScript(refuseClipboard);
    const page = await context.newPage();
    await page.route((u) => !u.href.startsWith(baseUrl), (r) => r.abort());
    await page.goto(baseUrl + url, { waitUntil: "load" });
    return { context, page };
  };
  const statusText = (status) => status.evaluate((el) => el.textContent);
  let shareRuns = 0;

  for (const { locale, prefix } of LOCALES) {
    const text = SHARE_TEXT[locale];
    // Photo page: the share menu gets the link only, and nothing is shown.
    const pageUrl = `${prefix}/fonts/${fontId}/`;
    const absolute = `${SITE}${pageUrl}`;
    {
      const { context, page } = await openPage(pageUrl);
      const button = page.locator(".detail.page .share-button");
      await button.waitFor({ state: "visible" });
      await button.click();
      const shared = await page.evaluate(() => window.__shared);
      if (JSON.stringify(shared) !== JSON.stringify({ url: absolute })) fail(`${pageUrl}: navigator.share got ${JSON.stringify(shared)}, expected ${JSON.stringify({ url: absolute })}`);
      if (await statusText(page.locator(".detail.page .share-status"))) fail(`${pageUrl}: a status is shown after sharing`);
      await context.close();
      shareRuns++;
    }
    // Cancelling the share menu shows nothing and copies nothing.
    {
      const { context, page } = await openPage(pageUrl, { share: "cancel" });
      await page.locator(".detail.page .share-button").click();
      await page.waitForTimeout(300);
      if (await statusText(page.locator(".detail.page .share-status"))) fail(`${pageUrl}: a status is shown after cancelling the share menu`);
      if ((await page.evaluate(() => navigator.clipboard.readText())) === absolute) fail(`${pageUrl}: the link was copied after cancelling the share menu`);
      await context.close();
      shareRuns++;
    }
    // A refused copy says so.
    {
      const { context, page } = await openPage(pageUrl, { share: "none", clipboard: "refuse" });
      await page.locator(".detail.page .share-button").click();
      const status = page.locator(".detail.page .share-status");
      await page.waitForFunction((el) => el.textContent !== "", await status.elementHandle(), { timeout: 2000 }).catch(() => {});
      if ((await statusText(status)) !== text.failed) fail(`${pageUrl}: refused copy shows "${await statusText(status)}", expected "${text.failed}"`);
      await context.close();
      shareRuns++;
    }
    // Gallery panel, no share menu: the keyboard copies the link, the panel stays on the same
    // photo, the status shows then clears, and nothing scrolls horizontally.
    for (const width of WIDTHS) {
      const galleryUrl = `${prefix}/streetart/`;
      const { context, page } = await openPage(galleryUrl, { width, share: "none" });
      await page.locator(".item .thumbnail-image").first().click();
      const panel = page.locator(".detail.open");
      await panel.waitFor();
      const index = await panel.getAttribute("data-index");
      const button = panel.locator(".share-button");
      const status = panel.locator(".share-status");
      const expected = await button.getAttribute("data-share-url");
      // Controls plan, decisions 9, 11, 12: "See on the map" is the panel's one
      // filled button (map pin kept); "Share" is an outlined 44 px pill with
      // the three-connected-dots icon (3 circles), 18 px.
      if (width === WIDTHS[0]) {
        const looks = await panel.evaluate((el) => {
          const share = el.querySelector(".share-button");
          const map = el.querySelector(".map-link");
          const cs = getComputedStyle(share);
          const icon = share.querySelector("svg");
          return {
            share: { border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`, bg: cs.backgroundColor, height: Math.round(share.getBoundingClientRect().height), radius: cs.borderTopLeftRadius, circles: icon.querySelectorAll("circle").length, icon: Math.round(icon.getBoundingClientRect().width) },
            map: { bg: getComputedStyle(map).backgroundColor, pin: map.querySelectorAll("svg circle").length },
            filled: Array.from(el.querySelectorAll("a, button")).filter((b) => b.offsetParent && getComputedStyle(b).backgroundColor === "rgb(255, 255, 255)" && !b.classList.contains("tag")).length,
          };
        });
        const where = `${galleryUrl} panel ${index}`;
        if (looks.share.border !== "1px solid rgb(255, 255, 255)") fail(`${where}: Share border is "${looks.share.border}", expected 1px solid white`);
        if (looks.share.bg !== "rgba(0, 0, 0, 0)") fail(`${where}: Share background is ${looks.share.bg}, expected none (outlined)`);
        if (looks.share.height !== 44 || looks.share.radius !== "22px") fail(`${where}: Share is ${looks.share.height} px high with ${looks.share.radius} corners, expected 44 px and 22px`);
        if (looks.share.circles !== 3 || looks.share.icon !== 18) fail(`${where}: Share icon has ${looks.share.circles} circles at ${looks.share.icon} px, expected 3 at 18 px`);
        if (looks.map.bg !== "rgb(255, 255, 255)") fail(`${where}: See on the map background is ${looks.map.bg}, expected white (filled)`);
        if (looks.map.pin !== 1) fail(`${where}: See on the map icon changed (expected the map pin)`);
        if (looks.filled !== 1) fail(`${where}: ${looks.filled} filled buttons in the panel, expected 1`);
      }
      await button.focus();
      for (const key of width === WIDTHS[0] ? ["Enter", "Space"] : ["Enter"]) {
        await page.evaluate(() => navigator.clipboard.writeText(""));
        await page.keyboard.press(key);
        await page.waitForFunction((el) => el.textContent !== "", await status.elementHandle(), { timeout: 2000 }).catch(() => {});
        const where = `${galleryUrl} panel ${index} at ${width}px, ${key}`;
        if ((await statusText(status)) !== text.copied) fail(`${where}: status "${await statusText(status)}", expected "${text.copied}"`);
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        if (copied !== expected) fail(`${where}: clipboard "${copied}", expected ${expected}`);
        if ((await page.locator(".detail.open").getAttribute("data-index")) !== index) fail(`${where}: the panel closed or changed photo`);
      }
      const [docScroll, docWidth, paneScroll, paneWidth] = await panel.evaluate((el) => [document.documentElement.scrollWidth, window.innerWidth, el.scrollWidth, el.clientWidth]);
      if (docScroll > docWidth || paneScroll > paneWidth) fail(`${galleryUrl} panel at ${width}px with the status shown: scrolls horizontally (page ${docScroll} > ${docWidth} or panel ${paneScroll} > ${paneWidth})`);
      if (width === WIDTHS[0]) {
        await page.waitForTimeout(2300);
        if (await statusText(status)) fail(`${galleryUrl} panel at ${width}px: status still shown after 2 s`);
      }
      await context.close();
      shareRuns++;
    }
  }
  // RSS button: copy only, no share menu, no alert().
  const RSS_TEXT = { en: "RSS link copied", fr: "Lien RSS copié" };
  for (const { locale, prefix } of LOCALES) {
    for (const { route } of COLLECTIONS) {
      for (const width of [WIDTHS[0], WIDTHS[WIDTHS.length - 1]]) {
        const url = `${prefix}/${route}/`;
        const where = `${url} RSS button at ${width}px`;
        const { context, page } = await openPage(url, { width });
        page.on("dialog", (dialog) => { fail(`${where}: opened a ${dialog.type()} dialog`); void dialog.dismiss(); });
        const button = page.locator(".rss-button");
        await button.waitFor({ state: "visible", timeout: 5000 }).catch(() => fail(`${where}: RSS button not visible`));
        await button.click({ timeout: 5000 }).catch(() => {});
        const rssStatus = () => page.evaluate(() => document.querySelector('.rss .link-status[role="status"]')?.textContent ?? null);
        await page.waitForFunction(() => document.querySelector(".rss .link-status")?.textContent, null, { timeout: 2000 }).catch(() => {});
        const shown = await rssStatus();
        if (shown !== RSS_TEXT[locale]) fail(`${where}: status ${JSON.stringify(shown)}, expected "${RSS_TEXT[locale]}"`);
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        if (copied !== `${SITE}/${route}/rss.xml`) fail(`${where}: clipboard "${copied}", expected ${SITE}/${route}/rss.xml`);
        if (await page.evaluate(() => window.__shared !== undefined)) fail(`${where}: opened the share menu`);
        const [scrollWidth, innerWidth] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
        if (scrollWidth > innerWidth) fail(`${where}, status shown: scrolls horizontally (${scrollWidth} > ${innerWidth})`);
        await context.close();
        shareRuns++;
      }
    }
  }
  console.log(`browser: ${shareRuns} share and RSS button runs`);
} finally {
  await browser.close();
  server.close();
}

if (failures) {
  console.log(`${failures} check(s) failed`);
  process.exitCode = 1;
} else {
  console.log("check-photo-pages: all checks passed");
}
