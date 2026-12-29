#!/usr/bin/env node
// Smoke test for the i18n routes (plan docs/french-language-plan.md, PR 1,
// widened in PR 1b per F14).
// Serves dist/ on loopback at the ROOT "/" (the site is served from the root
// since PR #84), then asserts over HTTP with
// Playwright's request API, plus a short Chromium pass for the switcher (PR 3b):
//   - every pre-existing English URL returns 200 with page-specific English
//     text (not a word the menu also shows);
//   - every /fr/ route returns 200 and <html lang="fr">, shows its French text
//     and none of the matching English text (PR 2, PR 3a); since PR 3b no page
//     is noindex, and every page has absolute hreflang alternates (en, fr,
//     x-default) including itself, and the language switcher (F12) pointing
//     at the same page in the other locale;
//   - PR 3a: long dates follow the page language, artist figures use the
//     locale's plural rule (F9), and every artist page shows the bio the
//     artist files call for, marked with its language (F13).
//   - search plan PR 2 (D16): on street art the country is in the page
//     language (thumbnail place, detail title, alt text); fonts keep the
//     stored place;
//   - on EVERY page of both locales, internal URLs (href, data-route and the
//     #artist-links payload base used by the gallery script) stay in the
//     page's locale: under /fr/ on French pages, never under /fr/ on English
//     ones; every internal URL found returns 200. The switcher's link is the
//     one exception, checked on its own;
//   - in Chromium at 375px: the switcher is visible without opening the
//     hamburger, also with a photo open; it keeps ?artist= across the switch;
//     at 320-1920px it overlaps no menu item, hamburger, heading or back link.
// Usage: npm run build && node scripts/smoke-i18n.mjs
// The Chromium pass needs a browser: `npx playwright install chromium` (CI
// does it); CHROMIUM_PATH=<binary> uses another one.

import { chromium, request } from "playwright";
import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";

const DIST = path.resolve("dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

async function serve() {
  const server = http.createServer(async (req, res) => {
    try {
      let urlPath = decodeURIComponent(new URL(req.url, "http://x").pathname);
      let file = path.join(DIST, urlPath);
      let stat = await fs.stat(file).catch(() => null);
      if (stat?.isDirectory()) {
        file = path.join(file, "index.html");
        stat = await fs.stat(file).catch(() => null);
      }
      if (!stat) {
        res.writeHead(404).end("not found");
        return;
      }
      const body = await fs.readFile(file);
      res.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(500).end("error");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

// [url, page-specific English markers, markers that must not appear]: text that
// only this page renders, so a marker cannot be satisfied by the menu or layout
// shared by every page.
const EN_PAGES = [
  ["/", ["<title>Galleries</title>", "I'm passionate about fonts and street art", "use “Send photos”.", ">Send photos</button>", ">Choose my photos<", "By sending photos, you confirm that you took them", "To send photos, contact me on GitHub.", ">Close<"]],
  ["/streetart", ["<title>Street Art</title>", 'id="items-grid"', 'alt="Work by ', 'aria-label="Photo viewer"', "This wall over time", "See on the map", ">unknown</span>", 'aria-label="About Ador"', ">See on the map</span>"]],
  // Fonts: the tag is a style, not an artist (docs/photo-pages-plan.md, decision 15).
  ["/fonts", ["<title>Fonts</title>", 'id="items-grid"', ">Style<", " lettering, "], ['alt="Work by ', ">Artist<", ">Artists<"]],
  ["/about", ["<title>About</title>", "Welcome to my galleries web site.", "Added keyboard navigation", "Added a French version of the site, with a language switcher", 'href="https://astro.build"', "This site sets no cookies", "are kept on your device, not your position", "Added a suggested 30-minute route on the map", "opens Apple Maps or Google Maps with the work's position, not yours", "© OpenStreetMap contributors, available under the Open Database License", 'href="https://openfreemap.org"', 'href="https://rsms.me/inter/"', "Added a map of all photos", "uses your position only in your browser", "Find my location” on the map", "Added street art and fonts toggles on the map", "Added filters on the map, from the street art gallery", "To install the site as an app: on iPhone", "The site can be installed as an app, with its own icon", "Added a list of the works around you, below the map", "You can send your own photos", "In the app installed on iPhone or iPad, pull down to refresh", "Swipe left or right to change photo", "To send photos, you leave this site for a Dropbox page"]],
  // Map of every photo (docs/map-plan.md, PR 3).
  // Phase 2 D22 (docs/map-phase2-plan.md): the section below the map.
  ["/map", ["<title>Map</title>", 'id="site-map"', 'id="nearby"', ">Around you</h2>", "Show 10 more", '"Around you ({count}) ↓"', '"Unknown artist"', 'aria-label="Map of every photo"', "The map could not be loaded.", "About your position", "If you refused location", "the site never sends or stores it", 'aria-label="Show street art"', 'aria-label="Show fonts"', '"Artist: {name}"', '"Search: {text}"', "No photos match.", "Clear filters", "Suggest a 30-minute route", "Fewer than 3 places for a 30-minute route from here.", "Works since painted over are left out.", ">Directions<", "Previous place", ">Stop<", "Back to your start", "See the photo: {name}", ">Close<", ">Continue your route<", "are kept on your device, not your position"]],
  ["/artists/ador", ["<title>Ador</title>", "Ador is a French street artist", ">Artist<", "Based in Nantes", "Website", "Last photo", 'href="/map/?artist=ador"', "Around me on the map →"]],
];
// RSS feeds are XML, not HTML pages: no lang attribute, English content only (plan F6).
const EN_FEEDS = [
  ["/fonts/rss.xml", "Fonts Gallery"],
  ["/streetart/rss.xml", "Street Art Gallery"],
];
// [url, French markers that must appear, English markers that must not].
const FR_PAGES = [
  ["/fr/", ["<title>Galeries</title>", "Je suis passionné de typographie", "Galerie Street Art", "utilisez «\u00a0Envoyer des photos\u00a0».", ">Envoyer des photos</button>", ">Choisir mes photos<", "En envoyant des photos, vous confirmez en être l'auteur", "Pour envoyer des photos, contactez-moi sur GitHub.", ">Fermer<"], ["I'm passionate about fonts", "Send photos", "Choose my photos", "By sending photos", "To send photos", ">Close<"]],
  [
    "/fr/streetart",
    ["<title>Street Art</title>", 'id="items-grid"', 'alt="Œuvre de ', 'aria-label="Visionneuse de photos"', "Ce mur au fil du temps", "Voir sur la carte", ">inconnu</span>", 'aria-label="En savoir plus sur Ador"', ">Voir sur la carte</span>"],
    ['alt="Work by ', 'aria-label="Photo viewer"', "This wall over time", "(this photo)", "See on the map", ">unknown</span>", "À propos de Ador"],
  ],
  ["/fr/fonts", ["<title>Typo</title>", 'id="items-grid"', ">Style<", 'alt="Lettrage '], ["<title>Fonts</title>", 'alt="Œuvre de ', ">Artiste<", ">Artistes<", " lettering, "]],
  [
    "/fr/about",
    ["<title>À propos</title>", "Bienvenue sur mon site de galeries.", "Mises à jour", "Ajout de la navigation au clavier", "Ajout d'une version française du site, avec un sélecteur de langue", 'href="https://astro.build"', "Ce site ne dépose aucun cookie", "sont gardés sur votre appareil, pas votre position", "Ajout d'un parcours suggéré de 30 minutes sur la carte", "ouvre Apple Plans ou Google Maps avec la position de l'œuvre, pas la vôtre", "© les contributeurs d'OpenStreetMap, sous licence Open Database License", 'href="https://openfreemap.org"', "utilise votre position uniquement dans votre navigateur", "Me localiser", "Ajout du choix street art / typo sur la carte", "Ajout des filtres sur la carte, depuis la galerie street art", "Pour installer le site comme une application", "Le site peut s'installer comme une application, avec sa propre icône", "Ajout de la liste des œuvres autour de vous, sous la carte", "Vous pouvez envoyer vos photos", "Dans l'application installée sur iPhone ou iPad, tirez vers le bas pour actualiser", "Balayez vers la gauche ou la droite pour changer de photo", "Pour envoyer des photos, vous quittez ce site pour une page de Dropbox"],
    ["Welcome to my galleries web site.", "Changelog<", "Added new street arts", "Added a French version", "This site sets no cookies", "opens Apple Maps", "Walking distances:", "map tiles on artist pages", "uses your position only", "Find my location", "toggles on the map", "Added filters on the map", "To install the site as an app", "can be installed as an app", "You can send your own photos", "pull down to refresh", "Swipe left or right", "To send photos, you leave this site"],
  ],
  ["/fr/map", ["<title>Carte</title>", 'id="site-map"', 'id="nearby"', ">Autour de vous</h2>", "Voir 10 de plus", '"Autour de vous ({count}) ↓"', '"Artiste inconnu"', 'aria-label="Carte de toutes les photos"', "La carte n'a pas pu être chargée.", "À propos de votre position", "Si vous avez refusé la localisation", "le site ne l'envoie ni ne l'enregistre", 'aria-label="Afficher le street art"', 'aria-label="Afficher la typo"', '"Artiste\u00a0: {name}"', '"Recherche\u00a0: {text}"', "Aucune photo ne correspond.", "Effacer les filtres", "Proposer un parcours de 30 minutes", "Moins de 3 lieux à portée d'un parcours de 30 minutes.", "Les œuvres recouvertes depuis sont laissées de côté.", ">Itinéraire<", "Lieu précédent", ">Arrêter<", "Retour au point de départ", "Voir la photo : {name}", ">Fermer<", ">Continuer votre parcours<", "sont gardés sur votre appareil, pas votre position"], [">Around you</h2>", "Show 10 more", '"Unknown artist"', '"Artist: {name}"', '"Search: {text}"', "No photos match.", "Clear filters", "Map of every photo", "The map could not be loaded.", " places<", "About your position", "If you refused location", 'aria-label="Show street art"', 'aria-label="Show fonts"', "Suggest a 30-minute route", "Fewer than 3 places for a 30-minute route from here.", "Works since painted over are left out.", ">Directions<", "Previous place", ">Stop<", "Back to your start", "End of the route", "See the photo", ">Close<", "Continue your route", "are kept on your device"]],
  [
    "/fr/artists/ador",
    ["<title>Ador</title>", ">Artiste<", "Basé.e à Nantes", "Site web", "Dernière photo", "Ador est un street artiste français", 'href="/fr/map/?artist=ador"', "Autour de moi sur la carte →"],
    [">Artist<", "Based in", "Website", "Last photo", "Ador is a French street artist", "Around me on the map"],
  ],
];

// Astro escapes ' and & in expressions ({t("…")}): undo the entities so a
// marker matches the text a visitor reads, wherever it comes from.
function decode(html) {
  return html
    .replaceAll("&#39;", "'")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

// Long dates in the page language (plan F3): "7 September 2025" vs "7 septembre 2025".
const EN_MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December";
const FR_MONTHS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre";
const longDate = (months) => new RegExp(`\\b\\d{1,2} (${months}) \\d{4}\\b`);
const DATE_PAGES = [
  ["/streetart", longDate(EN_MONTHS), longDate(FR_MONTHS)],
  ["/fr/streetart", longDate(FR_MONTHS), longDate(EN_MONTHS)],
  ["/artists/ador", longDate(EN_MONTHS), longDate(FR_MONTHS)],
  ["/fr/artists/ador", longDate(FR_MONTHS), longDate(EN_MONTHS)],
];

// Search plan PR 2 (D16): on street art, the country follows the page language
// in the thumbnail place, the detail title and the alt text; the city stays as
// stored. Fonts keep the stored place. [url, places that must show in all
// three spots (fonts: thumbnail and title, the alt has no place there), stored
// country spellings that must not show].
const re = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PLACE_PAGES = [
  ["/streetart", ["Napoli, Italy", "Zaragoza, Spain"], [", Italia", ", España", "Italie", "Espagne"]],
  ["/fr/streetart", ["Napoli, Italie", "Zaragoza, Espagne"], [", Italia", ", España", "Italy", "Spain"]],
  ["/fonts", ["Pamplona, Spain", "Napoli, Italia"], ["Napoli, Italy", "Napoli, Italie", "Espagne"]],
  ["/fr/fonts", ["Pamplona, Spain", "Napoli, Italia"], ["Napoli, Italy", "Napoli, Italie", "Espagne"]],
];

// Artist files, read directly so the bio check follows the data (plan F13).
async function loadArtists() {
  const dir = path.resolve("src/content/artists");
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".json"));
  return Promise.all(
    files.map(async (f) => ({ slug: f.replace(/\.json$/, ""), ...JSON.parse(await fs.readFile(path.join(dir, f), "utf8")) })),
  );
}
// Plural form of "photo" by locale, written out (not Intl) so the test does
// not reuse the page's own logic: French singular for 0 and 1 (F9).
const photoWord = { en: (n) => (n === 1 ? "photo" : "photos"), fr: (n) => (n <= 1 ? "photo" : "photos") };

const failures = [];
function check(name, cond, detail = "") {
  if (cond) console.log(`ok   ${name}`);
  else {
    failures.push(name);
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// Internal URLs a page exposes: href and data-route attributes starting with a
// single "/", plus the base of the #artist-links payload (the gallery script
// builds artist URLs from it at runtime, so it never appears as an href).
// The language switcher is left out: its link leaves the locale on purpose
// (F12) and is checked on its own below.
const SWITCHER = /<nav class="language-switcher"[^>]*>([\s\S]*?)<\/nav>/;
function internalUrls(html) {
  const attrs = [...html.replace(SWITCHER, "").matchAll(/(?:href|data-route)="([^"]+)"/g)].map((m) => m[1]);
  const urls = attrs.filter((h) => h.startsWith("/") && !h.startsWith("//"));
  const payload = html.match(/<script type="application\/json" id="artist-links">([^<]*)<\/script>/);
  if (payload) urls.push(`${JSON.parse(payload[1]).base}/artists/`);
  return [...new Set(urls)];
}

// Shared assets (/_astro/, the app and tab icons of docs/pwa-plan.md) are intentionally
// root-based, not locale links. The manifests are per locale and stay checked.
const ROOT_ASSETS = new Set(["/favicon-32.png", "/favicon-48.png", "/apple-touch-icon.png"]);
const isPageUrl = (u) => !u.startsWith("/_astro/") && !ROOT_ASSETS.has(u);

const SITE = "https://streetgalleries.art"; // astro.config.mjs `site`

// F12 in a real browser: what the request API cannot see (layout, script).
async function browserChecks(baseUrl) {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const visible = (page) =>
      page.evaluate(() => {
        const el = document.querySelector(".language-switcher");
        if (!el) return false;
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && style.visibility === "visible" && el.contains(top);
      });

    const phone = await browser.newPage({ viewport: { width: 375, height: 812 } });
    for (const url of ["/streetart/", "/fr/streetart/"]) {
      await phone.goto(baseUrl + url);
      check(`browser 375px ${url}: switcher visible, menu closed`, (await visible(phone)) && !(await phone.locator("#menu.expanded").count()), "hidden or covered");
      // A photo far down the page: the window is scrolled, so only the pinned
      // (fixed) switcher can still be on screen.
      await phone.locator(".thumbnail").nth(6).click();
      await phone.waitForSelector("body.detail-open");
      const scrollY = await phone.evaluate(() => scrollY);
      check(`browser 375px ${url}: switcher visible with a photo open (scrollY ${scrollY})`, scrollY > 0 && (await visible(phone)), "hidden, covered or page not scrolled");
    }
    for (const [from, to] of [["/streetart/?artist=ador", "/fr/streetart/?artist=ador"], ["/fr/streetart/?artist=ador", "/streetart/?artist=ador"]]) {
      await phone.goto(baseUrl + from);
      const toPath = new URL(baseUrl + to).pathname;
      await Promise.all([phone.waitForURL((u) => u.pathname === toPath), phone.locator(".language-switcher a").click()]);
      check(`browser switch ${from} -> ${to}`, phone.url() === baseUrl + to, phone.url());
    }
    // The link carries ?artist= only, from page load (middle-click, copy link).
    await phone.goto(baseUrl + "/streetart/?artist=ador&utm_source=x");
    const href = await phone.locator(".language-switcher a").getAttribute("href");
    check(`browser switcher href keeps ?artist= only`, href === "/fr/streetart/?artist=ador", String(href));
    // A cleared filter leaves the URL, so the switch does not bring it back.
    await phone.goto(baseUrl + "/streetart/?artist=ador");
    await phone.locator("#filter-clear").click();
    const toPath = "/fr/streetart/";
    await Promise.all([phone.waitForURL((u) => u.pathname === toPath), phone.locator(".language-switcher a").click()]);
    check(`browser switch after clearing the filter`, phone.url() === baseUrl + toPath, phone.url());
    await phone.close();

    // No overlap with the header's other controls, from small phones to wide screens.
    for (const url of ["/", "/streetart/", "/fr/streetart/", "/fr/about/", "/fr/artists/ador/"]) {
      for (const width of [320, 375, 768, 900, 1024, 1280, 1920]) {
        const page = await browser.newPage({ viewport: { width, height: 800 } });
        await page.goto(baseUrl + url);
        const overlaps = await page.evaluate(() => {
          const sw = document.querySelector(".language-switcher").getBoundingClientRect();
          return [...document.querySelectorAll("#menu a, #hamburger, .rss-button, h1, .back-link")]
            .filter((e) => {
              const r = e.getBoundingClientRect();
              const hidden = getComputedStyle(e).visibility !== "visible" || r.width === 0;
              return !hidden && !(r.right <= sw.left || r.left >= sw.right || r.bottom <= sw.top || r.top >= sw.bottom);
            })
            .map((e) => e.outerHTML.slice(0, 60));
        });
        check(`browser ${width}px ${url}: switcher overlaps nothing`, overlaps.length === 0, overlaps.join(" | "));
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
}

const { server, baseUrl } = await serve();
const ctx = await request.newContext({ baseURL: baseUrl });
try {
  for (const [url, markers, absent = []] of EN_PAGES) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`EN 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    for (const marker of markers) check(`EN content ${url}: ${marker}`, decode(body).includes(marker), "missing");
    for (const marker of absent) check(`EN absent ${url}: ${marker}`, !decode(body).includes(marker), "still present");
    check(`EN lang ${url}`, body.includes('<html lang="en"'), "missing <html lang=en>");
  }

  for (const [url, marker] of EN_FEEDS) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    check(`EN feed 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    check(`EN feed content ${url}`, body.includes(marker), `missing "${marker}"`);
  }

  for (const [url, present, absent] of FR_PAGES) {
    const resp = await ctx.get(url);
    const body = await resp.text();
    const text = decode(body);
    check(`FR 200 ${url}`, resp.status() === 200, `status ${resp.status()}`);
    for (const marker of present) check(`FR content ${url}: ${marker}`, text.includes(marker), "missing");
    for (const marker of absent) check(`FR no English ${url}: ${marker}`, !text.includes(marker), "still present");
    check(`FR lang ${url}`, body.includes('<html lang="fr"'), "missing <html lang=fr>");
  }

  // Locale invariant on every page, not only the homes (plan F14).
  const found = new Set();
  const pages = [...EN_PAGES.map(([url]) => [url, "en"]), ...FR_PAGES.map(([url]) => [url, "fr"])];
  for (const [url, locale] of pages) {
    const html = await (await ctx.get(url)).text();
    const urls = internalUrls(html);
    urls.forEach((u) => found.add(u));
    const pageUrls = urls.filter(isPageUrl);
    check(`${url}: found internal page URLs`, pageUrls.length > 0, "none found");
    const wrong =
      locale === "fr"
        ? pageUrls.filter((u) => !u.startsWith("/fr/"))
        : pageUrls.filter((u) => u.startsWith("/fr/") || u === "/fr");
    check(`${url}: page URLs stay in locale "${locale}"`, wrong.length === 0, wrong.join(", "));

    // Same page in each locale: "/fr/streetart" <-> "/streetart/".
    const enPath = (url.replace(/^\/fr(?=\/|$)/, "") || "/").replace(/\/?$/, "/");
    const pathIn = { en: enPath, fr: enPath === "/" ? "/fr/" : `/fr${enPath}` };
    const other = locale === "fr" ? "en" : "fr";

    // PR 3b: no noindex; hreflang alternates absolute, self included (F3).
    check(`${url}: no noindex`, !/name="robots" content="noindex"/.test(html), "noindex still present");
    const alternates = Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => [m[1], m[2]]));
    const expectedAlt = { en: SITE + pathIn.en, fr: SITE + pathIn.fr, "x-default": SITE + pathIn.en };
    check(`${url}: hreflang alternates`, JSON.stringify(alternates) === JSON.stringify(expectedAlt), JSON.stringify(alternates));

    // PR 3b: the switcher (F12) on every page.
    const sw = html.match(SWITCHER);
    check(`${url}: switcher present`, sw !== null, "no switcher");
    const label = { en: "Language", fr: "Langue" }[locale];
    check(`${url}: switcher label`, sw !== null && sw[0].includes(`aria-label="${label}"`), `expected ${label}`);
    const current = sw?.[1].match(/<span class="current" aria-current="true" lang="([a-z]+)"[^>]*>([A-Z]+)<\/span>/);
    check(`${url}: switcher marks ${locale} as current`, current?.[1] === locale && current?.[2] === locale.toUpperCase(), String(current?.[0]));
    const swLinks = [...(sw?.[1] ?? "").matchAll(/<a href="([^"]+)" hreflang="([a-z]+)" lang="([a-z]+)"/g)];
    check(
      `${url}: switcher links to ${pathIn[other]}`,
      swLinks.length === 1 && swLinks[0][1] === pathIn[other] && swLinks[0][2] === other && swLinks[0][3] === other,
      JSON.stringify(swLinks.map((m) => m.slice(1))),
    );
    if (swLinks[0]) found.add(swLinks[0][1]);
  }
  // Every internal URL found resolves (the payload base is a prefix, not a page).
  for (const u of [...found].filter((u) => !u.endsWith("/artists/")).sort()) {
    const resp = await ctx.get(u);
    check(`resolves ${u}`, resp.status() === 200, `status ${resp.status()}`);
  }

  for (const [url, wanted, unwanted] of DATE_PAGES) {
    const text = decode(await (await ctx.get(url)).text());
    check(`dates ${url}: long dates in the page language`, wanted.test(text), "none found");
    check(`dates ${url}: no long date in the other language`, !unwanted.test(text), String(text.match(unwanted)?.[0]));
  }

  for (const [url, places, absent] of PLACE_PAGES) {
    const text = decode(await (await ctx.get(url)).text());
    const streetart = url.endsWith("streetart");
    for (const place of places) {
      check(`place ${url}: thumbnail shows "${place}"`, new RegExp(`<div class="location"[^>]*>\\s*<a [^>]*>${re(place)}</a>`).test(text), "missing");
      check(`place ${url}: detail title shows "${place}"`, new RegExp(`<h2 class="title"[^>]*>${re(place)}</h2>`).test(text), "missing");
      if (streetart) check(`place ${url}: alt text shows "${place}"`, new RegExp(`alt="[^"]*${re(place)}[^"]*"`).test(text), "missing");
    }
    for (const word of absent) check(`place ${url}: no "${word}"`, !text.includes(word), "still present");
  }

  for (const artist of await loadArtists()) {
    if (artist.visible === false) continue;
    for (const locale of ["en", "fr"]) {
      const url = `${locale === "fr" ? "/fr" : ""}/artists/${artist.slug}/`;
      const body = await (await ctx.get(url)).text();
      const translated = artist.bioTranslations?.[locale];
      const expected = translated ?? artist.bio ?? "";
      const expectedLang = translated !== undefined ? locale : (artist.bioLang ?? "en");
      const m = body.match(/<p ([^>]*class="bio"[^>]*)>([\s\S]*?)<\/p>/);
      if (!expected) {
        check(`F13 ${url}: no bio element`, !m, "bio rendered");
      } else {
        check(`F13 ${url}: bio text`, m !== null && decode(m[2]) === expected, m ? "different text" : "no bio element");
        const attrLang = m?.[1].match(/\blang="([a-z-]+)"/)?.[1];
        check(`F13 ${url}: bio language ${expectedLang}`, (attrLang ?? locale) === expectedLang, `effective ${attrLang ?? locale}`);
      }
      // Every visible artist page has a figures line; a count line when it has photos.
      const figLine = decode(body).match(/<p class="figures"[^>]*>([^<]*)<\/p>/);
      check(`F9 ${url}: figures line present`, figLine !== null, "no figures line");
      const fig = figLine?.[1].match(/^(\d+) (photos?) ·/);
      if (fig) {
        const n = Number(fig[1]);
        check(`F9 ${url}: "${n} ${fig[2]}"`, fig[2] === photoWord[locale](n), `expected ${photoWord[locale](n)}`);
      }
    }
  }

  await browserChecks(baseUrl);
} finally {
  await ctx.dispose();
  server.close();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
