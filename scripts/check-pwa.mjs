#!/usr/bin/env node
// Install the site as an app (docs/pwa-plan.md, PR 1), checked on dist/ after `npm run build`.
//
// Static checks:
//   - /manifest.webmanifest (English) and /fr/manifest.webmanifest (French): name and short_name
//     "Street Galleries" (D1, D12), id and start_url "/" and "/fr/" (D2), scope "/" (D7),
//     display "standalone" (D3), colours #303030 (D8), and the icons 192 and 512 px (any) and
//     512 px maskable (D5);
//   - every icon file (manifest icons, apple-touch-icon 180 px, tab icons 32 and 48 px) exists in
//     dist/ and its PNG pixel size equals the size it declares; the apple-touch-icon is opaque
//     (iOS fills transparency with black);
//   - on every HTML page of dist/: exactly one manifest link, the one of its <html lang>, the two
//     PNG tab icons, the apple-touch-icon, theme-color, apple-mobile-web-app-title, and no
//     favicon.svg (D6).
// Browser checks, in Chromium (the full build, channel "chromium", with a persistent profile: an
// incognito context reports "in-incognito"): on /, /fr/, /map/ and /fr/about/,
// Page.getInstallabilityErrors returns no error and Page.getAppManifest reports no manifest error.
//
// Usage: npm run build && node scripts/check-pwa.mjs
// CHROMIUM_PATH=<binary> uses another Chromium, as in smoke-i18n.mjs.

import { chromium } from "playwright";
import http from "node:http";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

const DIST = path.resolve("dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

let failures = 0;
function check(name, ok, detail = "") {
  if (ok) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

/** Width, height and whether the PNG can be transparent, from its IHDR and tRNS chunks. */
async function pngInfo(file) {
  const buf = await fs.readFile(file);
  if (buf.toString("ascii", 1, 4) !== "PNG") throw new Error(`${file} is not a PNG`);
  const colorType = buf[25];
  // Transparency is either an alpha channel (colour types 4 and 6) or a tRNS chunk.
  const alpha = colorType === 4 || colorType === 6 || buf.includes(Buffer.from("tRNS"));
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), alpha };
}

async function checkIcon(src, size, { opaque = false } = {}) {
  const file = path.join(DIST, src);
  const info = await pngInfo(file).catch((e) => ({ error: e.message }));
  check(`${src} exists`, !info.error, info.error);
  if (info.error) return;
  check(`${src} is ${size}x${size}`, info.width === size && info.height === size, `${info.width}x${info.height}`);
  if (opaque) check(`${src} is opaque`, !info.alpha, "has an alpha channel");
}

// --- manifests ---
const EXPECTED = { en: "/", fr: "/fr/" };
for (const [locale, start] of Object.entries(EXPECTED)) {
  const rel = `${start}manifest.webmanifest`;
  const m = JSON.parse(await fs.readFile(path.join(DIST, rel), "utf8"));
  check(`${rel}: name`, m.name === "Street Galleries" && m.short_name === "Street Galleries", `${m.name} / ${m.short_name}`);
  check(`${rel}: lang ${locale}`, m.lang === locale, m.lang);
  check(`${rel}: id and start_url ${start}`, m.id === start && m.start_url === start, `${m.id} / ${m.start_url}`);
  check(`${rel}: scope /`, m.scope === "/", m.scope);
  check(`${rel}: display standalone`, m.display === "standalone", m.display);
  check(`${rel}: colours #303030`, m.theme_color === "#303030" && m.background_color === "#303030");
  const icons = m.icons ?? [];
  const has = (size, purpose) => icons.some((i) => i.sizes === `${size}x${size}` && i.type === "image/png" && (i.purpose ?? "any") === purpose);
  check(`${rel}: icons 192 any, 512 any, 512 maskable`, has(192, "any") && has(512, "any") && has(512, "maskable"), JSON.stringify(icons));
  for (const i of icons) await checkIcon(i.src, Number(i.sizes.split("x")[0]));
}
await checkIcon("/apple-touch-icon.png", 180, { opaque: true });
await checkIcon("/favicon-32.png", 32);
await checkIcon("/favicon-48.png", 48);

// --- <head> of every page ---
async function htmlFiles(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await htmlFiles(p)));
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}
const pages = await htmlFiles(DIST);
const headProblems = [];
for (const file of pages) {
  const html = await fs.readFile(file, "utf8");
  const rel = "/" + path.relative(DIST, file);
  const lang = html.match(/<html lang="([^"]+)"/)?.[1];
  const manifests = [...html.matchAll(/<link rel="manifest" href="([^"]+)"/g)].map((m) => m[1]);
  const problems = [];
  if (!(lang in EXPECTED)) problems.push(`lang ${lang}`);
  else if (manifests.length !== 1 || manifests[0] !== `${EXPECTED[lang]}manifest.webmanifest`) problems.push(`manifest ${manifests.join(",") || "none"}`);
  for (const needle of [
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"',
    '<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png"',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png"',
    '<meta name="theme-color" content="#303030"',
    '<meta name="apple-mobile-web-app-title" content="Street Galleries"',
  ]) if (!html.includes(needle)) problems.push(`missing ${needle}`);
  if (html.includes("favicon.svg")) problems.push("refers to favicon.svg");
  if (problems.length) headProblems.push(`${rel}: ${problems.join("; ")}`);
}
check(`<head> of all ${pages.length} pages`, pages.length > 0 && headProblems.length === 0, headProblems.slice(0, 10).join("\n     "));

// --- installability, in Chromium ---
const server = http.createServer(async (req, res) => {
  try {
    let file = path.join(DIST, decodeURIComponent(new URL(req.url, "http://x").pathname));
    let stat = await fs.stat(file).catch(() => null);
    if (stat?.isDirectory()) {
      file = path.join(file, "index.html");
      stat = await fs.stat(file).catch(() => null);
    }
    if (!stat) return res.writeHead(404).end("not found");
    res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
    res.end(await fs.readFile(file));
  } catch {
    res.writeHead(500).end("error");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const profile = await fs.mkdtemp(path.join(os.tmpdir(), "check-pwa-"));
const context = await chromium.launchPersistentContext(
  profile,
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: "chromium" },
);
try {
  const page = await context.newPage();
  // Tiles and fonts from other hosts are not needed to judge installability.
  await page.route((url) => url.origin !== baseUrl, (route) => route.abort());
  const cdp = await context.newCDPSession(page);
  for (const url of ["/", "/fr/", "/map/", "/fr/about/"]) {
    await page.goto(baseUrl + url, { waitUntil: "load" });
    let errors = [];
    // The manifest is fetched after load: retry for up to 5 s while Chromium still says no-manifest.
    for (let i = 0; i < 10; i++) {
      errors = (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.map((e) => e.errorId);
      if (!errors.includes("no-manifest")) break;
      await page.waitForTimeout(500);
    }
    check(`${url}: installable`, errors.length === 0, errors.join(", "));
    const m = await cdp.send("Page.getAppManifest");
    check(`${url}: manifest parsed without error`, (m.errors ?? []).length === 0 && m.url === `${baseUrl}${url.startsWith("/fr/") ? "/fr" : ""}/manifest.webmanifest`, `${m.url} ${JSON.stringify(m.errors)}`);
  }
} finally {
  await context.close();
  server.close();
  await fs.rm(profile, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll PWA checks passed");
process.exit(failures ? 1 : 0);
