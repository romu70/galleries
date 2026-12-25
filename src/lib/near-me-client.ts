// Near me and the nearby list on the map of every photo (docs/map-phase2-plan.md,
// PR 1, D5–D7; docs/nearby-plan.md). Started by site-map-client.ts once the map
// has its layers. The position stays in the browser (phase 2 D4).

import { MAX_ZOOM_ON_OPEN, type MapInstance } from "./map-loader";
import { categoryShape, formatDistance, thumbnail, whoMade } from "./place-text";
import { addRoute, type RouteHooks } from "./route-client";
import type { ShownPlace, SiteMapData } from "./site-map-client";
import { lngLatDistanceM, sortByDistance, type LngLat } from "./site-map.mjs";

type PlaceAtDistance = { place: ShownPlace; metres: number };

const DOT_COLOUR = "#1a73e8";
const NEAREST_FRAMED = 3;
// Nearby plan D7, D10: the list's first length and step, and how far the dot
// moves before the list and the message are measured again.
const NEARBY_STEP = 10;
const RESORT_METRES = 25;
const LOCATE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/></svg>';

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
function createNearby(mapSection: HTMLElement, data: SiteMapData) {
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
  let sorted: PlaceAtDistance[] = [];
  let pointerDown = false;
  let pending = false;

  const item = ({ place, metres }: PlaceAtDistance) => {
    const { pin } = place;
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = pin.photos[0].url;
    a.dataset.place = `${place.category}:${place.index}`;
    const text = document.createElement("span");
    text.className = "nearby-text";
    const name = document.createElement("span");
    name.className = "nearby-who";
    name.textContent = whoMade(data, place.category, pin.photos);
    const count = document.createElement("span");
    count.className = "nearby-count";
    count.append(categoryShape(place.category), (pin.photos.length === 1 ? data.filter.pinOne : data.filter.pinOther).replace("{count}", String(pin.photos.length)));
    text.append(name, count);
    const distance = document.createElement("span");
    distance.className = "nearby-distance";
    distance.textContent = formatDistance(metres, locale);
    a.append(thumbnail(pin.photos[0]), text, distance);
    li.append(a);
    return li;
  };

  const draw = (focusFrom?: number) => {
    if (!section || !list || !from) return;
    const shown = sorted.slice(0, limit);
    if (shown.length === 0) {
      hide(false);
      return;
    }
    const focused = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.place : undefined;
    list.replaceChildren(...shown.map(item));
    if (more) more.hidden = sorted.length <= limit;
    section.hidden = false;
    section.dataset.places = shown.map(({ place }) => `${place.category}:${place.index}`).join(",");
    section.dataset.from = `${from[0].toFixed(6)},${from[1].toFixed(6)}`;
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
      sorted = [];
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
    render(at: LngLat, places: PlaceAtDistance[]) {
      from = at;
      sorted = places;
      if (pointerDown) pending = true;
      else draw();
    },
    hide: () => hide(true),
  };
}

// D5: an own button and dot, not MapLibre's GeolocateControl (it re-centres on
// every position and disables its button after a refusal). The dot follows
// the position; the map is framed once, after the first position (D6).
// Returns a function that updates the message and the list when the pins shown change
// (toggle or filters, D15): the map does not move. The suggested route starts
// from here (route-client.ts); while one is walked, the message line and the
// list are kept up to date but hidden (MapPage.astro).
export function addNearMe(map: MapInstance, section: HTMLElement, data: SiteMapData, placesShown: () => ShownPlace[], dimPins: RouteHooks["setDimmed"]): () => void {
  const locale = document.documentElement.lang || "en";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const message = section.querySelector<HTMLElement>(".site-map-message");
  const messageText = section.querySelector<HTMLElement>(".site-map-message-text");
  const empty = { type: "FeatureCollection" as const, features: [] };
  const nearby = createNearby(section, data);

  map.addSource("position", { type: "geojson", data: empty });
  map.addLayer({ id: "position-halo", type: "circle", source: "position", paint: { "circle-color": DOT_COLOUR, "circle-opacity": 0.18, "circle-radius": 0 } });
  map.addLayer({
    id: "position-dot",
    type: "circle",
    source: "position",
    paint: { "circle-color": DOT_COLOUR, "circle-radius": 8, "circle-stroke-width": 3, "circle-stroke-color": "#ffffff" },
  });
  const source = map.getSource<import("maplibre-gl").GeoJSONSource>("position")!;
  const route = addRoute(map, section, data, { setDimmed: dimPins, focusMap: () => button.focus() });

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
    route.lost();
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

  // Nearby plan D10 (reverses phase 2 D15): the message line and the list
  // are measured from the dot, sorted again each time it has moved
  // RESORT_METRES from where they were last sorted. The map does not move.
  let sortedAt: LngLat | undefined;
  const refresh = (): PlaceAtDistance[] => {
    if (!sortedAt) return [];
    const sorted = sortByDistance(sortedAt, placesShown());
    show(sorted.length === 0 ? data.locate.noPin : data.locate.nearest.replace("{distance}", formatDistance(sorted[0].metres, locale)));
    nearby.render(sortedAt, sorted);
    return sorted;
  };

  const onPosition = (position: GeolocationPosition) => {
    here = [position.coords.longitude, position.coords.latitude];
    source.setData({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: here } });
    map.setPaintProperty("position-halo", "circle-radius", haloRadius(position.coords.accuracy, here[1]) as never);
    section.dataset.dot = `${here[0].toFixed(6)},${here[1].toFixed(6)}`;
    if (framed) {
      // D6: later positions move the dot only; nearby plan D10: the message
      // and the list follow it every RESORT_METRES.
      if (sortedAt && lngLatDistanceM(sortedAt, here) >= RESORT_METRES) {
        sortedAt = here;
        route.moved(here, refresh().map(({ place }) => place));
      }
      return;
    }
    framed = true;
    sortedAt = here;

    const sorted = refresh();
    route.moved(here, sorted.map(({ place }) => place));
    const nearest = sorted.slice(0, NEAREST_FRAMED);
    // Route plan, PR 3: the map stays framed on the route being walked.
    if (nearest.length === 0 || route.isOn()) {
      setState("on");
      return;
    }
    const points = [here, ...nearest.map((n) => n.place.at)];
    const lngs = points.map((p) => p[0]);
    const lats = points.map((p) => p[1]);
    // Clear of the zoom and locate buttons (right), the message and the
    // attribution (bottom); pins are drawn up to 18 px aside below zoom 16.
    const bottom = attribution() + (message?.offsetHeight ?? 0) + route.heightToCome() + 40;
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
    route.lost(data.locate.unavailable);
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
    void route.load();
    watch = navigator.geolocation.watchPosition(onPosition, onError, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  });

  place();
  route.bringBack();

  return () => {
    if (framed) refresh();
    const stopped = route.filtered(placesShown());
    if (stopped) show(stopped);
  };
}
