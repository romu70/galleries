// The suggested 30-minute route (docs/route-plan.md, PR 2: D3–D7, D14). Pure
// functions, imported at build time and in the browser (types in route.d.mts),
// and by scripts/route.test.mjs.
import { distanceM } from "./artist-map.mjs";
import { splitTag } from "./artist-name.mjs";
import { lngLatDistanceM } from "./site-map.mjs";

export const ROUTE_MINUTES = 30;
export const MINUTES_PER_PLACE = 2;
export const MIN_PLACES = 3;
export const METRES_PER_MINUTE = 75; // 4.5 km/h

// A leg with no calculated distance: the straight line, lengthened (D4).
const STRAIGHT_FACTOR = 1.5;

// A place can move a little when photos are added to it.
const SAME_PLACE_M = 25;

const isUnknown = (artist) => artist.toLowerCase() === "unknown";

/**
 * Ids of the photos whose work was painted over since by another artist (D14):
 * a photo older than the latest date of its wall, unless its artists are all
 * known and all on that date's photos.
 * @param {{ id: string, pubDate: Date, tag: string, wall?: string | null }[]} photos
 * @returns {Set<string>}
 */
export function paintedOver(photos) {
  const byWall = new Map();
  for (const photo of photos) {
    if (photo.wall) byWall.set(photo.wall, [...(byWall.get(photo.wall) ?? []), photo]);
  }
  const gone = new Set();
  for (const wall of byWall.values()) {
    const latest = Math.max(...wall.map((photo) => photo.pubDate.getTime()));
    const isLatest = (photo) => photo.pubDate.getTime() === latest;
    const artists = new Set(wall.filter(isLatest).flatMap((photo) => splitTag(photo.tag)));
    for (const photo of wall) {
      if (isLatest(photo)) continue;
      if (!splitTag(photo.tag).every((artist) => !isUnknown(artist) && artists.has(artist))) gone.add(photo.id);
    }
  }
  return gone;
}

/**
 * For each pin, the index of its place in walk-distances.json, or null when it
 * is not recorded there. The closest pairs are matched first and each place
 * serves one pin, so the order of the pins does not matter.
 * @param {{ lat: number, lon: number }[]} pins one category's pins
 * @param {{ category: string, lat: number, lon: number }[]} places
 * @param {string} category
 * @returns {(number | null)[]}
 */
export function matchPlaces(pins, places, category) {
  const pairs = [];
  pins.forEach((pin, i) => {
    places.forEach((place, j) => {
      if (place.category !== category) return;
      const metres = distanceM(pin, place);
      if (metres <= SAME_PLACE_M) pairs.push({ i, j, metres });
    });
  });
  pairs.sort((a, b) => a.metres - b.metres || a.j - b.j);
  const matched = pins.map(() => null);
  const used = new Set();
  for (const { i, j } of pairs) {
    if (matched[i] !== null || used.has(j)) continue;
    matched[i] = j;
    used.add(j);
  }
  return matched;
}

/**
 * Walking distance between two places, in metres: calculated, estimated when
 * one of them is not recorded, Infinity when they are too far apart to be in
 * the file.
 * @param {import("./route.mjs").RouteData} data
 * @returns {(a: import("./route.mjs").RoutePlace, b: import("./route.mjs").RoutePlace) => number}
 */
export function walkBetween({ recorded, distances }) {
  const rows = distances.map((row) => new Map(row));
  return (a, b) => {
    const i = recorded[a.category][a.index];
    const j = recorded[b.category][b.index];
    if (i === null || j === null) return estimate(a.at, b.at);
    return rows[Math.min(i, j)].get(Math.max(i, j)) ?? Infinity;
  };
}

/** Walking distance with nothing calculated, as from the visitor's position. */
export function estimate(a, b) {
  return lngLatDistanceM(a, b) * STRAIGHT_FACTOR;
}

/**
 * A loop from `start` through as many of the places as fit in 30 minutes, 2
 * minutes at each included, or null with fewer than 3 places. The same input
 * gives the same route.
 *
 * From a first place, adds the one that lengthens the loop least, uncrosses
 * the loop, and repeats while it fits. The first place is the nearest; if that
 * leads to fewer than 3, the next nearest is tried, and so on: the nearest can
 * be cut off from the others by a river.
 * @template {import("./route.mjs").RoutePlace} P
 * @param {[number, number]} start [lon, lat]
 * @param {P[]} places
 * @param {(a: P, b: P) => number} walk see walkBetween
 * @returns {{ stops: { place: P, metres: number }[], back: number, metres: number, minutes: number } | null}
 *   `metres` of a stop: from the one before; `back`: from the last to the start.
 */
export function suggestRoute(start, places, walk) {
  const fromStart = new Map(places.map((place) => [place, estimate(start, place.at)]));
  // null is the visitor's position, at both ends of the loop.
  const leg = (a, b) => {
    if (a === null) return b === null ? 0 : fromStart.get(b);
    return b === null ? fromStart.get(a) : walk(a, b);
  };
  const lengthOf = (loop) => loop.slice(1).reduce((sum, place, i) => sum + leg(loop[i], place), 0);
  const minutesOf = (loop) => lengthOf(loop) / METRES_PER_MINUTE + (loop.length - 2) * MINUTES_PER_PLACE;

  const loopFrom = (first) => {
    let loop = [null, first, null];
    const left = new Set(places);
    left.delete(first);
    for (;;) {
      let best = null;
      for (const place of left) {
        for (let i = 1; i < loop.length; i++) {
          const extra = leg(loop[i - 1], place) + leg(place, loop[i]) - leg(loop[i - 1], loop[i]);
          if (best === null || extra < best.extra) best = { extra, place, i };
        }
      }
      if (best === null) return loop;
      const longer = uncross([...loop.slice(0, best.i), best.place, ...loop.slice(best.i)], leg);
      if (!(minutesOf(longer) <= ROUTE_MINUTES)) return loop;
      loop = longer;
      left.delete(best.place);
    }
  };

  const nearestFirst = [...places].sort((a, b) => fromStart.get(a) - fromStart.get(b));
  for (const first of nearestFirst) {
    if (minutesOf([null, first, null]) > ROUTE_MINUTES) return null;
    const loop = loopFrom(first);
    if (loop.length - 2 < MIN_PLACES) continue;
    const stops = loop.slice(1, -1).map((place, i) => ({ place, metres: leg(loop[i], place) }));
    return { stops, back: leg(loop.at(-2), null), metres: lengthOf(loop), minutes: minutesOf(loop) };
  }
  return null;
}

// Reverses a part of the loop as long as that shortens it (2-opt).
function uncross(loop, leg) {
  for (let i = 1; i < loop.length - 2; i++) {
    for (let j = i + 1; j < loop.length - 1; j++) {
      const now = leg(loop[i - 1], loop[i]) + leg(loop[j], loop[j + 1]);
      const reversed = leg(loop[i - 1], loop[j]) + leg(loop[i], loop[j + 1]);
      if (reversed < now - 0.01) {
        return uncross([...loop.slice(0, i), ...loop.slice(i, j + 1).reverse(), ...loop.slice(j + 1)], leg);
      }
    }
  }
  return loop;
}
