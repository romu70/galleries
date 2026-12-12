// Pin model for the map of an artist's works (docs/artist-map-plan.md, D1, D7,
// D11, D18). Pure functions, imported by the artist page at build time
// (types in artist-map.d.mts) and by scripts/artist-map.test.mjs.

export const DEFAULT_RADIUS_M = 15;

const EARTH_RADIUS_M = 6371008.8;

/**
 * Position from a photo's `geo` field, an OpenStreetMap URL fragment
 * "mlat=<lat>&mlon=<lon>#map=…". Anything else ("#", empty, out of range) → null.
 * @param {string | null | undefined} geo
 * @returns {{ lat: number, lon: number } | null}
 */
export function parseGeo(geo) {
  if (typeof geo !== "string") return null;
  const query = geo.split("#")[0].replace(/^\?/, "");
  if (!query) return null;
  const params = new URLSearchParams(query);
  const latText = params.get("mlat");
  const lonText = params.get("mlon");
  if (latText === null || lonText === null || latText.trim() === "" || lonText.trim() === "") return null;
  const lat = Number(latText);
  const lon = Number(lonText);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/**
 * Great-circle distance in metres (haversine).
 * @param {{ lat: number, lon: number }} a
 * @param {{ lat: number, lon: number }} b
 */
export function distanceM(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

function time(date) {
  return date instanceof Date ? date.getTime() : new Date(date).getTime();
}

// Newest first, then id: a total order, so the result does not depend on the
// order of the input.
function compareWorks(a, b) {
  const byDate = time(b.pubDate) - time(a.pubDate);
  if (byDate !== 0) return byDate;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function wallPosition(wall) {
  if (!wall) return null;
  const { lat, lon } = wall;
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

/**
 * One pin per place.
 * - A photo whose wall has `lat` and `lon` goes on that wall's pin, at the
 *   wall's coordinates, whatever its own GPS says (D1).
 * - Wall pins are created first and are anchors for the other photos (D18).
 * - Every other located photo, taken newest first, joins the first existing
 *   anchor within `radiusM` (walls before the others), else becomes a new
 *   anchor. No chaining: the distance is measured to the anchor only (D1).
 * - Photos without a position are left out (D9).
 * Photos inside a pin are newest first.
 *
 * @template {{ id: string, pubDate: Date | string | number, geo: string, wall?: string | null }} W
 * @param {W[]} works
 * @param {{ id: string, lat?: number, lon?: number }[]} walls
 * @param {{ radiusM?: number }} [options]
 * @returns {{ lat: number, lon: number, wallId?: string, photos: W[] }[]}
 */
export function buildPins(works, walls, { radiusM = DEFAULT_RADIUS_M } = {}) {
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  const sorted = [...works].sort(compareWorks);

  const wallPins = [];
  const wallPinById = new Map();
  const rest = [];

  for (const work of sorted) {
    const position = work.wall ? wallPosition(wallById.get(work.wall)) : null;
    if (!position) {
      rest.push(work);
      continue;
    }
    let pin = wallPinById.get(work.wall);
    if (!pin) {
      pin = { lat: position.lat, lon: position.lon, wallId: work.wall, photos: [] };
      wallPinById.set(work.wall, pin);
      wallPins.push(pin);
    }
    pin.photos.push(work);
  }

  const otherPins = [];
  for (const work of rest) {
    const position = parseGeo(work.geo);
    if (!position) continue;
    const anchor =
      wallPins.find((pin) => distanceM(pin, position) <= radiusM) ??
      otherPins.find((pin) => distanceM(pin, position) <= radiusM);
    if (anchor) {
      anchor.photos.push(work);
    } else {
      otherPins.push({ lat: position.lat, lon: position.lon, photos: [work] });
    }
  }

  // Unwalled photos joined wall pins after the walled ones: restore newest first.
  for (const pin of wallPins) pin.photos.sort(compareWorks);
  return [...wallPins, ...otherPins];
}

/**
 * Whether the artist page renders the map section (D10, D13).
 * @param {Parameters<typeof buildPins>[0]} works
 * @param {Parameters<typeof buildPins>[1]} walls
 */
export function hasPins(works, walls) {
  return buildPins(works, walls).length > 0;
}

/**
 * Bounding box of the pins as [[west, south], [east, north]] (MapLibre's
 * LngLatBoundsLike), or null when there is no pin.
 * @param {{ lat: number, lon: number }[]} pins
 * @returns {[[number, number], [number, number]] | null}
 */
export function bounds(pins) {
  if (pins.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const { lat, lon } of pins) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [
    [west, south],
    [east, north],
  ];
}
