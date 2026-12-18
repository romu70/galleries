// Data for the map of every photo (docs/map-plan.md, PR 1: D2, D3, D13). Pure
// functions, imported by the map page at build time (types in site-map.d.mts)
// and by scripts/site-map.test.mjs. Grouping is the artist map's buildPins.

import { bounds, buildPins } from "./artist-map.mjs";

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
