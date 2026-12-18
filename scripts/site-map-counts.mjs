// Pin counts of the map of every photo (docs/map-plan.md, PR 1), from the
// content files: the figures quoted in the plan and in PR descriptions.
// readSiteContent() is shared with scripts/site-map.test.mjs.
// Usage: node scripts/site-map-counts.mjs
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSiteMapPins } from "../src/lib/site-map.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

// One frontmatter value of a fonts .md file, quotes removed.
function frontmatterValue(text, key) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const line = block?.[1].match(new RegExp(`^${key}:\\s*(.*)$`, "m"));
  return line ? line[1].trim().replace(/^(['"])(.*)\1$/, "$2") : undefined;
}

/** Street art, fonts and walls as the map needs them, read from src/content. */
export function readSiteContent(root = ROOT) {
  const dir = (name) => join(root, "src/content", name);
  const files = (name, ext) =>
    readdirSync(dir(name))
      .filter((f) => f.endsWith(ext))
      .sort();
  const json = (name) => files(name, ".json").map((f) => ({ id: f.slice(0, -5), ...JSON.parse(readFileSync(join(dir(name), f), "utf8")) }));

  const walls = json("walls").map(({ id, lat, lon }) => ({ id, lat, lon }));
  const streetarts = json("streetarts").map(({ id, pubDate, geo, wall }) => ({ id, pubDate: new Date(pubDate), geo, wall: wall ?? null }));
  const fonts = files("fonts", ".md").map((f) => {
    const text = readFileSync(join(dir("fonts"), f), "utf8");
    return { id: f.slice(0, -3), pubDate: new Date(frontmatterValue(text, "pubDate")), geo: frontmatterValue(text, "geo") ?? "" };
  });
  return { streetarts, fonts, walls };
}

function main() {
  const content = readSiteContent();
  const pins = buildSiteMapPins(content);
  const located = (list) => list.reduce((n, pin) => n + pin.photos.length, 0);
  const max = (list) => Math.max(0, ...list.map((pin) => pin.photos.length));
  console.log("category\tphotos\tlocated\tpins\twall pins\tpins with 2+ photos\tmost photos on a pin");
  for (const [name, entries, list] of [
    ["streetart", content.streetarts, pins.streetart],
    ["fonts", content.fonts, pins.fonts],
  ]) {
    const walled = list.filter((pin) => pin.wallId).length;
    const multi = list.filter((pin) => pin.photos.length > 1).length;
    console.log(`${name}\t${entries.length}\t${located(list)}\t${list.length}\t${walled}\t${multi}\t${max(list)}`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
