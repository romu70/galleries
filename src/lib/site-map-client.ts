// Browser side of the map of every photo (docs/map-plan.md, PR 3 and 4;
// near me, the category toggle and the filters: docs/map-phase2-plan.md,
// PR 1 to 3).
// Street art as circles, fonts as diamonds (D4, D5), each category in its own
// clustered source so a bubble keeps its shape and colour (D6). Pins are drawn
// by the map, not as DOM markers (D8); a click on a pin opens its popup (D7).

import { filterPins, type PinFeatureCollection } from "./site-map.mjs";
import { matches, tokenize } from "./gallery-search.mjs";
import { normalizeName } from "./artist-name.mjs";
import { loadMapLibre, panToFit, type MapLibre, type MapStyle } from "./map-loader";

export interface PopupPhoto {
  url: string;
  date: string;
  dateText: string;
  thumb: string;
  // Street art only (phase 2 D11): the photo's tag and normalised haystack.
  tag?: string;
  search?: string;
}

export interface PopupPin {
  label: string;
  place: string;
  photos: PopupPhoto[];
}

export interface SiteMapData {
  bounds: [[number, number], [number, number]] | null;
  // D7: index i is the popup of the feature whose `pin` property is i.
  popups: { streetart: PopupPin[]; fonts: PopupPin[] };
  streetart: PinFeatureCollection;
  fonts: PinFeatureCollection;
  maplibreLocale: Record<string, string>;
  locate: { label: string; nearest: string; unavailable: string; noPin: string };
  // Nearby list (docs/nearby-plan.md, D6, D9).
  nearby: { link: string; unknownArtist: string; font: string };
  // Phase 2 PR 3: tag value → visible artist (Gallery.astro's map) and strings.
  artistLinks: Record<string, { slug: string; name: string }>;
  filter: {
    artist: string;
    search: string;
    unknown: string;
    pinOne: string;
    pinOther: string;
    // The legend's count and what a change announces (consistent with the
    // filters, review of PR 3).
    placesOne: string;
    placesOther: string;
    streetart: string;
    fonts: string;
    empty: string;
  };
}

// What the map shows: every pin, or the pins matching the filters (phase 2
// D13). A popup is undefined for a pin the filters leave out.
interface View {
  streetart: PinFeatureCollection;
  popups: { streetart: (PopupPin | undefined)[]; fonts: PopupPin[] };
}

// Phase 2 D8–D10: which categories are shown; at least one stays shown.
type Shown = Record<"streetart" | "fonts", boolean>;

// D4, D5: the legend in MapPage.astro uses the same values.
const STREETART_COLOUR = "#f5c24c";
const FONTS_COLOUR = "#c39bf5";
const OUTLINE = "#111111";
const COUNT_FONT = ["Noto Sans Regular"]; // the only text font of the OpenFreeMap styles
const MAX_ZOOM_ON_OPEN = 16;
// D6: bubbles until zoom 15; from 16 every pin is shown.
const CLUSTER = { cluster: true, clusterRadius: 40, clusterMaxZoom: 15 };
// Where both categories meet in a town, a fonts bubble or pin would hide the
// street-art count: below the zoom where bubbles end, both are drawn this many
// pixels apart, street art to the left, fonts to the right (D22). From zoom
// 16, pins are at their exact position.
const BUBBLE_SHIFT = 18;
const shiftBelowPins = (dx: number) => ["step", ["zoom"], ["literal", [dx, 0]], CLUSTER.clusterMaxZoom + 1, ["literal", [0, 0]]];

const CATEGORIES = {
  streetart: { source: "streetart", pin: "streetart-pin", bubble: "streetart-bubble", layers: ["streetart-pin", "streetart-bubble", "streetart-count"] },
  fonts: { source: "fonts", pin: "fonts-pin", bubble: "fonts-bubble", layers: ["fonts-pin", "fonts-bubble"] },
} as const;
type Category = keyof typeof CATEGORIES;
// Layers a click can hit, top first (the order they are drawn in, reversed).
const CLICKABLE = ["fonts-bubble", "fonts-pin", "streetart-bubble", "streetart-pin"];
const categoryOf = (layerId: string): Category => (layerId.startsWith("fonts") ? "fonts" : "streetart");
// Phase 2 D23: with one category shown nothing needs to stand aside, so the
// shift is 0 (set by setShift, from the toggle).
let shifted = true;
const shiftOf = (category: Category) => (!shifted ? 0 : category === "streetart" ? -BUBBLE_SHIFT : BUBBLE_SHIFT);

function setShift(map: MapInstance, on: boolean): void {
  shifted = on;
  const sa = on ? -BUBBLE_SHIFT : 0;
  const fo = on ? BUBBLE_SHIFT : 0;
  map.setPaintProperty("streetart-pin", "circle-translate", shiftBelowPins(sa) as never);
  map.setPaintProperty("streetart-bubble", "circle-translate", [sa, 0]);
  map.setPaintProperty("streetart-count", "text-translate", [sa, 0]);
  map.setPaintProperty("fonts-pin", "icon-translate", shiftBelowPins(fo) as never);
  map.setPaintProperty("fonts-bubble", "icon-translate", [fo, 0]);
  map.setPaintProperty("fonts-bubble", "text-translate", [fo, 0]);
}

type MapInstance = InstanceType<MapLibre["Map"]>;
type LngLat = [number, number];

// Coordinates of a point feature from a query or an event (both sources hold points only).
function pointOf(feature: { geometry: unknown }): [number, number] {
  return (feature.geometry as { coordinates: [number, number] }).coordinates;
}

// A diamond with a dark outline, drawn at the screen's pixel ratio.
function diamond(size: number, fill: string) {
  const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size * ratio;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2D canvas");
  context.scale(ratio, ratio);
  const middle = size / 2;
  const edge = 1.5;
  context.beginPath();
  context.moveTo(middle, edge);
  context.lineTo(size - edge, middle);
  context.lineTo(middle, size - edge);
  context.lineTo(edge, middle);
  context.closePath();
  context.fillStyle = fill;
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = OUTLINE;
  context.stroke();
  return { image: context.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: ratio };
}

function addLayers(map: MapInstance, streetart: PinFeatureCollection, fonts: PinFeatureCollection): void {
  const pin = diamond(20, FONTS_COLOUR);
  const bubble = diamond(42, FONTS_COLOUR);
  map.addImage("fonts-pin", pin.image, { pixelRatio: pin.pixelRatio });
  map.addImage("fonts-bubble", bubble.image, { pixelRatio: bubble.pixelRatio });

  map.addSource("streetart", { type: "geojson", data: streetart, ...CLUSTER });
  map.addSource("fonts", { type: "geojson", data: fonts, ...CLUSTER });

  const isBubble = ["has", "point_count"] as const;
  const isPin = ["!", ["has", "point_count"]] as const;
  const count = {
    "text-field": ["get", "point_count_abbreviated"],
    "text-font": COUNT_FONT,
    "text-size": 13,
    "text-allow-overlap": true,
    "text-ignore-placement": true,
  };

  // Street art below, fonts above (plan section 9, overlapping pins), then
  // the street-art counts.
  map.addLayer({
    id: "streetart-pin",
    type: "circle",
    source: "streetart",
    filter: isPin as never,
    paint: {
      "circle-color": STREETART_COLOUR,
      "circle-radius": 7,
      "circle-stroke-width": 2,
      "circle-stroke-color": OUTLINE,
      "circle-translate": shiftBelowPins(-BUBBLE_SHIFT) as never,
    },
  });
  map.addLayer({
    id: "streetart-bubble",
    type: "circle",
    source: "streetart",
    filter: isBubble as never,
    paint: {
      "circle-color": STREETART_COLOUR,
      "circle-radius": 17,
      "circle-stroke-width": 2,
      "circle-stroke-color": OUTLINE,
      "circle-translate": [-BUBBLE_SHIFT, 0],
    },
  });
  map.addLayer({
    id: "fonts-pin",
    type: "symbol",
    source: "fonts",
    filter: isPin as never,
    layout: { "icon-image": "fonts-pin", "icon-allow-overlap": true, "icon-ignore-placement": true },
    paint: { "icon-translate": shiftBelowPins(BUBBLE_SHIFT) as never },
  });
  map.addLayer({
    id: "fonts-bubble",
    type: "symbol",
    source: "fonts",
    filter: isBubble as never,
    layout: { "icon-image": "fonts-bubble", "icon-allow-overlap": true, "icon-ignore-placement": true, ...count } as never,
    paint: { "text-color": OUTLINE, "icon-translate": [BUBBLE_SHIFT, 0], "text-translate": [BUBBLE_SHIFT, 0] },
  });
  // Last, so a font pin never hides a street-art count.
  map.addLayer({
    id: "streetart-count",
    type: "symbol",
    source: "streetart",
    filter: isBubble as never,
    layout: count as never,
    paint: { "text-color": OUTLINE, "text-translate": [-BUBBLE_SHIFT, 0] },
  });
}

type Popup = InstanceType<MapLibre["Popup"]>;

// Where a pin or bubble is drawn, in screen pixels: shifted while bubbles exist (D22).
function drawnPoint(map: MapInstance, category: Category, lngLat: [number, number]): { x: number; y: number } {
  const point = map.project(lngLat);
  const shift = map.getZoom() < CLUSTER.clusterMaxZoom + 1 ? shiftOf(category) : 0;
  return { x: point.x + shift, y: point.y };
}

// D7: photos newest first (thumbnail and date), each a link to its photo
// page, under the number of photos and the place.
function popupContent(pin: PopupPin): HTMLElement {
  const root = document.createElement("div");
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", `${pin.label}, ${pin.place}`);
  root.className = "popup-body";
  root.tabIndex = -1;

  const title = document.createElement("p");
  title.className = "popup-title";
  title.textContent = pin.label;
  const place = document.createElement("p");
  place.className = "popup-place";
  place.textContent = pin.place;

  const list = document.createElement("ul");
  list.className = "popup-photos";
  for (const photo of pin.photos) {
    const item = document.createElement("li");
    const link = document.createElement("a");
    link.href = photo.url;
    const image = document.createElement("img");
    image.src = photo.thumb;
    image.alt = ""; // the date in the link says which photo it is
    image.width = 64;
    image.height = 48;
    image.loading = "lazy";
    image.decoding = "async";
    const time = document.createElement("time");
    time.dateTime = photo.date;
    time.textContent = photo.dateText;
    link.append(image, time);
    item.append(link);
    list.append(item);
  }
  root.append(title, place, list);
  return root;
}

// One handler for every clickable layer, so a click on overlapping features
// acts on the topmost only: a bubble zooms in (D6), a pin opens its popup (D7).
// Returns a function that closes the open popup if it shows a category.
function handleClicks(map: MapInstance, maplibregl: MapLibre, view: View): (category: Category) => void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let open: Popup | undefined;
  let openCategory: Category | undefined;

  map.on("click", async (event) => {
    const feature = map.queryRenderedFeatures(event.point, { layers: CLICKABLE })[0];
    if (!feature) return;
    const category = categoryOf(feature.layer.id);
    const props = feature.properties ?? {};
    const lngLat = pointOf(feature);

    if (typeof props.cluster_id === "number") {
      const source = map.getSource(CATEGORIES[category].source) as { getClusterExpansionZoom(id: number): Promise<number> } | undefined;
      if (!source) return;
      const zoom = await source.getClusterExpansionZoom(props.cluster_id);
      map.easeTo({ center: lngLat, zoom, duration: reduceMotion ? 0 : 500 });
      return;
    }

    const pin = view.popups[category][props.pin as number];
    if (!pin) return;
    open?.remove();
    const content = popupContent(pin);
    const at = drawnPoint(map, category, lngLat);
    // focusAfterOpen would focus the first link and skip the title: the group
    // is focused instead, so a screen reader reads "3 photos, Nantes" first.
    const popup = new maplibregl.Popup({ offset: 14, maxWidth: "300px", className: "site-map-popup", focusAfterOpen: false })
      .setLngLat(map.unproject([at.x, at.y]))
      .setDOMContent(content);
    // MapLibre has no Escape handling: close, and give the focus to the map.
    const onKeydown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== "Escape") return;
      popup.remove();
      map.getCanvas().focus();
    };
    popup.on("open", () => {
      document.addEventListener("keydown", onKeydown);
      content.focus({ preventScroll: true });
      requestAnimationFrame(() => panToFit(map, popup.getElement()));
    });
    popup.on("close", () => {
      document.removeEventListener("keydown", onKeydown);
      if (open === popup) open = undefined;
    });
    open = popup;
    openCategory = category;
    popup.addTo(map);
  });

  map.on("mousemove", (event) => {
    const hit = map.queryRenderedFeatures(event.point, { layers: CLICKABLE }).length > 0;
    map.getCanvas().style.cursor = hit ? "pointer" : "";
  });
  return (category) => {
    if (openCategory === category) open?.remove();
  };
}

// D18: for the CI check (scripts/check-map.mjs), on each idle: per category,
// the pins on screen plus the photo-pin counts of the bubbles on screen; the
// zoom; where one bubble is, and per category one pin that a click reaches
// (topmost at its position), in CSS pixels from the map's top left.
function report(map: MapInstance, section: HTMLElement): void {
  let bubble: string | undefined;
  const reachable: Partial<Record<Category, string>> = {};
  for (const category of Object.keys(CATEGORIES) as Category[]) {
    const { pin, bubble: bubbleLayer } = CATEGORIES[category];
    const seen = new Set<string>();
    let total = 0;
    for (const feature of map.queryRenderedFeatures({ layers: [pin, bubbleLayer] })) {
      const props = feature.properties ?? {};
      const key = typeof props.cluster_id === "number" ? `c${props.cluster_id}` : `p${props.pin}`;
      if (seen.has(key)) continue; // a feature can be returned once per tile
      seen.add(key);
      total += typeof props.point_count === "number" ? props.point_count : 1;
      const point = drawnPoint(map, category, pointOf(feature));
      if (!bubble && typeof props.cluster_id === "number") {
        bubble = `${category},${Math.round(point.x)},${Math.round(point.y)}`;
      }
      if (!reachable[category] && typeof props.pin === "number") {
        const top = map.queryRenderedFeatures([point.x, point.y], { layers: CLICKABLE })[0];
        if (top?.layer.id === pin && top.properties?.pin === props.pin) reachable[category] = `${props.pin},${Math.round(point.x)},${Math.round(point.y)}`;
      }
    }
    section.dataset[`rendered${category === "streetart" ? "Streetart" : "Fonts"}`] = String(total);
  }
  section.dataset.zoom = map.getZoom().toFixed(2);
  const center = map.getCenter();
  section.dataset.center = `${center.lng.toFixed(6)},${center.lat.toFixed(6)}`;
  section.dataset.bounds = map
    .getBounds()
    .toArray()
    .flat()
    .map((value) => value.toFixed(6))
    .join(",");
  section.dataset.bubble = bubble ?? "";
  section.dataset.pinStreetart = reachable.streetart ?? "";
  section.dataset.pinFonts = reachable.fonts ?? "";
  section.dataset.state = "ready";
}

// Near me (phase 2 D5–D7, D15) ------------------------------------------------

const DOT_COLOUR = "#1a73e8";
const NEAREST_FRAMED = 3;
// Nearby plan D7, D10: the list's first length and step, and how far the dot
// moves before the list and the message are measured again.
const NEARBY_STEP = 10;
const RESORT_METRES = 25;
const EARTH_RADIUS = 6371008.8; // metres, mean radius
const LOCATE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></svg>';

export function distanceInMetres([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(a)));
}

// D7: metres under 1 km, km with one decimal above, in the page's number format.
// Rounded first, so 999.6 m reads "1.0 km", not "1,000 m".
function formatDistance(metres: number, locale: string): string {
  const rounded = Math.round(metres);
  if (rounded < 1000) return new Intl.NumberFormat(locale, { style: "unit", unit: "meter", maximumFractionDigits: 0 }).format(rounded);
  return new Intl.NumberFormat(locale, { style: "unit", unit: "kilometer", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(metres / 1000);
}

// D15: the pins of the categories shown, filters applied, with what finds
// their popup (the feature's `pin` property) for the nearby list.
interface ShownPlace {
  category: Category;
  index: number;
  at: LngLat;
}
function shownPlaces(data: SiteMapData, view: View, shown: Shown): ShownPlace[] {
  const of = (category: Category, collection: PinFeatureCollection) =>
    collection.features.map((feature) => ({ category, index: feature.properties.pin, at: pointOf(feature) }));
  return [...(shown.streetart ? of("streetart", view.streetart) : []), ...(shown.fonts ? of("fonts", data.fonts) : [])];
}

// The accuracy circle in pixels at every zoom: metres / (metres per pixel).
function haloRadius(accuracy: number, lat: number) {
  const metresPerPixelAtZoom0 = (2 * Math.PI * 6378137 * Math.cos((lat * Math.PI) / 180)) / 512;
  return ["interpolate", ["exponential", 2], ["zoom"], 0, accuracy / metresPerPixelAtZoom0, 22, (accuracy / metresPerPixelAtZoom0) * 2 ** 22];
}

// Nearby list (docs/nearby-plan.md): below the map, the places shown (D4),
// nearest first from where the list was last sorted (D10), NEARBY_STEP at a
// time (D7). Each item is a link to its newest photo's page (D7) with that
// photo's thumbnail, who made it, the category shape, the photo count and
// the distance (D6). A re-sort keeps the focused item focused and waits while
// a pointer is down on the list; "Show 10 more" focuses the first new item
// (D8). For check-map.mjs: data-places ("category:index,…") and data-from.
function createNearby(mapSection: HTMLElement, data: SiteMapData, placesShown: () => ShownPlace[], popupOf: (place: ShownPlace) => PopupPin | undefined) {
  const locale = document.documentElement.lang || "en";
  const section = document.getElementById("nearby");
  const list = section?.querySelector<HTMLOListElement>(".nearby-list");
  const more = section?.querySelector<HTMLButtonElement>(".nearby-more");
  const link = mapSection.querySelector<HTMLAnchorElement>(".site-map-nearby-link");
  // While the list is shown, the message line links to it instead of "About
  // your position", which follows the list: three items would take three
  // lines on a phone in French (phase 2 D7: at most two).
  const aboutLink = mapSection.querySelector<HTMLAnchorElement>('.site-map-message a[href="#about-position"]');
  let limit = NEARBY_STEP;
  let from: LngLat | undefined;
  let pointerDown = false;
  let pending = false;

  const artistName = (tag: string) =>
    tag.toLowerCase() === "unknown" ? data.nearby.unknownArtist : (data.artistLinks[tag]?.name ?? tag);
  const who = (place: ShownPlace, pin: PopupPin) => {
    if (place.category === "fonts") return data.nearby.font;
    const names = [...new Set(pin.photos.flatMap((photo) => tagsOf(photo.tag)).filter(Boolean).map(artistName))];
    // "Unknown artist" only when no artist is known.
    const known = names.filter((name) => name !== data.nearby.unknownArtist);
    return (known.length > 0 ? known : names).join(", ") || data.nearby.unknownArtist;
  };

  const item = (place: ShownPlace, pin: PopupPin, metres: number) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = pin.photos[0].url;
    a.dataset.place = `${place.category}:${place.index}`;
    const image = document.createElement("img");
    image.src = pin.photos[0].thumb;
    image.alt = ""; // the text of the link says what it is
    image.width = 64;
    image.height = 48;
    image.loading = "lazy";
    image.decoding = "async";
    const text = document.createElement("span");
    text.className = "nearby-text";
    const name = document.createElement("span");
    name.className = "nearby-who";
    name.textContent = who(place, pin);
    const count = document.createElement("span");
    count.className = "nearby-count";
    const shape = document.createElement("span");
    shape.className = `legend-shape ${place.category === "fonts" ? "legend-diamond" : "legend-circle"}`;
    shape.setAttribute("aria-hidden", "true");
    count.append(shape, (pin.photos.length === 1 ? data.filter.pinOne : data.filter.pinOther).replace("{count}", String(pin.photos.length)));
    text.append(name, count);
    const distance = document.createElement("span");
    distance.className = "nearby-distance";
    distance.textContent = formatDistance(metres, locale);
    a.append(image, text, distance);
    li.append(a);
    return li;
  };

  const draw = (focusFrom?: number) => {
    if (!section || !list || !from) return;
    const start = from;
    const sorted = placesShown()
      .map((place) => ({ place, pin: popupOf(place), metres: distanceInMetres(start, place.at) }))
      .filter((entry): entry is { place: ShownPlace; pin: PopupPin; metres: number } => entry.pin !== undefined)
      .sort((a, b) => a.metres - b.metres);
    const shown = sorted.slice(0, limit);
    if (shown.length === 0) {
      hide(false);
      return;
    }
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.place : undefined;
    list.replaceChildren(...shown.map(({ place, pin, metres }) => item(place, pin, metres)));
    if (more) more.hidden = sorted.length <= limit;
    section.hidden = false;
    section.dataset.places = shown.map(({ place }) => `${place.category}:${place.index}`).join(",");
    section.dataset.from = `${start[0].toFixed(6)},${start[1].toFixed(6)}`;
    if (link) {
      // Only when it changes: the message line is a live region (D8).
      const text = data.nearby.link.replace("{count}", String(shown.length));
      if (link.textContent !== text) link.textContent = text;
      link.hidden = false;
    }
    if (aboutLink) aboutLink.hidden = true;
    const links = [...list.querySelectorAll<HTMLAnchorElement>("a")];
    if (focusFrom !== undefined) links[focusFrom]?.focus();
    else if (focused) (links.find((a) => a.dataset.place === focused) ?? links[0])?.focus();
  };

  function hide(reset = true) {
    if (reset) {
      from = undefined;
      limit = NEARBY_STEP;
    }
    if (section) {
      section.hidden = true;
      section.dataset.places = "";
      section.dataset.from = "";
    }
    if (link) link.hidden = true;
    if (aboutLink) aboutLink.hidden = false;
  }

  list?.addEventListener("pointerdown", () => (pointerDown = true));
  const release = () => {
    pointerDown = false;
    if (pending) {
      pending = false;
      draw();
    }
  };
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, release);
  more?.addEventListener("click", () => {
    const first = limit;
    limit += NEARBY_STEP;
    draw(first);
  });

  return {
    render(at: LngLat) {
      from = at;
      if (pointerDown) pending = true;
      else draw();
    },
    hide: () => hide(true),
  };
}

// D5: an own button and dot, not MapLibre's GeolocateControl (it re-centres on
// every position and disables its button after a refusal). The dot follows
// the position; the map is framed once, after the first position (D6).
// Returns a function that updates the message when the pins shown change
// (toggle or filters, D15): the map does not move.
function addNearMe(map: MapInstance, section: HTMLElement, data: SiteMapData, placesShown: () => ShownPlace[], popupOf: (place: ShownPlace) => PopupPin | undefined): () => void {
  const locale = document.documentElement.lang || "en";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const message = section.querySelector<HTMLElement>(".site-map-message");
  const messageText = section.querySelector<HTMLElement>(".site-map-message-text");
  const empty = { type: "FeatureCollection" as const, features: [] };
  const nearby = createNearby(section, data, placesShown, popupOf);

  map.addSource("position", { type: "geojson", data: empty });
  map.addLayer({ id: "position-halo", type: "circle", source: "position", paint: { "circle-color": DOT_COLOUR, "circle-opacity": 0.18, "circle-radius": 0 } });
  map.addLayer({
    id: "position-dot",
    type: "circle",
    source: "position",
    paint: { "circle-color": DOT_COLOUR, "circle-radius": 8, "circle-stroke-width": 3, "circle-stroke-color": "#ffffff" },
  });
  const source = map.getSource<import("maplibre-gl").GeoJSONSource>("position")!;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "site-map-locate";
  button.title = data.locate.label;
  button.setAttribute("aria-label", data.locate.label);
  button.setAttribute("aria-pressed", "false");
  button.innerHTML = LOCATE_ICON;
  const group = document.createElement("div");
  group.className = "maplibregl-ctrl maplibregl-ctrl-group";
  group.append(button);
  map.addControl({ onAdd: () => group, onRemove: () => group.remove() }, "top-right");

  const attributionBox = section.querySelector(".maplibregl-ctrl-bottom-right");
  const attribution = () => attributionBox?.getBoundingClientRect().height ?? 0;
  // Above the attribution, which wraps again when the map is resized.
  const place = () => section.style.setProperty("--site-map-message-bottom", `${Math.round(attribution()) + 8}px`);
  if (attributionBox) new ResizeObserver(place).observe(attributionBox);
  const show = (text: string) => {
    if (!message || !messageText) return;
    place();
    messageText.textContent = text;
    message.hidden = false;
  };
  const hide = () => {
    if (message) message.hidden = true;
    if (messageText) messageText.textContent = "";
  };

  let watch: number | undefined;
  let framed = false;
  let here: LngLat | undefined;
  let attempts = 0;
  const setState = (state: "off" | "waiting" | "on" | "unavailable") => {
    section.dataset.locate = state;
    button.setAttribute("aria-pressed", String(state === "waiting" || state === "on"));
  };
  const stop = () => {
    if (watch !== undefined) navigator.geolocation.clearWatch(watch);
    watch = undefined;
    framed = false;
    here = undefined;
    sortedAt = undefined;
    nearby.hide();
    source.setData(empty);
    section.dataset.dot = "";
  };
  setState("off");

  // For check-map.mjs, on each idle: where the dot is drawn, and whether a
  // query finds the dot layer there. The halo is measured on a screenshot.
  map.on("idle", () => {
    if (!here) {
      section.dataset.dotDrawn = section.dataset.dotScreen = "";
      return;
    }
    const { x, y } = map.project(here);
    section.dataset.dotDrawn = String(map.queryRenderedFeatures([x, y], { layers: ["position-dot"] }).length > 0);
    section.dataset.dotScreen = `${Math.round(x)},${Math.round(y)}`;
  });

  const nearestTo = (from: LngLat) =>
    placesShown()
      .map(({ at: pin }) => ({ pin, metres: distanceInMetres(from, pin) }))
      .sort((a, b) => a.metres - b.metres)
      .slice(0, NEAREST_FRAMED);
  const showNearest = (nearest: { metres: number }[]) =>
    show(nearest.length === 0 ? data.locate.noPin : data.locate.nearest.replace("{distance}", formatDistance(nearest[0].metres, locale)));
  // Nearby plan D10 (reverses phase 2 D15): the message line and the list
  // are measured from the dot, sorted again each time it has moved
  // RESORT_METRES from where they were last sorted. The map does not move.
  let sortedAt: LngLat | undefined;
  const refresh = () => {
    if (!sortedAt) return;
    showNearest(nearestTo(sortedAt));
    nearby.render(sortedAt);
  };

  const onPosition = (position: GeolocationPosition) => {
    here = [position.coords.longitude, position.coords.latitude];
    source.setData({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: here } });
    map.setPaintProperty("position-halo", "circle-radius", haloRadius(position.coords.accuracy, here[1]) as never);
    section.dataset.dot = `${here[0].toFixed(6)},${here[1].toFixed(6)}`;
    if (framed) {
      // D6: later positions move the dot only; nearby plan D10: the message
      // and the list follow it every RESORT_METRES.
      if (sortedAt && distanceInMetres(sortedAt, here) >= RESORT_METRES) {
        sortedAt = here;
        refresh();
      }
      return;
    }
    framed = true;
    sortedAt = here;

    const from = here;
    const nearest = nearestTo(from);
    showNearest(nearest);
    nearby.render(from);
    if (nearest.length === 0) {
      setState("on");
      return;
    }
    const points = [from, ...nearest.map((n) => n.pin)];
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    // Clear of the zoom and locate buttons (right), the message and the
    // attribution (bottom); pins are drawn up to 18 px aside below zoom 16.
    const bottom = attribution() + (message?.offsetHeight ?? 0) + 40;
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      { padding: { top: 48, right: 64, bottom, left: 48 }, maxZoom: MAX_ZOOM_ON_OPEN, duration: reduceMotion ? 0 : 800 },
    );
    // Only for the watch that framed: a stop and a new press before this
    // idle would otherwise read "on" while the new watch is still waiting.
    const framedBy = watch;
    map.once("idle", () => {
      if (watch !== undefined && watch === framedBy) setState("on");
    });
  };

  // D6: before a first position, an error shows the message and stops; the
  // map does not move. After it, no position and timeout (codes 2, 3) are
  // ignored; a revoked permission (code 1) stops and removes the dot.
  const onError = (error?: GeolocationPositionError) => {
    if (framed && error?.code !== 1) return;
    stop();
    show(data.locate.unavailable);
    setState("unavailable");
  };

  button.addEventListener("click", () => {
    if (watch !== undefined) {
      stop();
      hide();
      setState("off");
      return;
    }
    hide();
    section.dataset.locateAttempt = String(++attempts);
    if (!("geolocation" in navigator)) {
      onError();
      return;
    }
    setState("waiting");
    watch = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  });

  return () => {
    if (framed) refresh();
  };
}

// D12: what is drawn. While a filter is on, street art only, whatever the
// toggle says; the toggle state comes back once the filters are cleared.
const effective = (shown: Shown, filtered: boolean): Shown => (filtered ? { streetart: true, fonts: false } : shown);

// Phase 2 D8–D10: a check box per category in the legend; `?show=` in the URL
// when one category is hidden. Returns a function that draws the categories
// again (after a filter change, D12).
function addToggle(map: MapInstance, section: HTMLElement, shown: Shown, filtered: () => boolean, onChange: (category: Category) => void): () => void {
  const boxes = [...document.querySelectorAll<HTMLInputElement>(".map-legend input[data-category]")];
  const apply = () => {
    const locked = filtered();
    const drawn = effective(shown, locked);
    for (const category of Object.keys(CATEGORIES) as Category[]) {
      for (const layer of CATEGORIES[category].layers) map.setLayoutProperty(layer, "visibility", drawn[category] ? "visible" : "none");
    }
    for (const box of boxes) {
      const category = box.dataset.category as Category;
      box.checked = drawn[category];
      // D9: the last category shown cannot be hidden. D12: nor changed while
      // a filter is on.
      box.disabled = locked || (drawn[category] && !drawn[category === "streetart" ? "fonts" : "streetart"]);
      box.closest("li")?.classList.toggle("category-hidden", !drawn[category]);
    }
    section.dataset.show = drawn.streetart && drawn.fonts ? "both" : drawn.streetart ? "streetart" : "fonts";
    setShift(map, drawn.streetart && drawn.fonts);
  };
  const writeUrl = () => {
    const url = new URL(location.href);
    if (shown.streetart && shown.fonts) url.searchParams.delete("show");
    else url.searchParams.set("show", shown.streetart ? "streetart" : "fonts");
    history.replaceState(history.state, "", url);
  };
  for (const box of boxes) {
    box.hidden = false;
    box.addEventListener("change", () => {
      const category = box.dataset.category as Category;
      const other = category === "streetart" ? "fonts" : "streetart";
      if (!box.checked && !shown[other]) {
        box.checked = true;
        return;
      }
      shown[category] = box.checked;
      apply();
      writeUrl();
      onChange(category);
    });
  }
  apply();
  // An unknown `?show=` value leaves both shown: drop it, so the language
  // switcher does not carry it (D10). A valid one stays, even while a filter
  // ignores it (D20).
  writeUrl();
  return apply;
}

// Filters (phase 2 D11–D14, D19, D20) -----------------------------------------

// D19: a filtered map opens framed on its matches, at most at this zoom.
const MAX_ZOOM_FILTERED = 15;

interface Filters {
  q: string;
  // The artist filter: what `?artist=` holds, the tag values it stands for,
  // and the chip's name. Null when there is none.
  artist: { param: string; tags: string[]; label: string } | null;
}

const tagsOf = (tag: string | undefined) => (tag ?? "").split("+").map((value) => value.trim());
const isFiltered = (filters: Filters) => filters.artist !== null || tokenize(filters.q).length > 0;

// D11: Gallery.astro's applyArtistParam. An artist page slug first (every tag
// value that maps to it, named as the artist); else the tag values whose
// normalised name equals the parameter, named as on the newest photo's chip.
// Anything else is ignored (D20).
function resolveArtist(param: string | null, data: SiteMapData): Filters["artist"] {
  if (!param) return null;
  const bySlug = Object.entries(data.artistLinks).filter(([, artist]) => artist.slug === param);
  if (bySlug.length > 0) return { param, tags: bySlug.map(([tag]) => tag), label: bySlug[0][1].name };
  const key = normalizeName(param);
  if (!key) return null;
  const photos = data.popups.streetart.flatMap((pin) => pin.photos).sort((a, b) => b.date.localeCompare(a.date));
  const tags = new Set<string>();
  let label: string | null = null;
  for (const photo of photos) {
    for (const tag of tagsOf(photo.tag)) {
      if (normalizeName(tag) !== key) continue;
      tags.add(tag);
      label ??= tag.toLowerCase() === "unknown" ? data.filter.unknown : tag;
    }
  }
  return label === null ? null : { param, tags: [...tags], label };
}

// D11, D13: a photo matches when it carries one of the artist's tag values
// and every word of the search (the gallery's rules); a pin is kept with its
// matching photos, and its popup title counts them.
function buildView(data: SiteMapData, filters: Filters): View {
  if (!isFiltered(filters)) return { streetart: data.streetart, popups: data.popups };
  const tokens = tokenize(filters.q);
  const artist = filters.artist;
  const kept = filterPins(
    data.popups.streetart,
    (photo) => (!artist || tagsOf(photo.tag).some((tag) => artist.tags.includes(tag))) && matches(photo.search ?? "", tokens),
  );
  const popups: (PopupPin | undefined)[] = [];
  for (const { index, photos } of kept) {
    const label = (photos.length === 1 ? data.filter.pinOne : data.filter.pinOther).replace("{count}", String(photos.length));
    popups[index] = { ...data.popups.streetart[index], label, photos };
  }
  return {
    streetart: {
      type: "FeatureCollection",
      features: kept.map(({ index, photos }) => ({ ...data.streetart.features[index], properties: { pin: index, photos: photos.length } })),
    },
    popups: { streetart: popups, fonts: data.popups.fonts },
  };
}

function boundsOf(collection: PinFeatureCollection): [[number, number], [number, number]] | null {
  if (collection.features.length === 0) return null;
  const points = collection.features.map((feature) => feature.geometry.coordinates);
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

// The filters in the URL, as the gallery writes them (search plan D9): `q`
// while the search has a word, `artist` while an artist filter is on. An
// unknown artist or a blank search is dropped, so the language switcher does
// not carry it.
function writeFilterUrl(filters: Filters): void {
  const url = new URL(location.href);
  const before = url.search;
  const q = filters.q.trim();
  if (tokenize(q).length > 0) url.searchParams.set("q", q);
  else url.searchParams.delete("q");
  if (filters.artist) url.searchParams.set("artist", filters.artist.param);
  else url.searchParams.delete("artist");
  if (url.search !== before) history.replaceState(history.state, "", url);
}

// The page's plural rules: French says "0 lieu", English "0 places".
const plural = new Intl.PluralRules(document.documentElement.lang || "en");
const placesText = (data: SiteMapData, n: number) => (plural.select(n) === "one" ? data.filter.placesOne : data.filter.placesOther).replace("{count}", String(n));

// The legend's street-art count: the places shown, filters applied.
function setStreetartCount(data: SiteMapData, n: number): void {
  const count = document.querySelector('.legend-count[data-category="streetart"]');
  if (count) count.textContent = `· ${placesText(data, n)}`;
}

// After a filter change, the result in its own live region (as the gallery
// announces its count; not the near-me message's region, which would read
// both): each category drawn with its places, or "No photos match." when no
// street art matches. Emptied first, so the same text is read again, and
// emptied a while after, so it never describes an older state.
let announceTimer: ReturnType<typeof setTimeout> | undefined;
function announce(section: HTMLElement, data: SiteMapData, view: View, drawn: Shown): void {
  const region = section.querySelector<HTMLElement>(".site-map-announce");
  if (!region) return;
  const parts: string[] = [];
  if (drawn.streetart) {
    const n = view.streetart.features.length;
    parts.push(n === 0 ? data.filter.empty : `${data.filter.streetart} · ${placesText(data, n)}`);
  }
  if (drawn.fonts) parts.push(`${data.filter.fonts} · ${placesText(data, data.fonts.features.length)}`);
  clearTimeout(announceTimer);
  region.textContent = "";
  announceTimer = setTimeout(() => {
    region.textContent = parts.join(", ");
    announceTimer = setTimeout(() => (region.textContent = ""), 10000);
  }, 50);
}

// D14: one chip per filter in the legend row, each ✕ clearing its own filter;
// D20: no match → "No photos match." and "Clear filters" over the map; the
// legend counts the street-art places shown. Also the test attributes of
// check-map.mjs and check-search.mjs: what the street-art source holds.
function showFilters(section: HTMLElement, data: SiteMapData, filters: Filters, view: View): void {
  const row = document.querySelector<HTMLElement>(".legend-filters");
  const chip = (name: "artist" | "q") => row?.querySelector<HTMLButtonElement>(`.filter-chip[data-filter="${name}"]`);
  const fill = (button: HTMLButtonElement | null | undefined, text: string | null) => {
    if (!button) return;
    button.hidden = text === null;
    const label = button.querySelector(".filter-chip-label");
    if (label) label.textContent = text ?? "";
  };
  const q = filters.q.trim();
  fill(chip("artist"), filters.artist ? data.filter.artist.replace("{name}", filters.artist.label) : null);
  fill(chip("q"), tokenize(q).length > 0 ? data.filter.search.replace("{text}", q) : null);
  if (row) row.hidden = !isFiltered(filters);

  const empty = section.querySelector<HTMLElement>(".site-map-empty");
  if (empty) empty.hidden = !isFiltered(filters) || view.streetart.features.length > 0;
  setStreetartCount(data, view.streetart.features.length);

  section.dataset.filter = isFiltered(filters) ? "on" : "off";
  section.dataset.streetartPins = String(view.streetart.features.length);
  section.dataset.streetartPhotos = String(view.streetart.features.reduce((sum, feature) => sum + feature.properties.photos, 0));
  // PR 4: the ids of the matching photos, which check-search.mjs compares with
  // the gallery's grid for the same URL. Only while filtered: unfiltered, it
  // would list every photo for nothing.
  if (isFiltered(filters)) {
    section.dataset.streetartIds = view.popups.streetart
      .flatMap((pin) => pin?.photos ?? [])
      .map((photo) => photo.url.split("/").filter(Boolean).pop())
      .join(" ");
  } else delete section.dataset.streetartIds;
}

// The chips' ✕ and "Clear filters". `changed` redraws the map; the focus
// goes to what is left: the other chip, else a check box that can take it
// (with `?show=streetart` the street-art box is disabled, D9), else the
// street-art link.
function handleFilterControls(section: HTMLElement, filters: Filters, changed: () => void): void {
  const focusAfter = () => {
    const target =
      document.querySelector<HTMLElement>(".legend-filters .filter-chip:not([hidden])") ??
      document.querySelector<HTMLElement>(".map-legend input[data-category]:not([hidden]):not(:disabled)") ??
      document.querySelector<HTMLElement>(".map-legend a");
    target?.focus();
  };
  for (const button of document.querySelectorAll<HTMLButtonElement>(".legend-filters .filter-chip")) {
    button.addEventListener("click", () => {
      if (button.dataset.filter === "artist") filters.artist = null;
      else filters.q = "";
      changed();
      focusAfter();
    });
  }
  section.querySelector(".site-map-clear")?.addEventListener("click", () => {
    filters.artist = null;
    filters.q = "";
    changed();
    focusAfter();
  });
}

export async function initSiteMap(section: HTMLElement, data: SiteMapData): Promise<void> {
  const container = section.querySelector<HTMLElement>(".site-map-canvas");
  const fallback = section.querySelector<HTMLElement>(".site-map-fallback");
  // D16: a style load failure or a failed map start shows the message and
  // the gallery links instead of the map. Tile errors are ignored.
  const fail = (reason: unknown) => {
    console.warn("[site-map] map not shown:", reason);
    if (container) container.hidden = true;
    if (fallback) fallback.hidden = false;
    // The filters only make sense on the map.
    for (const element of document.querySelectorAll<HTMLElement>(".legend-filters, .site-map-empty")) element.hidden = true;
    setStreetartCount(data, data.streetart.features.length);
    section.dataset.state = "failed";
  };
  if (!container || !data.bounds) {
    fail("no pin");
    return;
  }

  // Phase 2 D11: `?q=` and `?artist=`, read and shown before the map starts,
  // so the chips are in the legend row before the map's height is final.
  const params = new URLSearchParams(location.search);
  const filters: Filters = { q: params.get("q") ?? "", artist: resolveArtist(params.get("artist"), data) };
  const view: View = buildView(data, filters);
  // D10: `?show=streetart` or `?show=fonts` opens with one category.
  const requested = params.get("show");
  const shown: Shown = { streetart: requested !== "fonts", fonts: requested !== "streetart" };
  // Set once the map has its layers: draws a filter change.
  let redraw = () => {};
  const changed = () => {
    Object.assign(view, buildView(data, filters));
    writeFilterUrl(filters);
    showFilters(section, data, filters, view);
    redraw();
    announce(section, data, view, effective(shown, isFiltered(filters)));
  };
  writeFilterUrl(filters);
  showFilters(section, data, filters, view);
  handleFilterControls(section, filters, changed);
  // D19: framed on the matches; with none (D20), on every pin.
  const matchBounds = isFiltered(filters) ? boundsOf(view.streetart) : null;

  let maplibregl: MapLibre;
  let style: MapStyle;
  try {
    ({ maplibregl, style } = await loadMapLibre());
  } catch (error) {
    fail(error);
    return;
  }

  let map: MapInstance;
  try {
    map = new maplibregl.Map({
      container,
      style: style as never,
      // D15: framed on the pins of both categories; phase 2 D19: on the
      // filter's matches.
      bounds: matchBounds ?? data.bounds,
      fitBoundsOptions: { padding: 48, maxZoom: matchBounds ? MAX_ZOOM_FILTERED : MAX_ZOOM_ON_OPEN },
      // D14: plain gestures move the map (the page scrolls only below it,
      // to the section of phase 2 D22). North stays up.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: data.maplibreLocale,
      attributionControl: { compact: false },
    });
  } catch (error) {
    fail(error);
    return;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.on("error", (event) => console.debug("[site-map]", event.error?.message));

  map.on("load", () => {
    try {
      addLayers(map, view.streetart, data.fonts);
    } catch (error) {
      fail(error);
      return;
    }
    const closePopupOf = handleClicks(map, maplibregl, view);
    const filtered = () => isFiltered(filters);
    const refreshNearMe = addNearMe(
      map,
      section,
      data,
      () => shownPlaces(data, view, effective(shown, filtered())),
      (place) => view.popups[place.category][place.index],
    );
    const drawCategories = addToggle(map, section, shown, filtered, (category) => {
      if (!shown[category]) closePopupOf(category);
      refreshNearMe();
    });
    // D12, D13: a cleared filter brings the toggle state back; the map does
    // not move.
    redraw = () => {
      map.getSource<import("maplibre-gl").GeoJSONSource>("streetart")?.setData(view.streetart);
      closePopupOf("streetart");
      drawCategories();
      refreshNearMe();
    };
    map.on("idle", () => report(map, section));
  });
}
