// Writes src/data/walk-distances.json: the walking distances between the
// places of the map (docs/route-plan.md, PR 1, D4, D9). Reads the content
// files and the street data of Overture Maps; takes one to two minutes and
// needs the network. On any failure the file is left as it was and the exit code is 1.
// Usage: npm run walk-distances
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { buildSiteMapPins } from "../src/lib/site-map.mjs";
import { readSiteContent } from "./site-map-counts.mjs";
import { groupAreas, walkDistances } from "./walk-network.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const OUTPUT = fileURLToPath(new URL("../src/data/walk-distances.json", import.meta.url));
const BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com/";
const FILES_AT_ONCE = 12;
const ATTEMPTS = 3;

// https://docs.overturemaps.org/attribution
const ATTRIBUTION =
  "© OpenStreetMap contributors. Available under the Open Database License (https://www.openstreetmap.org/copyright). Data from TomTom. Through Overture Maps (https://overturemaps.org).";

// A run makes hundreds of requests: one that fails is tried again.
async function fetchAgain(url, options) {
  for (let attempt = 1; ; attempt++) {
    const last = attempt === ATTEMPTS;
    try {
      const response = await fetch(url, options);
      if (response.ok) return response;
      if (last || response.status < 500) throw new Error(`street data: HTTP ${response.status} for ${url}`);
    } catch (error) {
      if (last || error.message.startsWith("street data:")) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
  }
}

async function list(query) {
  const response = await fetchAgain(`${BUCKET}?list-type=2&${query}`);
  const xml = await response.text();
  if (xml.includes("<IsTruncated>true</IsTruncated>")) throw new Error(`street data: incomplete list for ${query}`);
  return xml;
}

async function latestSegmentFiles() {
  const releases = [...(await list("prefix=release/&delimiter=/")).matchAll(/<Prefix>release\/([^<]+)\/<\/Prefix>/g)].map((m) => m[1]).sort();
  const release = releases.at(-1);
  if (!release) throw new Error("street data: no release found");
  const xml = await list(`prefix=release/${release}/theme=transportation/type=segment/`);
  const files = [...xml.matchAll(/<Key>([^<]+\.parquet)<\/Key>.*?<Size>(\d+)<\/Size>/g)].map((m) => ({ url: BUCKET + m[1], byteLength: Number(m[2]) }));
  if (files.length === 0) throw new Error(`street data: no segment file in release ${release}`);
  return { release, files };
}

const overlaps = (bounds, [west, south, east, north]) =>
  bounds.xmin <= east && bounds.xmax >= west && bounds.ymin <= north && bounds.ymax >= south;

// The road segments that touch each box, as walkDistances() takes them. The
// files are sorted by area, so the bounds of their row groups tell which few
// need reading.
async function readSegments(files, boxes) {
  const found = boxes.map(() => []);
  const queue = [...files];
  const readFile = async ({ url, byteLength }) => {
    const file = await asyncBufferFromUrl({ url, byteLength, fetch: fetchAgain });
    const metadata = await parquetMetadataAsync(file);
    let rowStart = 0;
    for (const group of metadata.row_groups) {
      const rowEnd = rowStart + Number(group.num_rows);
      const bound = (name, end) => {
        const column = group.columns.find((c) => c.meta_data.path_in_schema.join(".") === `bbox.${name}`);
        const value = column?.meta_data.statistics?.[end];
        if (value === undefined) throw new Error(`street data: no bounds in ${url}`);
        return value;
      };
      const bounds = {
        xmin: bound("xmin", "min_value"),
        xmax: bound("xmax", "max_value"),
        ymin: bound("ymin", "min_value"),
        ymax: bound("ymax", "max_value"),
      };
      if (boxes.some((box) => overlaps(bounds, box))) {
        const rows = await parquetReadObjects({
          file,
          metadata,
          compressors,
          columns: ["bbox", "subtype", "class", "connectors", "geometry"],
          rowStart,
          rowEnd,
        });
        for (const row of rows) {
          if (row.subtype !== "road") continue;
          const segment = {
            class: row.class,
            coordinates: row.geometry.coordinates,
            connectors: row.connectors.map(({ connector_id: id, at }) => ({ id, at })),
          };
          boxes.forEach((box, i) => {
            if (overlaps(row.bbox, box)) found[i].push(segment);
          });
        }
      }
      rowStart = rowEnd;
    }
  };
  await Promise.all(
    Array.from({ length: FILES_AT_ONCE }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) await readFile(file);
    }),
  );
  return found;
}

// Six decimals are about 10 cm. Sorted, so that the file changes only where
// places or streets do.
function readPlaces() {
  const pins = buildSiteMapPins(readSiteContent());
  return ["streetart", "fonts"].flatMap((category) =>
    pins[category]
      .map(({ lat, lon }) => ({ category, lat: Number(lat.toFixed(6)), lon: Number(lon.toFixed(6)) }))
      .sort((a, b) => a.lat - b.lat || a.lon - b.lon),
  );
}

// One line per place, then one line per place with its distances to the places
// after it, as [index, metres].
function format({ release, places, pairs }) {
  const rows = places.map(() => []);
  for (const [i, j, metres] of pairs) rows[i].push([j, metres]);
  const lines = (list) => list.map((item) => `    ${JSON.stringify(item)}`).join(",\n");
  return `{
  "attribution": ${JSON.stringify(ATTRIBUTION)},
  "release": ${JSON.stringify(release)},
  "places": [
${lines(places)}
  ],
  "distances": [
${lines(rows)}
  ]
}
`;
}

async function main() {
  const places = readPlaces();
  const areas = groupAreas(places);
  const { release, files } = await latestSegmentFiles();
  console.log(`${places.length} places, ${areas.length} areas, street data ${release}`);
  const segments = await readSegments(files, areas.map((area) => area.box));

  const pairs = areas.flatMap(({ members }, i) =>
    walkDistances(members.map((m) => places[m]), segments[i]).map(([a, b, metres]) => [members[a], members[b], metres]),
  );
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const key = ({ category, lat, lon }) => `${category} ${lat} ${lon}`;
  const before = new Set(existsSync(OUTPUT) ? JSON.parse(readFileSync(OUTPUT, "utf8")).places.map(key) : []);
  const added = places.map(key).filter((place) => !before.has(place));
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, format({ release, places, pairs }));
  console.log(`${added.length} places added${added.length > 0 && added.length <= 20 ? `: ${added.join("; ")}` : ""}`);
  console.log(`${pairs.length} distances written to ${relative(ROOT, OUTPUT)}`);
}

main().catch((error) => {
  console.error(`walk-distances: ${error.message}`);
  // Now, not when the other downloads end.
  process.exit(1);
});
