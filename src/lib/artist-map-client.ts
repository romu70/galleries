// Browser side of the artist map (docs/artist-map-plan.md, PR 2). Loaded with
// the page, but maplibre-gl, its CSS, its worker, the style and the tiles are
// only fetched when initArtistMap() runs (D6).

export interface ArtistMapPhoto {
  id: string;
  date: string;
  dateText: string;
  thumb: string;
}

export interface ArtistMapData {
  bounds: [[number, number], [number, number]] | null;
  galleryUrl: string;
  maplibreLocale: Record<string, string>;
  pins: { lat: number; lon: number; photos: ArtistMapPhoto[] }[];
}

// D8: OpenFreeMap dark, background recoloured to the page colour. Fallback if
// the screenshot review rejects it: "https://tiles.openfreemap.org/styles/positron".
const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
const PAGE_BACKGROUND = "#303030";
const MAX_ZOOM_ON_OPEN = 16;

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

export async function initArtistMap(section: HTMLElement, data: ArtistMapData): Promise<void> {
  const container = section.querySelector<HTMLElement>(".artist-map-canvas");
  if (!container || !data.bounds || data.pins.length === 0) {
    section.hidden = true;
    return;
  }

  // D15: only a style load failure or a failed map init hides the section.
  const hide = (reason: unknown) => {
    console.warn("[artist-map] map hidden:", reason);
    section.hidden = true;
  };

  let maplibregl: typeof import("maplibre-gl");
  let style: { layers?: { id: string; type: string; paint?: Record<string, unknown> }[] };
  try {
    const [lib, worker, response] = await Promise.all([
      import("maplibre-gl"),
      // ?worker&url bundles the worker into a .js file: MapLibre starts it as a
      // module worker, which needs a JavaScript MIME type, and hosts may not
      // serve .mjs as JavaScript.
      import("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url"),
      fetch(STYLE_URL),
      // ?url, then a <link>: a plain CSS import would be hoisted into the
      // <head> of every artist page by Astro, before the visitor scrolls (D6).
      import("maplibre-gl/dist/maplibre-gl.css?url").then((css) => loadStylesheet(css.default)),
    ]);
    if (!response.ok) throw new Error(`style HTTP ${response.status}`);
    style = await response.json();
    maplibregl = lib;
    maplibregl.setWorkerUrl(worker.default);
  } catch (error) {
    hide(error);
    return;
  }

  for (const layer of style.layers ?? []) {
    if (layer.type === "background") layer.paint = { ...layer.paint, "background-color": PAGE_BACKGROUND };
  }

  let map: InstanceType<typeof maplibregl.Map>;
  try {
    map = new maplibregl.Map({
      container,
      style: style as never,
      bounds: data.bounds,
      fitBoundsOptions: { padding: 48, maxZoom: MAX_ZOOM_ON_OPEN },
      // D5: one finger / plain wheel scroll the page.
      cooperativeGestures: true,
      locale: data.maplibreLocale,
      attributionControl: { compact: false },
    });
  } catch (error) {
    hide(error);
    return;
  }

  // D15: tile, glyph or sprite errors leave a working map with gaps. Handling
  // the event keeps MapLibre from logging each one as an uncaught error.
  map.on("error", (event) => console.debug("[artist-map]", event.error?.message));

  for (const pin of data.pins) {
    new maplibregl.Marker({ color: "#f5c24c" }).setLngLat([pin.lon, pin.lat]).addTo(map);
  }
}
