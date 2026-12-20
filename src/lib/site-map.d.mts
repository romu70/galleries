import type { GeoPoint, MapWall, MapWork, Pin } from "./artist-map.mjs";

export interface SiteMapPins<S extends MapWork, F extends MapWork> {
  streetart: Pin<S>[];
  fonts: Pin<F>[];
}

export interface PinFeature {
  type: "Feature";
  geometry: { type: "Point"; coordinates: [number, number] };
  properties: { pin: number; photos: number };
}

export interface PinFeatureCollection {
  type: "FeatureCollection";
  features: PinFeature[];
}

export function buildSiteMapPins<S extends MapWork, F extends MapWork>(
  content: { streetarts: S[]; fonts: F[]; walls: MapWall[] },
  options?: { radiusM?: number },
): SiteMapPins<S, F>;
export function toFeatureCollection(pins: (GeoPoint & { photos: unknown[] })[]): PinFeatureCollection;
export function siteBounds(...pinLists: GeoPoint[][]): [[number, number], [number, number]] | null;
export function filterPins<P>(pins: { photos: P[] }[], matchesPhoto: (photo: P) => boolean): { index: number; photos: P[] }[];
