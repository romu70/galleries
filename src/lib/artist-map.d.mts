export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface MapWork {
  id: string;
  pubDate: Date | string | number;
  geo: string;
  wall?: string | null;
}

export interface MapWall {
  id: string;
  lat?: number;
  lon?: number;
}

export interface Pin<W extends MapWork = MapWork> extends GeoPoint {
  wallId?: string;
  photos: W[];
}

export const DEFAULT_RADIUS_M: number;
export function parseGeo(geo: string | null | undefined): GeoPoint | null;
export function distanceM(a: GeoPoint, b: GeoPoint): number;
export function buildPins<W extends MapWork>(works: W[], walls: MapWall[], options?: { radiusM?: number }): Pin<W>[];
export function hasPins(works: MapWork[], walls: MapWall[]): boolean;
export function bounds(pins: GeoPoint[]): [[number, number], [number, number]] | null;
