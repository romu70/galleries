import type { GeoPoint } from "./artist-map.mjs";

/**
 * A short key of the map's pins and their order, at build time. The map screen
 * and /route-data.json name pins by index, so the distances only fit the map
 * when both hold the same key: an app left open during a deploy has older pins.
 */
export function pinsVersion(pins: { streetart: GeoPoint[]; fonts: GeoPoint[] }): string {
  const positions = JSON.stringify([pins.streetart, pins.fonts].map((list) => list.map(({ lat, lon }) => [lat, lon])));
  let hash = 0x811c9dc5; // FNV-1a, 32 bits
  for (let i = 0; i < positions.length; i++) hash = Math.imul(hash ^ positions.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16);
}
