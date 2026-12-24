import type { GeoPoint } from "./artist-map.mjs";
import type { LngLat } from "./site-map.mjs";

type Category = "streetart" | "fonts";

/** A pin of the map: `index` in its category, `at` in [lon, lat] order. */
export interface RoutePlace {
  category: Category;
  index: number;
  at: LngLat;
}

/** What /route-data.json holds. */
export interface RouteData {
  attribution: string;
  /** Key of the pins that `recorded` is about (pins-version.ts). */
  pins: string;
  /** Per pin, its row in `distances`; null when it has none (not recorded). */
  recorded: Record<Category, (number | null)[]>;
  /** Row i: the rows after it within walking distance, as [row, metres]. */
  distances: [number, number][][];
}

export interface Route<P extends RoutePlace> {
  /** `metres`: walked from the stop before, or from the start. */
  stops: { place: P; metres: number }[];
  /** Metres from the last stop to the start. */
  back: number;
  metres: number;
  minutes: number;
}

export const ROUTE_MINUTES: number;
export const MINUTES_PER_PLACE: number;
export const MIN_PLACES: number;
export const METRES_PER_MINUTE: number;
export function paintedOver(photos: { id: string; pubDate: Date; tag: string; wall?: string | null }[]): Set<string>;
export function matchPlaces(pins: GeoPoint[], places: (GeoPoint & { category: string })[], category: Category): (number | null)[];
export function walkBetween(data: Pick<RouteData, "recorded" | "distances">): (a: RoutePlace, b: RoutePlace) => number;
export function estimate(a: LngLat, b: LngLat): number;
export function suggestRoute<P extends RoutePlace>(start: LngLat, places: P[], walk: (a: P, b: P) => number): Route<P> | null;
