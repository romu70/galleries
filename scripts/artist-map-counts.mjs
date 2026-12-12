// Per-artist pin counts from buildPins, and walled photos far from their wall
// (docs/artist-map-plan.md, D11). Reads the content files directly, matching
// tags to artists the way src/lib/artists.ts does.
// Usage: node scripts/artist-map-counts.mjs
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { normalizeName, normalizedNameKeys } from "../src/lib/artist-name.mjs";
import { buildPins, distanceM, parseGeo } from "../src/lib/artist-map.mjs";

const root = new URL("..", import.meta.url).pathname;
const readDir = (dir) =>
  readdirSync(join(root, dir))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => ({ id: f.replace(/\.json$/, ""), ...JSON.parse(readFileSync(join(root, dir, f), "utf8")) }));

const walls = readDir("src/content/walls");
const works = readDir("src/content/streetarts").map((w) => ({ ...w, pubDate: new Date(w.pubDate) }));
const artists = readDir("src/content/artists");

console.log("artist\tvisible\tphotos\tlocated\tpins");
for (const artist of artists) {
  const keys = normalizedNameKeys({ name: artist.name, aliases: artist.aliases ?? [] });
  const mine = works.filter((w) => w.tag.split("+").some((t) => keys.includes(normalizeName(t.trim()))));
  const pins = buildPins(mine, walls);
  const located = pins.reduce((n, p) => n + p.photos.length, 0);
  console.log(`${artist.id}\t${artist.visible !== false}\t${mine.length}\t${located}\t${pins.length}`);
}

const wallById = new Map(walls.map((w) => [w.id, w]));
const far = works
  .filter((w) => w.wall && parseGeo(w.geo) && wallById.get(w.wall)?.lon !== undefined)
  .map((w) => ({ id: w.id, wall: w.wall, m: distanceM(parseGeo(w.geo), wallById.get(w.wall)) }))
  .filter((d) => d.m > 50)
  .sort((a, b) => b.m - a.m);
console.log(`\nwalled photos more than 50 m from their wall: ${far.length}`);
for (const d of far) console.log(`${d.id}\t${d.wall}\t${Math.round(d.m)} m`);
