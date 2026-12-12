// Browser side of the artist map (docs/artist-map-plan.md, PR 2). Loaded with
// the page, but maplibre-gl, its CSS, its worker, the style and the tiles are
// only fetched when initArtistMap() runs (D6).

export interface ArtistMapPhoto {
  id: string;
  date: string;
  dateText: string;
  thumb: string;
}

export interface ArtistMapPin {
  lat: number;
  lon: number;
  label: string;
  photos: ArtistMapPhoto[];
}

export interface ArtistMapData {
  bounds: [[number, number], [number, number]] | null;
  galleryUrl: string;
  seeInGallery: string;
  maplibreLocale: Record<string, string>;
  pins: ArtistMapPin[];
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
    const marker = new maplibregl.Marker({ color: "#f5c24c" }).setLngLat([pin.lon, pin.lat]);
    const element = marker.getElement();
    // D12: "3 photos"; set before addTo() so MapLibre keeps it. With a popup,
    // MapLibre makes the marker a focusable button that Enter/Space toggles.
    element.setAttribute("aria-label", pin.label);
    const content = popupContent(pin, data);
    // focusAfterOpen would focus the first link and skip the photo list: the
    // group is focused instead, so a screen reader reads "3 photos" and the list.
    const popup = new maplibregl.Popup({ offset: 30, maxWidth: "280px", className: "artist-map-popup", focusAfterOpen: false }).setDOMContent(
      content,
    );
    // MapLibre has no Escape handling: close, and give the focus back to the marker.
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      popup.remove();
      element.focus();
    };
    popup.on("open", () => {
      document.addEventListener("keydown", onKeydown);
      content.focus({ preventScroll: true });
      requestAnimationFrame(() => panToFit(map, popup.getElement()));
    });
    popup.on("close", () => document.removeEventListener("keydown", onKeydown));
    // addTo() before setPopup(): in maplibre-gl 6.22, addTo() calls remove(),
    // which drops the keypress listener setPopup() adds, so markers set up in
    // the other order do not open with Enter or Space.
    marker.addTo(map).setPopup(popup);
  }
}

// A popup opened near the edge of the map is cut off (on a phone the map is
// narrow and low): move the map so the whole popup is inside it.
function panToFit(map: { getContainer(): HTMLElement; panBy(offset: [number, number], options?: { duration?: number }): unknown }, popup: HTMLElement | undefined): void {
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

// D3, D12: photos newest first (thumbnail and date), one link to the gallery
// filtered on the artist. No place name.
function popupContent(pin: ArtistMapPin, data: ArtistMapData): HTMLElement {
  const root = document.createElement("div");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", pin.label);
  root.className = "popup-body";
  root.tabIndex = -1;

  const title = document.createElement("p");
  title.className = "popup-title";
  title.textContent = pin.label;

  const list = document.createElement("ul");
  list.className = "popup-photos";
  for (const photo of pin.photos) {
    const item = document.createElement("li");
    const image = document.createElement("img");
    image.src = photo.thumb;
    image.alt = ""; // the date next to it says what it is
    image.width = 64;
    image.height = 48;
    image.loading = "lazy";
    image.decoding = "async";
    const time = document.createElement("time");
    time.dateTime = photo.date;
    time.textContent = photo.dateText;
    item.append(image, time);
    list.append(item);
  }

  const link = document.createElement("a");
  link.className = "popup-link";
  link.href = data.galleryUrl;
  link.textContent = data.seeInGallery;

  root.append(title, list, link);
  return root;
}
