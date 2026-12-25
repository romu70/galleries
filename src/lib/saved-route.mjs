// The route kept on the device while it is walked (docs/route-plan.md, D12,
// D13, PR 5): its works, the one reached, the map's filters and the time; never
// a position. Used by the home and map screens, tested by scripts/route.test.mjs
// (types in saved-route.d.mts).
import { MIN_PLACES } from "./route.mjs";

export const KEEP_MS = 3 * 60 * 60 * 1000; // after the last step
const KEY = "route";
const FILTERS = ["artist", "q", "show"];

const isText = (value) => typeof value === "string";
const isWork = (work) => Array.isArray(work) && work.length === 2 && work.every(isText);

/** The filters in the address of the map; null when off. */
export function filtersOf(search) {
  const params = new URLSearchParams(search);
  const filters = Object.fromEntries(FILTERS.map((name) => [name, params.get(name)]));
  // The map ignores any other value, and takes it out of the address.
  if (!["streetart", "fonts"].includes(filters.show)) filters.show = null;
  return filters;
}

/** The address part that brings those filters back: "?artist=ador", or "". */
export function searchOf(filters) {
  const params = new URLSearchParams(FILTERS.flatMap((name) => (filters[name] === null ? [] : [[name, filters[name]]])));
  return params.size > 0 ? `?${params}` : "";
}

/** The saved route of a text; null when it is unreadable or too old. */
export function parseSaved(text, now) {
  try {
    const { works, step, filters, time } = JSON.parse(text);
    const readable =
      Array.isArray(works) && works.length >= MIN_PLACES && works.every(isWork) &&
      Number.isInteger(step) && step >= 0 &&
      FILTERS.every((name) => filters[name] === null || isText(filters[name])) &&
      Number.isFinite(time);
    // A time to come: the device's clock was changed.
    return readable && time <= now && now - time < KEEP_MS ? { works, step, filters, time } : null;
  } catch {
    return null;
  }
}

/** The route kept on this device; one that is too old or unreadable is erased. */
export function readSaved() {
  try {
    const text = localStorage.getItem(KEY);
    if (text === null) return null;
    const saved = parseSaved(text, Date.now());
    if (!saved) localStorage.removeItem(KEY);
    return saved;
  } catch {
    return null; // the browser refuses storage
  }
}

/** Keeps a route and its step, with the filters of the current address. */
export function writeSaved(works, step) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ works, step, filters: filtersOf(location.search), time: Date.now() }));
  } catch {
    // The browser refuses storage: the route works without being kept.
  }
}

export function eraseSaved() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}

/**
 * The saved works found again among the places of today's map: a work that is
 * no longer there, or painted over since, is skipped, and two works that now
 * share a place count once. When the work reached is skipped, the next one is
 * current; after the last work, it is the last one, as the start is not kept.
 * Null with fewer than 3 places left.
 */
export function resume({ works, step }, places) {
  const byWork = new Map(places.flatMap((place) => place.photos.map((photo) => [`${place.category} ${photo.id}`, { place, photo }])));
  const found = works.map(([category, id]) => {
    const work = byWork.get(`${category} ${id}`);
    return work && !work.photo.gone ? work : null;
  });
  const stops = found.filter((work, i) => work && found.findIndex((other) => other?.place === work.place) === i);
  if (stops.length < MIN_PLACES) return null;
  const reached = found.find((work, i) => i >= step && work);
  return { stops, step: reached ? stops.findIndex(({ place }) => place === reached.place) : stops.length - 1 };
}
