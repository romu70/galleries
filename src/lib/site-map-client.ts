// Browser side of the map of every photo (docs/map-plan.md, PR 3 and 4;
// the category toggle and the filters: docs/map-phase2-plan.md, PR 2 and 3;
// near me and the nearby list: near-me-client.ts).
// Street art as circles, fonts as diamonds (D4, D5), each category in its own
// clustered source so a bubble keeps its shape and colour (D6). Pins are drawn
// by the map, not as DOM markers (D8); a click on a pin opens its popup (D7).

import { filterPins, type LngLat, type PinFeatureCollection } from "./site-map.mjs";
import { matches, tokenize } from "./gallery-search.mjs";
import { normalizeName, splitTag } from "./artist-name.mjs";
import { loadMapLibre, MAX_ZOOM_ON_OPEN, panToFit, type MapInstance, type MapLibre, type MapStyle } from "./map-loader";
import { addNearMe } from "./near-me-client";

export interface PopupPhoto {
  url: string;
  date: string;
  dateText: string;
  thumb: string;
  // Street art only (phase 2 D11): the photo's tag and normalised haystack.
  tag?: string;
  search?: string;
  // Its work was painted over since by another artist (route plan D14).
  gone?: true;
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
  // Suggested route (docs/route-plan.md, Q2).
  route: Record<"tooFew" | "failed" | "stopped" | "position" | "end" | "leg" | "directions" | "all" | "back" | "summary" | "pins" | "photo" | "positionOnly" | "summaryOnly", string>;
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
export type Category = keyof typeof CATEGORIES;

// A pin the map shows: its category, its index there (the feature's `pin`
// property), its position and its popup.
export interface ShownPlace {
  category: Category;
  index: number;
  at: LngLat;
  pin: PopupPin;
}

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

// Route plan, PR 3: the pins and bubbles stand back while a route is walked.
function setDimmed(map: MapInstance, on: boolean): void {
  const opacity = on ? 0.35 : 1;
  for (const layer of ["streetart-pin", "streetart-bubble"]) {
    map.setPaintProperty(layer, "circle-opacity", opacity);
    map.setPaintProperty(layer, "circle-stroke-opacity", opacity);
  }
  for (const layer of ["fonts-pin", "fonts-bubble"]) map.setPaintProperty(layer, "icon-opacity", opacity);
  for (const layer of ["fonts-bubble", "streetart-count"]) map.setPaintProperty(layer, "text-opacity", opacity);
}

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
// While a route is walked, its own numbers answer instead (route-client.ts).
// Returns a function that closes the open popup if it shows a category.
function handleClicks(map: MapInstance, maplibregl: MapLibre, view: View, routeIsOn: () => boolean): (category: Category) => void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let open: Popup | undefined;
  let openCategory: Category | undefined;

  map.on("click", async (event) => {
    if (routeIsOn()) return;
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
    if (routeIsOn()) return;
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

// D15: the pins of the categories shown, filters applied, each with its popup,
// for near me and the nearby list.
function shownPlaces(data: SiteMapData, view: View, shown: Shown): ShownPlace[] {
  const of = (category: Category, collection: PinFeatureCollection) =>
    collection.features.flatMap((feature) => {
      const index = feature.properties.pin;
      const pin = view.popups[category][index];
      return pin ? [{ category, index, at: pointOf(feature), pin }] : [];
    });
  return [...(shown.streetart ? of("streetart", view.streetart) : []), ...(shown.fonts ? of("fonts", data.fonts) : [])];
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
    for (const tag of splitTag(photo.tag ?? "")) {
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
    (photo) => (!artist || splitTag(photo.tag ?? "").some((tag) => artist.tags.includes(tag))) && matches(photo.search ?? "", tokens),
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
    const closePopupOf = handleClicks(map, maplibregl, view, () => section.dataset.route === "on");
    const filtered = () => isFiltered(filters);
    const refreshNearMe = addNearMe(
      map,
      section,
      data,
      () => shownPlaces(data, view, effective(shown, filtered())),
      (on) => {
        setDimmed(map, on);
        if (on) for (const category of Object.keys(CATEGORIES) as Category[]) closePopupOf(category);
      },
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
