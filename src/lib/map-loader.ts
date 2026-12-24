// Loading and helpers shared by the site's maps (docs/map-plan.md, PR 2, D11):
// the artist map (docs/artist-map-plan.md) and the map of every photo.
// Importing this module loads nothing: maplibre-gl, its CSS, its worker and
// the style are only fetched when loadMapLibre() runs (artist-map plan D6).

export type MapLibre = typeof import("maplibre-gl");
export type MapInstance = InstanceType<MapLibre["Map"]>;

/** Closest zoom a map frames its pins at. */
export const MAX_ZOOM_ON_OPEN = 16;

export interface MapStyle {
  layers?: { id: string; type: string; paint?: Record<string, unknown> }[];
}

export interface LoadedMapLibre {
  maplibregl: MapLibre;
  style: MapStyle;
}

// Artist-map plan D8: OpenFreeMap dark, background recoloured to the page
// colour. Fallback if the screenshot review rejects it:
// "https://tiles.openfreemap.org/styles/positron".
export const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
export const PAGE_BACKGROUND = "#303030";

function loadStylesheet(href: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => reject(new Error(`stylesheet ${href} failed to load`));
    document.head.append(link);
  });
}

/**
 * Loads maplibre-gl, its worker and CSS, and the style, with the background
 * layer recoloured to the page colour. Rejects if any of them fails: the
 * caller decides what to show instead (artist-map plan D15, map plan D16).
 */
export async function loadMapLibre(): Promise<LoadedMapLibre> {
  const [maplibregl, worker, response] = await Promise.all([
    import("maplibre-gl"),
    // ?worker&url bundles the worker into a .js file: MapLibre starts it as a
    // module worker, which needs a JavaScript MIME type, and hosts may not
    // serve .mjs as JavaScript.
    import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
    fetch(STYLE_URL),
    // ?url, then a <link>: a plain CSS import would be hoisted by Astro into
    // the <head> of every page that uses a map, before the map is needed.
    import("maplibre-gl/dist/maplibre-gl.css?url").then((css) => loadStylesheet(css.default)),
  ]);
  if (!response.ok) throw new Error(`style HTTP ${response.status}`);
  const style: MapStyle = await response.json();
  maplibregl.setWorkerUrl(worker.default);
  for (const layer of style.layers ?? []) {
    if (layer.type === "background") layer.paint = { ...layer.paint, "background-color": PAGE_BACKGROUND };
  }
  return { maplibregl, style };
}

interface PannableMap {
  getContainer(): HTMLElement;
  panBy(offset: [number, number], options?: { duration?: number }): unknown;
}

// A popup opened near the edge of the map is cut off (on a phone the map is
// narrow and low): move the map so the whole popup is inside it.
export function panToFit(map: PannableMap, popup: HTMLElement | undefined): void {
  if (!popup) return;
  const margin = 12;
  // Keep clear of the attribution bar at the bottom.
  const attribution = map.getContainer().querySelector(".maplibregl-ctrl-bottom-right")?.getBoundingClientRect().height ?? 0;
  const box = map.getContainer().getBoundingClientRect();
  const rect = popup.getBoundingClientRect();
  // Negative: move the map content right/down; positive: left/up. The start
  // edge wins when the popup is larger than the map.
  const shift = (start: number, end: number, min: number, max: number, endMargin: number) =>
    start < min + margin ? start - min - margin : end > max - endMargin ? Math.min(end - max + endMargin, start - min - margin) : 0;
  const dx = shift(rect.left, rect.right, box.left, box.right, margin);
  const dy = shift(rect.top, rect.bottom, box.top, box.bottom, margin + attribution);
  if (dx === 0 && dy === 0) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  map.panBy([dx, dy], { duration: reduceMotion ? 0 : 300 });
}
