#!/usr/bin/env node
// Gallery search checks (docs/search-plan.md, PR 5, PR 6): the criteria
// marked [PR 4], [PR 5] and [PR 6] in section 1, on the street-art gallery in both locales,
// and no toolbar on the fonts gallery. Also the gallery's "See on the map"
// link (docs/map-phase2-plan.md, PR 4). Runs in Chromium against dist/ served
// on loopback.
//
// Expected counts come from the content files through the rules of plan D5
// and D19, written out again here (not imported from src/lib/gallery-search.mjs)
// so a bug in the page's module cannot make its own test pass.
//
// Usage: npm run build && node scripts/check-search.mjs
// Needs Chromium: `npx playwright install chromium` (CI does it);
// CHROMIUM_PATH=<binary> uses another one.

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
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
};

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

// --- Expected results, from the content files --------------------------------

const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const COUNTRY_NAMES = { France: ["France"], Italia: ["Italy", "Italie"], España: ["Spain", "Espagne"] };

const artistFiles = fs
  .readdirSync(path.join(ROOT, "src/content/artists"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, "src/content/artists", f), "utf8")))
  .filter((a) => a.visible ?? true);

const entries = fs
  .readdirSync(path.join(ROOT, "src/content/streetarts"))
  .filter((f) => f.endsWith(".json"))
  .map((f) => {
    const e = JSON.parse(fs.readFileSync(path.join(ROOT, "src/content/streetarts", f), "utf8"));
    const artists = e.tag.split("+").map((a) => a.trim());
    const [city, country] = e.place.split(", ");
    const words = [city, country, ...(COUNTRY_NAMES[country] ?? []), String(new Date(e.pubDate).getUTCFullYear())];
    for (const a of artists) {
      if (fold(a) === "unknown") {
        words.push("unknown", "inconnu");
        continue;
      }
      words.push(a);
      const file = artistFiles.find((f) => [f.name, ...(f.aliases ?? [])].map(fold).includes(fold(a)));
      if (file) words.push(file.name, ...(file.aliases ?? []));
    }
    return { artists: artists.map(fold), city, year: new Date(e.pubDate).getUTCFullYear(), text: words.map(fold), id: f.replace(/\.json$/, ""), positioned: /mlat=-?[\d.]+&mlon=-?[\d.]+/.test(e.geo ?? "") };
  });
// Photos the map cannot place (no coordinates in `geo`): in the gallery, not on the map.
const UNPOSITIONED = new Set(entries.filter((e) => !e.positioned).map((e) => e.id));

const TOTAL = entries.length;
// A tag with no artist file, for the "chip of an artist without a page" checks.
// Picked from the data, not hardcoded: artist-bio PRs keep giving pages to
// tags, which broke a fixed choice ("Shino"). Plain letters, one spelling on
// every photo; most photos first, then alphabetical. null when none is left.
const NO_PAGE_TAG = (() => {
  const keys = new Set(
    fs.readdirSync(path.join(ROOT, "src/content/artists"))
      .filter((f) => f.endsWith(".json"))
      .flatMap((f) => {
        const a = JSON.parse(fs.readFileSync(path.join(ROOT, "src/content/artists", f), "utf8"));
        return [a.name, ...(a.aliases ?? [])].map(fold);
      }),
  );
  const byKey = new Map();
  for (const f of fs.readdirSync(path.join(ROOT, "src/content/streetarts")).filter((f) => f.endsWith(".json"))) {
    const e = JSON.parse(fs.readFileSync(path.join(ROOT, "src/content/streetarts", f), "utf8"));
    for (const t of new Set(e.tag.split("+").map((a) => a.trim()))) {
      const rec = byKey.get(fold(t)) ?? { spellings: new Set(), count: 0 };
      rec.spellings.add(t);
      rec.count += 1;
      byKey.set(fold(t), rec);
    }
  }
  const candidates = [...byKey.entries()]
    .filter(([key, rec]) => key !== "unknown" && !keys.has(key) && rec.spellings.size === 1)
    .map(([, rec]) => ({ tag: [...rec.spellings][0], count: rec.count }))
    .filter(({ tag }) => /^[A-Za-z]+$/.test(tag));
  candidates.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  return candidates[0]?.tag ?? null;
})();

// Every word of the query is a substring of one of the photo's values (D5).
const expected = (query) => entries.filter((e) => fold(query).split(" ").filter(Boolean).every((w) => e.text.some((v) => v.includes(w)))).length;

// --- Checks ------------------------------------------------------------------

const failures = [];
function check(name, cond, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures.push(name);
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const STRINGS = {
  en: { map: "See on the map", placeholder: "Artist, city, country or year", one: "photo", other: "photos", zero: "photos", empty: "No photos match.", clearAll: "Clear filters", cleared: "Filters cleared to show this photo." },
  fr: { map: "Voir sur la carte", placeholder: "Artiste, ville, pays ou année", one: "photo", other: "photos", zero: "photo", empty: "Aucune photo ne correspond.", clearAll: "Effacer les filtres", cleared: "Filtres effacés pour afficher cette photo." },
};
const countLabel = (locale, n) => `${n} ${n === 0 ? STRINGS[locale].zero : n === 1 ? STRINGS[locale].one : STRINGS[locale].other}`;

const visibleCount = (page) => page.locator(".item").evaluateAll((els) => els.filter((e) => e.style.display !== "none").length);
const visibleIdx = (page) => page.locator(".item").evaluateAll((els) => els.filter((e) => e.style.display !== "none").map((e) => Number(e.dataset.index)));
const openIdx = (page) => page.evaluate(() => Number(document.querySelector(".detail.open")?.dataset.index ?? -1));
const countText = (page) => page.locator("#gallery-count").textContent();

// Types like a visitor and waits for the 100 ms debounce.
async function search(page, query) {
  await page.fill("#gallery-search", "");
  await page.locator("#gallery-search").pressSequentially(query, { delay: 20 });
  await page.waitForTimeout(250);
}

async function galleryChecks(browser, baseUrl, locale) {
  const prefix = locale === "fr" ? "/fr" : "";
  const url = `${baseUrl}${prefix}/streetart/`;
  const S = STRINGS[locale];
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const L = (name) => `${locale} ${name}`;
  try {
    await page.goto(url);

    // [PR 5] Toolbar between the heading and the grid; one field, nothing else.
    const order = await page.evaluate(() => {
      const h1 = document.querySelector("h1").getBoundingClientRect();
      const bar = document.querySelector(".search-bar").getBoundingClientRect();
      const grid = document.querySelector("#items-grid").getBoundingClientRect();
      return h1.bottom <= bar.top && bar.bottom <= grid.top;
    });
    check(L("toolbar between the heading and the grid"), order);
    const controls = await page.locator(".search-bar").evaluate((bar) => ({
      inputs: bar.querySelectorAll("input").length,
      selects: bar.querySelectorAll("select").length,
    }));
    check(L("toolbar has one field and no select"), controls.inputs === 1 && controls.selects === 0, JSON.stringify(controls));
    check(L("placeholder"), (await page.getAttribute("#gallery-search", "placeholder")) === S.placeholder);

    // Controls plan, decisions 6 and 10: a filled input, no visible border
    // at rest, 8 px corners, a 2 px white outline on focus.
    const rest = await page.locator("#gallery-search").evaluate((e) => {
      const cs = getComputedStyle(e);
      return { border: cs.borderTopColor, width: cs.borderTopWidth, bg: cs.backgroundColor, radius: cs.borderTopLeftRadius };
    });
    check(L("field has no visible border at rest"), rest.border === "rgba(0, 0, 0, 0)" || rest.width === "0px", JSON.stringify(rest));
    check(L("field is filled"), rest.bg !== "rgb(48, 48, 48)" && rest.bg !== "rgba(0, 0, 0, 0)", rest.bg);
    check(L("field has 8 px corners"), rest.radius === "8px", rest.radius);
    await page.focus("#gallery-search");
    const focused = await page.locator("#gallery-search").evaluate((e) => {
      const cs = getComputedStyle(e);
      return { style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor };
    });
    check(L("field shows a 2 px white outline on focus"), focused.style === "solid" && focused.width === "2px" && focused.color === "rgb(255, 255, 255)", JSON.stringify(focused));
    await page.locator("#gallery-search").evaluate((e) => e.blur());
    check(L(`count at load "${countLabel(locale, TOTAL)}"`), (await countText(page)) === countLabel(locale, TOTAL), await countText(page));

    // [PR 5] Case and accents ignored; matches as you type.
    const reze = expected("reze");
    for (const q of ["rezé", "Reze", "REZÉ"]) {
      await search(page, q);
      const n = await visibleCount(page);
      check(L(`"${q}" shows ${reze} photos`), n === reze && reze > 0, `${n}`);
    }
    const places = await page.locator(".item").evaluateAll((els) => els.filter((e) => e.style.display !== "none").map((e) => e.querySelector(".location a").textContent));
    check(L(`"REZÉ": every photo shown is in Rezé`), places.every((p) => p.startsWith("Rezé,")), places.find((p) => !p.startsWith("Rezé,")));
    // Partial word, while typing.
    await page.fill("#gallery-search", "");
    await page.locator("#gallery-search").pressSequentially("nap", { delay: 20 });
    await page.waitForTimeout(250);
    check(L(`"nap" narrows as you type (${expected("nap")})`), (await visibleCount(page)) === expected("nap"));

    // [PR 5] Country in either language, on either locale.
    const italian = entries.filter((e) => e.text.includes("italia")).length;
    for (const q of ["italie", "italy", "italia"]) {
      await search(page, q);
      check(L(`"${q}" finds the ${italian} Italian photos`), (await visibleCount(page)) === italian && italian > 0, `${await visibleCount(page)}`);
    }

    // [PR 5] Several words: AND.
    await search(page, "nantes 2025");
    const nantes2025 = entries.filter((e) => e.city === "Nantes" && e.year === 2025).length;
    check(L(`"nantes 2025" shows the ${nantes2025} photos of Nantes in 2025`), (await visibleCount(page)) === nantes2025 && nantes2025 === expected("nantes 2025"), `${await visibleCount(page)}`);
    await search(page, "ador nantes");
    const adorNantes = entries.filter((e) => e.artists.includes("ador") && e.city === "Nantes").length;
    check(L(`"ador nantes" shows Ador's ${adorNantes} photos in Nantes`), (await visibleCount(page)) === adorNantes && adorNantes > 0, `${await visibleCount(page)}`);
    await search(page, "shok");
    const withShok = await page.locator(".item").evaluateAll((els) =>
      els.filter((e) => e.style.display !== "none").some((e) => {
        const tags = [...e.querySelectorAll(".thumbnail .tag")].map((t) => t.dataset.tag);
        return tags.includes("Ador") && tags.includes("Shok");
      }),
    );
    check(L(`"shok" finds the photo tagged "Ador + Shok"`), withShok);

    // [PR 5] Count: singular, plural, zero; empty state and "Clear filters".
    await search(page, "zaragoza");
    check(L(`"zaragoza": "${countLabel(locale, 1)}"`), (await countText(page)) === countLabel(locale, 1), await countText(page));
    await search(page, "zzzz");
    check(L(`"zzzz": "${countLabel(locale, 0)}"`), (await countText(page)) === countLabel(locale, 0), await countText(page));
    check(L("empty state shown"), await page.locator("#gallery-empty").isVisible());
    check(L("empty state text"), (await page.locator("#gallery-empty p").textContent()) === S.empty);
    const clearAll = page.locator("#gallery-clear-all");
    check(L("Clear filters button"), (await clearAll.textContent()) === S.clearAll);
    await clearAll.click();
    check(L("Clear filters: every photo back, field empty, empty state gone"),
      (await visibleCount(page)) === TOTAL && (await page.inputValue("#gallery-search")) === "" && (await page.locator("#gallery-empty").isHidden()));

    // [PR 5] Screen readers: the live region waits for typing to pause 1 s.
    await page.fill("#gallery-search", "");
    await page.waitForTimeout(1300);
    await page.locator("#gallery-search").pressSequentially("napoli", { delay: 30 });
    await page.waitForTimeout(400);
    const early = (await page.locator("#gallery-count-live").textContent()) ?? "";
    await page.waitForTimeout(1000);
    const late = (await page.locator("#gallery-count-live").textContent()) ?? "";
    const want = countLabel(locale, expected("napoli"));
    check(L("live region silent while typing"), early !== want, JSON.stringify(early));
    check(L(`live region says "${want}" after the pause`), late === want, JSON.stringify(late));

    // [PR 5] The field's ✕ clears it.
    await page.locator("#gallery-search-clear").click();
    check(L("field ✕ clears the search"), (await page.inputValue("#gallery-search")) === "" && (await visibleCount(page)) === TOTAL);

    // [PR 4] A chip filters through the same state; the bar's ✕ keeps the text.
    await search(page, "nantes");
    const chip = page.locator('.item:not([style*="none"]) .thumbnail .tag[data-tag="Ador"]').first();
    await chip.click();
    const nantesAdor = entries.filter((e) => e.text.some((v) => v.includes("nantes")) && e.artists.includes("ador")).length;
    check(L(`"nantes" + Ador chip shows ${nantesAdor}`), (await visibleCount(page)) === nantesAdor, `${await visibleCount(page)}`);
    check(L("filter bar shows Ador"), (await page.locator("#filter-label").textContent()) === "Ador" && (await page.locator("#filter-indicator").isVisible()));
    check(L("count follows the chip"), (await countText(page)) === countLabel(locale, nantesAdor), await countText(page));
    await page.locator("#filter-clear").click();
    check(L("bar ✕ removes the artist, keeps the search"), (await page.inputValue("#gallery-search")) === "nantes" && (await visibleCount(page)) === expected("nantes"));

    // [PR 4] Arrow keys and previous/next skip hidden photos.
    await search(page, "napoli");
    const vis = await visibleIdx(page);
    await page.locator(`.item[data-index="${vis[0]}"] .thumbnail-image`).click();
    await page.locator(".detail.open").waitFor();
    await page.keyboard.press("ArrowRight");
    check(L("ArrowRight goes to the next photo shown"), (await openIdx(page)) === vis[1], `${await openIdx(page)} vs ${vis[1]}`);
    await page.locator(".detail.open .next-button").click();
    check(L("next button goes to the next photo shown"), (await openIdx(page)) === vis[2], `${await openIdx(page)} vs ${vis[2]}`);
    await page.locator(".detail.open .previous-button").click();
    check(L("previous button goes to the previous photo shown"), (await openIdx(page)) === vis[1]);

    // [PR 4] Arrow keys typed in the field never switch photos.
    const before = await openIdx(page);
    await page.focus("#gallery-search");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    check(L("arrows in the field leave the photo alone"), (await openIdx(page)) === before, `${before} -> ${await openIdx(page)}`);

    // [PR 4] Opening a photo of the same wall that the search hides clears the
    // filters and says so.
    await page.goto(url);
    const wallCase = await page.evaluate(() => {
      for (const btn of document.querySelectorAll(".detail [data-wall-target]")) {
        const item = btn.closest(".item");
        const target = document.querySelector(`.item[data-index="${btn.dataset.wallTarget}"]`);
        const word = item.dataset.search.split(" ").find((w) => w.length > 2 && !target.dataset.search.includes(w));
        if (word) return { index: item.dataset.index, target: btn.dataset.wallTarget, word };
      }
      return null;
    });
    check(L("a wall photo with a partner the search can hide exists"), wallCase !== null);
    if (wallCase) {
      await search(page, wallCase.word);
      await page.locator(`.item[data-index="${wallCase.index}"] .thumbnail-image`).click();
      await page.locator(`.detail.open [data-wall-target="${wallCase.target}"]`).first().click();
      check(L(`wall jump (search "${wallCase.word}") opens the hidden photo`), (await openIdx(page)) === Number(wallCase.target));
      check(L("wall jump clears the search"), (await page.inputValue("#gallery-search")) === "" && (await visibleCount(page)) === TOTAL);
      check(L("wall jump says so"), (await page.locator(".detail.open .wall-status").textContent()) === S.cleared);
    }

    // [PR 4] ?artist= from artist pages and the artist map still works.
    const ador = entries.filter((e) => e.artists.includes("ador")).length;
    await page.goto(`${url}?artist=ador`);
    await page.waitForTimeout(200);
    check(L(`?artist=ador shows ${ador}`), (await visibleCount(page)) === ador && (await countText(page)) === countLabel(locale, ador), `${await visibleCount(page)}`);
  } finally {
    await page.close();
  }
}

// [PR 6] The search lives in the URL (D9, D17) and survives a reload and the
// language switch.
async function urlChecks(browser, baseUrl, locale) {
  const prefix = locale === "fr" ? "/fr" : "";
  const otherPrefix = locale === "fr" ? "" : "/fr";
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const L = (name) => `${locale} url: ${name}`;
  const params = () => page.evaluate(() => Object.fromEntries(new URLSearchParams(location.search)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  try {
    // A URL with q shows the same filtered grid.
    await page.goto(`${baseUrl}${prefix}/streetart/?q=reze+2025`);
    await page.waitForTimeout(200);
    const reze2025 = expected("reze 2025");
    check(L("?q=reze+2025 fills the field"), (await page.inputValue("#gallery-search")) === "reze 2025");
    check(L(`?q=reze+2025 shows ${reze2025}`), (await visibleCount(page)) === reze2025 && reze2025 > 0, `${await visibleCount(page)}`);

    // Typing writes q; the field's ✕ removes it.
    await search(page, "nantes");
    check(L("typing writes ?q=nantes"), same(await params(), { q: "nantes" }), JSON.stringify(await params()));
    check(L("?q= is written as q=nantes"), page.url().endsWith("?q=nantes"), page.url());

    // A chip of an artist with a page writes its slug; the URL reloads to the same grid.
    await page.locator('.item:not([style*="none"]) .thumbnail .tag[data-tag="Ador"]').first().click();
    const withAdor = await visibleCount(page);
    check(L("Ador chip writes ?artist=ador, keeps q"), same(await params(), { q: "nantes", artist: "ador" }), JSON.stringify(await params()));
    await page.reload();
    await page.waitForTimeout(200);
    check(L(`reload of ?q=nantes&artist=ador shows the same ${withAdor}`), (await visibleCount(page)) === withAdor
      && (await page.inputValue("#gallery-search")) === "nantes" && (await page.locator("#filter-label").textContent()) === "Ador", `${await visibleCount(page)}`);
    await page.locator("#filter-clear").click();
    check(L("bar ✕ removes ?artist=, keeps ?q="), same(await params(), { q: "nantes" }), JSON.stringify(await params()));

    // A chip of an artist without a page writes the tag as on the photo.
    await page.locator("#gallery-search-clear").click();
    check(L("field ✕ removes ?q="), same(await params(), {}), JSON.stringify(await params()));
    if (!NO_PAGE_TAG) {
      console.warn(`skip ${L("chip of an artist without a page")}: every plain-letter tag now has an artist file`);
    } else {
      const tag = NO_PAGE_TAG;
      await page.locator(`.thumbnail .tag[data-tag="${tag}"]`).first().click();
      const n = entries.filter((e) => e.artists.includes(fold(tag))).length;
      check(L(`${tag} chip writes ?artist=${tag}`), same(await params(), { artist: tag }), JSON.stringify(await params()));
      check(L(`${tag} chip shows ${n}`), (await visibleCount(page)) === n && n > 0);
      await page.reload();
      await page.waitForTimeout(200);
      check(L(`reload of ?artist=${tag} shows the same ${n}`), (await visibleCount(page)) === n && (await page.locator("#filter-label").textContent()) === tag);
    }

    // The language switcher keeps both.
    await page.goto(`${baseUrl}${prefix}/streetart/?artist=ador&q=nantes`);
    await page.waitForTimeout(200);
    const before = await visibleCount(page);
    const target = `${otherPrefix}/streetart/`;
    await Promise.all([page.waitForURL((u) => u.pathname === target), page.locator(".language-switcher a").click()]);
    await page.waitForTimeout(200);
    check(L(`switch keeps the search: ${target}?artist=ador&q=nantes`), page.url() === `${baseUrl}${target}?artist=ador&q=nantes`, page.url());
    check(L("switch shows the same grid"), (await visibleCount(page)) === before && (await page.inputValue("#gallery-search")) === "nantes", `${await visibleCount(page)} vs ${before}`);

    // "Clear filters" leaves a clean URL.
    await search(page, "zzzz");
    await page.locator("#gallery-clear-all").click();
    check(L("Clear filters removes ?q= and ?artist="), same(await params(), {}), JSON.stringify(await params()));
  } finally {
    await page.close();
  }
}

// Map phase 2 PR 4 (docs/map-phase2-plan.md, D14, D25): "See on the map"
// carries the grid's filters, and the map matches the same photos. Requests
// off loopback are blocked: the map then fails to load its style, but it
// reads the filters and writes its test attributes before that, so this
// check does not depend on the map server.
async function mapLinkChecks(browser, baseUrl, locale) {
  const prefix = locale === "fr" ? "/fr" : "";
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route((url) => url.hostname !== "127.0.0.1", (route) => route.abort());
  const L = (name) => `${locale} map link: ${name}`;
  const link = page.locator("#gallery-map-link");
  const href = () => link.getAttribute("href");
  const want = (params) => `${prefix}/map/?${new URLSearchParams({ ...params, show: "streetart" })}`;
  const few = (ids) => `${ids.slice(0, 10).join(" ")}${ids.length > 10 ? ` (+${ids.length - 10})` : ""}`;
  const galleryIds = () =>
    page.locator(".item").evaluateAll((els) =>
      els.filter((e) => e.style.display !== "none").map((e) => new URL(e.querySelector(".share-button").dataset.shareUrl).pathname.split("/").filter(Boolean).pop()),
    );
  // Follows the link like a visitor and compares the map's matches with the grid.
  async function sameOnMap(name, expectUnpositioned = false) {
    const ids = await galleryIds();
    const expectedIds = ids.filter((id) => !UNPOSITIONED.has(id)).sort();
    if (expectUnpositioned) check(L(`${name}: the grid holds a photo with no position`), ids.some((id) => UNPOSITIONED.has(id)), ids.join(" "));
    const target = await href();
    const back = page.url();
    await Promise.all([page.waitForURL((u) => u.pathname === `${prefix}/map/`), link.click()]);
    await page.waitForFunction(() => document.getElementById("site-map")?.dataset.filter !== undefined);
    const mapIds = await page.evaluate(() => (document.getElementById("site-map").dataset.streetartIds ?? "").split(" ").filter(Boolean).sort());
    check(L(`${name}: the map keeps the link's URL`), `${new URL(page.url()).pathname}${new URL(page.url()).search}` === target, page.url());
    check(L(`${name}: the map matches the grid's ${expectedIds.length} positioned photos`), expectedIds.length > 0 && JSON.stringify(mapIds) === JSON.stringify(expectedIds),
      `map ${mapIds.length}, grid ${expectedIds.length}; only on map: ${few(mapIds.filter((id) => !expectedIds.includes(id)))}; only in grid: ${few(expectedIds.filter((id) => !mapIds.includes(id)))}`);
    await page.goto(back);
    await page.waitForTimeout(200);
  }
  try {
    await page.goto(`${baseUrl}${prefix}/streetart/`);
    check(L(`"${STRINGS[locale].map}", every photo, show=streetart`), (await link.textContent()).trim() === STRINGS[locale].map && (await href()) === want({}), await href());

    await search(page, "nantes");
    check(L("typing nantes: q=nantes"), (await href()) === want({ q: "nantes" }), await href());
    await page.locator('.item:not([style*="none"]) .thumbnail .tag[data-tag="Ador"]').first().click();
    check(L("Ador chip: q and artist=ador"), (await href()) === want({ q: "nantes", artist: "ador" }), await href());
    await sameOnMap("?q=nantes&artist=ador");

    await page.goto(`${baseUrl}${prefix}/streetart/?q=${encodeURIComponent("  Nantes 2023 unknown ")}`);
    await page.waitForTimeout(200);
    check(L("the search is sent trimmed"), (await href()) === want({ q: "Nantes 2023 unknown" }), await href());
    await sameOnMap("?q=Nantes 2023 unknown", true);

    await page.goto(`${baseUrl}${prefix}/streetart/?q=${encodeURIComponent("réze")}`);
    await page.waitForTimeout(200);
    await sameOnMap("?q=réze (accents folded on both)");

    if (NO_PAGE_TAG) {
      await page.goto(`${baseUrl}${prefix}/streetart/`);
      await page.locator(`.thumbnail .tag[data-tag="${NO_PAGE_TAG}"]`).first().click();
      check(L(`${NO_PAGE_TAG} chip: artist=${NO_PAGE_TAG}`), (await href()) === want({ artist: NO_PAGE_TAG }), await href());
      await sameOnMap(`?artist=${NO_PAGE_TAG} (no artist page)`);
    }

    await page.goto(`${baseUrl}${prefix}/streetart/?artist=ador`);
    await page.waitForTimeout(200);
    await search(page, "zzzz");
    // D26: shown disabled, not hidden.
    const disabled = await page.evaluate(() => {
      const a = document.getElementById("gallery-map-link");
      const field = document.getElementById("gallery-search");
      field.focus();
      return { href: a.hasAttribute("href"), aria: a.getAttribute("aria-disabled"), role: a.getAttribute("role"), visible: a.checkVisibility(), color: getComputedStyle(a).color, focusable: (a.focus(), document.activeElement === a) };
    });
    check(L("no photo shown: the link stays, disabled"), disabled.visible && !disabled.href && disabled.aria === "true" && disabled.role === "link" && !disabled.focusable && disabled.color === "rgb(158, 158, 158)", JSON.stringify(disabled));
    const before = page.url();
    await link.click({ force: true });
    await page.waitForTimeout(200);
    check(L("no photo shown: a click goes nowhere"), page.url() === before, page.url());
    await search(page, "");
    check(L("cleared search: the link is enabled again, artist=ador"), (await href()) === want({ artist: "ador" }) && (await link.getAttribute("aria-disabled")) === null && (await link.getAttribute("role")) === null, await href());
    await page.locator("#filter-clear").click();
    check(L("bar ✕: every photo again"), (await href()) === want({}), await href());
  } finally {
    await page.close();
  }
}

// D25: the count and its link sit on one line under the field at every
// width, inside the field's column, the link 44 px high.
async function mapLinkLayout(browser, baseUrl) {
  for (const width of [320, 390, 768, 1200, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    try {
      for (const u of ["/streetart/?artist=ador&q=nantes", "/fr/streetart/?artist=ador&q=nantes"]) {
        await page.goto(baseUrl + u);
        await page.waitForTimeout(200);
        const box = await page.evaluate(() => {
          const r = (sel) => document.querySelector(sel).getBoundingClientRect();
          const field = r("#gallery-search"), count = r("#gallery-count"), link = r("#gallery-map-link"), bar = r("#filter-indicator");
          return { fieldBottom: field.bottom, fieldLeft: field.left, fieldRight: field.right, countTop: count.top, countLeft: count.left, linkTop: link.top, linkBottom: link.bottom, linkRight: link.right, linkH: link.height, barTop: bar.top, sameLine: Math.abs((count.top + count.bottom) / 2 - (link.top + link.bottom) / 2) < 4, scroll: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth };
        });
        const L = `${width} px ${u}: count and link`;
        check(`${L} under the field, on one line`, box.countTop >= box.fieldBottom && box.linkTop >= box.fieldBottom && box.sameLine, JSON.stringify(box));
        check(`${L} inside the field's column`, box.countLeft >= box.fieldLeft && box.linkRight <= box.fieldRight + 0.5, JSON.stringify(box));
        check(`${L} above the filter bar, link 44 px high`, box.linkBottom <= box.barTop + 0.5 && Math.round(box.linkH) >= 44, JSON.stringify(box));
        check(`${L}: no horizontal scroll`, box.scroll <= box.vw, JSON.stringify(box));
      }
    } finally {
      await page.close();
    }
  }
}

// Phone: the field takes the width, the count goes below, nothing overflows.
async function phoneChecks(browser, baseUrl) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    for (const u of ["/streetart/", "/fr/streetart/"]) {
      await page.goto(baseUrl + u);
      const box = await page.evaluate(() => {
        const field = document.querySelector("#gallery-search").getBoundingClientRect();
        const count = document.querySelector("#gallery-count").getBoundingClientRect();
        const bar = document.querySelector(".search-bar").getBoundingClientRect();
        return { fieldW: field.width, fieldH: field.height, countBelow: count.top >= field.bottom, barRight: bar.right, vw: innerWidth };
      });
      check(`phone ${u}: field fills the row (${Math.round(box.fieldW)} px), 44 px high`, box.fieldW >= box.vw - 64 - 1 && Math.round(box.fieldH) >= 44, JSON.stringify(box));
      check(`phone ${u}: count below the field`, box.countBelow);
      check(`phone ${u}: toolbar inside the viewport`, box.barRight <= box.vw);
    }
  } finally {
    await page.close();
  }
}

// Controls plan, PR 1: with an artist filter on, nothing scrolls sideways.
async function widthChecks(browser, baseUrl) {
  for (const width of [320, 390, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    try {
      for (const u of ["/streetart/?artist=ador", "/fr/streetart/?artist=ador"]) {
        await page.goto(baseUrl + u);
        const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth, bar: document.querySelector("#filter-indicator").getBoundingClientRect().right }));
        check(`${width} px ${u}: no horizontal scroll, filter bar inside`, sizes.scroll <= sizes.vw && sizes.bar <= sizes.vw, JSON.stringify(sizes));
      }
    } finally {
      await page.close();
    }
  }
}

async function fontsChecks(browser, baseUrl) {
  const page = await browser.newPage();
  try {
    for (const u of ["/fonts/", "/fr/fonts/"]) {
      await page.goto(baseUrl + u);
      check(`${u}: no toolbar`, (await page.locator(".search-bar, #gallery-search, #gallery-count").count()) === 0);
      // Fonts chips filter by lettering style and keep it out of the URL.
      await page.locator('.thumbnail .tag[data-tag="Cursive"]').first().click();
      check(`${u}: style chip writes nothing to the URL`, new URL(page.url()).search === "", page.url());
    }
  } finally {
    await page.close();
  }
}

// Typing lag on a slow phone (plan risk): time from the input event to the
// count update, minus the 100 ms debounce, with 4x CPU throttling. Reported,
// not enforced.
async function timing(browser, baseUrl) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto(baseUrl + "/streetart/");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const times = [];
    for (const q of ["n", "nantes", "nantes 2025", "ador", ""]) {
      const ms = await page.evaluate(
        (q) =>
          new Promise((resolve) => {
            const input = document.querySelector("#gallery-search");
            const count = document.querySelector("#gallery-count");
            const t0 = performance.now();
            new MutationObserver((_, obs) => {
              obs.disconnect();
              resolve(performance.now() - t0 - 100);
            }).observe(count, { childList: true, characterData: true, subtree: true });
            input.value = q;
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }),
        q,
      );
      times.push([q, Math.round(ms)]);
    }
    console.log(`info typing cost at 4x CPU throttling (ms after the 100 ms debounce): ${times.map(([q, ms]) => `"${q}" ${ms}`).join(", ")}`);
  } finally {
    await page.close();
  }
}

const { server, baseUrl } = await serve();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  console.log(`info ${TOTAL} street-art entries, ${artistFiles.length} visible artist files`);
  for (const locale of ["en", "fr"]) await galleryChecks(browser, baseUrl, locale);
  for (const locale of ["en", "fr"]) await urlChecks(browser, baseUrl, locale);
  for (const locale of ["en", "fr"]) await mapLinkChecks(browser, baseUrl, locale);
  await mapLinkLayout(browser, baseUrl);
  await phoneChecks(browser, baseUrl);
  await widthChecks(browser, baseUrl);
  await fontsChecks(browser, baseUrl);
  await timing(browser, baseUrl);
} finally {
  await browser.close();
  server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
