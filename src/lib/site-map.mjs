// Data for the map of every photo (docs/map-plan.md, PR 1: D2, D3, D13; the
// filters: docs/map-phase2-plan.md, PR 3, D13). Pure functions, imported by the map page at build time (types in site-map.d.mts)
// and by scripts/site-map.test.mjs. Grouping is the artist map's buildPins.

import { bounds, buildPins, distanceM } from "./artist-map.mjs";

/**
 * Pins per category. Street art: one pin per wall, other photos grouped within
 * 15 m, walls first (D2). Fonts: the same rule with no walls (D3). The two
 * categories are grouped separately, so a pin never mixes them (D3).
 * @template S, F
 * @param {{ streetarts: S[], fonts: F[], walls: { id: string, lat?: number, lon?: number }[] }} content
 * @param {{ radiusM?: number }} [options]
 */
export function buildSiteMapPins({ streetarts, fonts, walls }, options) {
  return {
    streetart: buildPins(streetarts, walls, options),
    fonts: buildPins(fonts, [], options),
  };
}

/**
 * GeoJSON points for a MapLibre source, one per pin, in [lon, lat] order.
 * `pin` is the pin's index in the list (the page data holds its photos),
 * `photos` its number of photos.
 * @param {{ lat: number, lon: number, photos: unknown[] }[]} pins
 */
export function toFeatureCollection(pins) {
  return {
    type: "FeatureCollection",
    features: pins.map((pin, index) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [pin.lon, pin.lat] },
      properties: { pin: index, photos: pin.photos.length },
    })),
  };
}

/**
 * Bounding box over every pin of every list given ([[west, south], [east, north]]),
 * or null when there is no pin.
 * @param {...{ lat: number, lon: number }[]} pinLists
 */
export function siteBounds(...pinLists) {
  return bounds(pinLists.flat());
}

/**
 * Phase 2 D13: the pins that keep at least one photo matching the filters,
 * with only those photos, in the same order. Pins are not regrouped: `index`
 * is the pin's index in `pins` (its feature's `pin` property).
 * @template P
 * @param {{ photos: P[] }[]} pins
 * @param {(photo: P) => boolean} matchesPhoto
 * @returns {{ index: number, photos: P[] }[]}
 */
export function filterPins(pins, matchesPhoto) {
  const kept = [];
  pins.forEach((pin, index) => {
    const photos = pin.photos.filter(matchesPhoto);
    if (photos.length > 0) kept.push({ index, photos });
  });
  return kept;
}

/**
 * Distance in metres between two [lon, lat] positions, the order of GeoJSON
 * and MapLibre.
 * @param {[number, number]} a
 * @param {[number, number]} b
 */
export function lngLatDistanceM(a, b) {
  return distanceM({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] });
}

/**
 * The places with their distance from `from`, nearest first. Places at the
 * same distance keep their order.
 * @template {{ at: [number, number] }} P
 * @param {[number, number]} from
 * @param {P[]} places
 * @returns {{ place: P, metres: number }[]}
 */
export function sortByDistance(from, places) {
  return places.map((place) => ({ place, metres: lngLatDistanceM(from, place.at) })).sort((a, b) => a.metres - b.metres);
}
