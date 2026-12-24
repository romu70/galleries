// The suggested 30-minute route on the map of every photo (docs/route-plan.md,
// PR 3): the button in the message line, the numbered route on the map, the
// card with one place at a time and the list below the map. The route itself is
// computed by route.mjs. The position stays in the browser (phase 2 D4).

import { MAX_ZOOM_ON_OPEN, type MapInstance } from "./map-loader";
import { createPhotoSheet } from "./photo-sheet";
import { categoryShape, formatDistance, thumbnail, whoMade } from "./place-text";
import { estimate, METRES_PER_MINUTE, suggestRoute, walkBetween, type Route, type RouteData, type RoutePlace } from "./route.mjs";
import { eraseSaved, filtersOf, KEEP_MS, readSaved, resume, searchOf, writeSaved } from "./saved-route.mjs";
import type { Category, PopupPhoto, ShownPlace, SiteMapData } from "./site-map-client";
import type { LngLat } from "./site-map.mjs";

// A place of a route, with the photo that stands for it: the newest shown whose
// work was not painted over (D14).
type Stop = RoutePlace & { photo: PopupPhoto };
type Walk = ReturnType<typeof walkBetween>;
// A route being walked. One brought back from the device (D12) has no start:
// no way back, no total, and distances only as far as they are known.
interface Walked {
  stops: { place: Stop; metres?: number }[];
  start?: LngLat;
  back?: number;
  metres?: number;
  minutes?: number;
}

const DATA_URL = "/route-data.json";
const LINE_COLOUR = "#ffffff";
const FILL: Record<Category, string> = { streetart: "#f5c24c", fonts: "#c39bf5" };
const OUTLINE = "#111111";
const CURRENT = "#1a73e8";
const NUMBER_SIZE = 44;
const MIN_ROOM = 160; // px of map a route needs, above the card or beside it

export interface RouteHooks {
  /** Dims the map's own pins and closes the open popup, or undoes the dimming. */
  setDimmed(on: boolean): void;
  /** Focuses what is left when the route's own controls disappear. */
  focusMap(): void;
}

// A place's number in its category's shape, with a ring when it is the current
// one. Drawn as one image so that where places overlap, none shows another's
// number.
function numberImage(category: Category, label: string, current: boolean) {
  const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = NUMBER_SIZE * ratio;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no 2D canvas");
  context.scale(ratio, ratio);
  const middle = NUMBER_SIZE / 2;
  context.translate(middle, middle);
  if (current) {
    context.beginPath();
    context.arc(0, 0, middle - 2, 0, 2 * Math.PI);
    context.fillStyle = "#ffffff";
    context.fill();
    context.lineWidth = 4;
    context.strokeStyle = CURRENT;
    context.stroke();
  }
  context.beginPath();
  if (category === "fonts") {
    const half = 16;
    context.moveTo(0, -half);
    context.lineTo(half, 0);
    context.lineTo(0, half);
    context.lineTo(-half, 0);
    context.closePath();
  } else context.arc(0, 0, 13, 0, 2 * Math.PI);
  context.fillStyle = FILL[category];
  context.fill();
  context.lineWidth = 2;
  context.strokeStyle = OUTLINE;
  context.stroke();
  context.fillStyle = OUTLINE;
  context.font = "700 14px 'Montserrat Variable', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(label, 0, 1);
  return { image: context.getImageData(0, 0, canvas.width, canvas.height), pixelRatio: ratio };
}

// D8: the phone's map app, on foot, with the work as destination and no start:
// the app uses its own idea of where the visitor is.
// https://developer.apple.com/documentation/mapkit/unified-map-urls
// https://developers.google.com/maps/documentation/urls/get-started
function directionsUrl([lon, lat]: LngLat): string {
  const destination = `${lat},${lon}`;
  return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
    ? `https://maps.apple.com/directions?destination=${destination}&mode=walking`
    : `https://www.google.com/maps/dir/?api=1&destination=${destination}&travelmode=walking`;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (match, name: string) => String(values[name] ?? match));

export function addRoute(map: MapInstance, section: HTMLElement, data: SiteMapData, hooks: RouteHooks) {
  const locale = document.documentElement.lang || "en";
  const find = <E extends HTMLElement>(selector: string) => {
    const element = document.querySelector<E>(selector);
    if (!element) throw new Error(`no ${selector}`);
    return element;
  };
  const offer = find(".route-offer");
  const suggest = find<HTMLButtonElement>(".route-suggest");
  const reason = find(".route-reason");
  const offerLeftOut = find(".route-offer .route-left-out");
  const card = find(".route-card");
  const position = find(".route-position");
  const photoButton = find<HTMLButtonElement>(".route-photo");
  const image = find<HTMLImageElement>(".route-photo img");
  const openPhoto = createPhotoSheet();
  const name = find(".route-name");
  const leg = find(".route-leg");
  const notice = find(".route-notice");
  const previous = find<HTMLButtonElement>(".route-previous");
  const directions = find<HTMLAnchorElement>(".route-directions");
  const next = find<HTMLButtonElement>(".route-next");
  const toList = find<HTMLAnchorElement>(".route-to-list");
  const list = find("#route");
  const continuedItem = find(".route-continued");
  const continued = find<HTMLAnchorElement>(".route-continued a");

  // The distances, loaded when the visitor asks to be located.
  let walk: Walk | undefined;
  let loading = false;
  let failed = false;
  let filteredWhileLoading = false;
  // What the map last showed around the visitor.
  let here: LngLat | undefined;
  let places: ShownPlace[] = [];
  // What the button would start, and the route being walked with its step: a
  // place, or the way back after the last one.
  let suggestion: Route<Stop> | null = null;
  let route: Walked | null = null;
  let step = 0;

  map.addSource("route-line", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addSource("route-places", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer(
    {
      id: "route-line",
      type: "line",
      source: "route-line",
      layout: { "line-cap": "round" },
      // D10: dots, as it shows the order and not the streets.
      paint: { "line-color": LINE_COLOUR, "line-width": 3, "line-dasharray": [0, 2.5] },
    },
    // Under the visitor's blue dot, where the line starts and ends.
    "position-halo",
  );
  map.addLayer({
    id: "route-place",
    type: "symbol",
    source: "route-places",
    layout: {
      "icon-image": ["get", "icon"],
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      // The current place on top, then the first ones.
      "symbol-sort-key": ["get", "order"],
    },
  });
  const source = (id: string) => map.getSource<import("maplibre-gl").GeoJSONSource>(id);

  const load = async () => {
    if (walk || loading) return;
    loading = true;
    try {
      const response = await fetch(`${DATA_URL}?pins=${data.route.pins}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const distances = (await response.json()) as RouteData;
      // The site was updated since this screen was opened: other pins.
      if (distances.pins !== data.route.pins) throw new Error("distances of another version of the map");
      walk = walkBetween(distances);
    } catch (error) {
      console.warn("[route] distances not loaded:", error);
      failed = true;
    }
    loading = false;
    if (filteredWhileLoading) {
      filteredWhileLoading = false;
      filtered(places);
      return;
    }
    if (route) measure();
    else drawOffer();
  };

  // D14: the places whose work is still there, each with its newest such photo.
  const stillThere = (): Stop[] =>
    places.flatMap(({ category, index, at, pin }) => {
      const photo = pin.photos.find((p) => !p.gone);
      return photo ? [{ category, index, at, photo }] : [];
    });
  // D15: said when a place of the map has no such photo, not when an older
  // photo of a place that stays was ignored.
  const someLeftOut = () => places.some(({ pin }) => pin.photos.every((photo) => photo.gone));

  // The button under the message line, once the visitor is located (D7).
  function drawOffer() {
    suggestion = here && walk ? suggestRoute(here, stillThere(), walk) : null;
    offer.hidden = !here;
    suggest.disabled = !suggestion;
    const why = suggestion || !here ? "" : walk ? data.route.tooFew : failed ? data.route.failed : "";
    reason.textContent = why;
    reason.hidden = why === "";
    offerLeftOut.hidden = !walk || !someLeftOut();
  }

  function drawMap() {
    const stops = route?.stops ?? [];
    const ends = route?.start ? [route.start] : [];
    const line = [...ends, ...stops.map(({ place }) => place.at), ...ends];
    source("route-line")?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line } });
    source("route-places")?.setData({
      type: "FeatureCollection",
      // In drawing order, the current place last: a tap answers with the last
      // feature first, whatever the layer's sort key.
      features: stops.map(({ place }, i) => {
        const current = i === step;
        const icon = `route-${place.category}-${i + 1}${current ? "-current" : ""}`;
        if (!map.hasImage(icon)) {
          const drawn = numberImage(place.category, String(i + 1), current);
          map.addImage(icon, drawn.image, { pixelRatio: drawn.pixelRatio });
        }
        return {
          type: "Feature" as const,
          properties: { stop: i, icon, order: current ? stops.length : stops.length - 1 - i },
          geometry: { type: "Point" as const, coordinates: place.at },
        };
      }).sort((a, b) => a.properties.order - b.properties.order),
    });
  }

  // Nothing when it is not known, or too far to be in the file (Infinity).
  const legText = (metres = Infinity) =>
    metres === Infinity ? "" : fill(data.route.leg, { distance: formatDistance(metres, locale), minutes: Math.max(1, Math.round(metres / METRES_PER_MINUTE)) });

  const whoOf = ({ category, photo }: Stop) => whoMade(data, category, [photo]);
  const showPhoto = (place: Stop, opener: HTMLElement) => {
    const name = whoOf(place);
    openPhoto(place.photo, { name, known: place.category === "streetart" && name !== data.nearby.unknownArtist }, opener);
  };
  const photoLabel = (place: Stop) => fill(data.route.photo, { name: whoOf(place) });

  // The way back when the start is known, else the last work.
  const lastStep = () => (route ? route.stops.length - (route.start ? 0 : 1) : 0);

  function drawCard() {
    if (!route) return;
    const { stops, back, minutes } = route;
    const stop = stops[step];
    const numbers = { n: step + 1, count: stops.length };
    position.textContent = !stop
      ? data.route.end
      : minutes === undefined ? fill(data.route.positionOnly, numbers) : fill(data.route.position, { ...numbers, minutes: Math.round(minutes) });
    name.textContent = stop ? whoOf(stop.place) : data.route.back;
    photoButton.hidden = !stop;
    if (stop) {
      image.src = stop.place.photo.thumb;
      photoButton.setAttribute("aria-label", photoLabel(stop.place));
    }
    leg.textContent = legText(stop ? stop.metres : back);
    // Disabled but still focusable, so that the focus stays on the button that
    // was just pressed.
    previous.setAttribute("aria-disabled", String(step === 0));
    next.setAttribute("aria-disabled", String(step === lastStep()));
    // Q4: no directions to the start, the link would hold the position.
    directions.setAttribute("aria-disabled", String(!stop));
    if (stop) directions.href = directionsUrl(stop.place.at);
    else directions.removeAttribute("href");
    card.dataset.step = String(step);
  }

  function drawList() {
    if (!route) return;
    const { stops, back, metres, minutes } = route;
    find(".route-summary").textContent =
      metres === undefined || minutes === undefined
        ? fill(data.route.summaryOnly, { count: stops.length })
        : fill(data.route.summary, { count: stops.length, distance: formatDistance(metres, locale), minutes: Math.round(minutes) });
    find("#route .route-left-out").hidden = !someLeftOut();
    const row = (lead: Element | string, who: string, walked: string, link?: HTMLElement) => {
      const li = document.createElement("li");
      const number = document.createElement("span");
      number.className = "route-number";
      number.append(lead);
      const text = document.createElement("span");
      text.className = "nearby-text";
      const title = document.createElement("span");
      title.className = "nearby-who";
      title.textContent = who;
      const detail = document.createElement("span");
      detail.className = "nearby-count";
      detail.textContent = walked;
      text.append(title, detail);
      li.append(number, text);
      if (link) li.append(link);
      return li;
    };
    const rows = stops.map(({ place, metres: walked }, i) => {
      const who = whoOf(place);
      const link = document.createElement("a");
      link.href = directionsUrl(place.at);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = data.route.directions;
      link.setAttribute("aria-label", `${data.route.directions}, ${i + 1}, ${who}`);
      const li = row(String(i + 1), who, legText(walked), link);
      li.dataset.place = `${place.category}:${place.index}`;
      const photo = document.createElement("button");
      photo.type = "button";
      photo.setAttribute("aria-label", photoLabel(place));
      photo.append(thumbnail(place.photo));
      photo.addEventListener("click", () => showPhoto(place, photo));
      li.querySelector(".route-number")?.after(photo);
      li.querySelector(".nearby-count")?.prepend(categoryShape(place.category));
      return li;
    });
    const dot = document.createElement("span");
    dot.className = "route-start";
    dot.setAttribute("aria-hidden", "true");
    find(".route-list").replaceChildren(...rows, ...(route.start ? [row(dot, data.route.back, legText(back))] : []));
    toList.textContent = fill(data.route.all, { count: stops.length });
  }

  const photoId = (photo: PopupPhoto) => photo.url.split("/").filter(Boolean).at(-1) ?? "";
  // The time of the last step: the route is kept 3 hours from it.
  let steppedAt = 0;
  const save = () => {
    steppedAt = Date.now();
    if (route) writeSaved(route.stops.map(({ place }) => [place.category, photoId(place.photo)]), step);
  };

  // The route kept on the device, when the map has its filters (D13). With
  // others, a link opens the map with those of the route. Called once the card
  // has its place on the map, as the framing goes around it.
  function bringBack() {
    const saved = readSaved();
    if (!saved) return;
    const search = searchOf(saved.filters);
    if (search !== searchOf(filtersOf(location.search))) {
      continued.href = location.pathname + search;
      continuedItem.hidden = false;
      return;
    }
    const all = (["streetart", "fonts"] as const).flatMap((category) =>
      data[category].features.map(({ properties: { pin: index }, geometry }) => ({
        category,
        index,
        at: geometry.coordinates as LngLat,
        photos: (data.popups[category][index]?.photos ?? []).map((photo) => ({ ...photo, id: photoId(photo) })),
      })),
    );
    const found = resume(saved, all);
    if (!found) {
      eraseSaved();
      return;
    }
    steppedAt = saved.time;
    show({ stops: found.stops.map(({ place: { category, index, at }, photo }) => ({ place: { category, index, at, photo } })) }, found.step);
    void load();
  }

  // The distances of a route brought back: between its works once the file is
  // there, and to its first work once the visitor is located, as a straight
  // line (D4). Set once, so that the card does not change while walking.
  function measure() {
    if (!route || route.start) return;
    const { stops } = route;
    let changed = false;
    stops.forEach((stop, i) => {
      if (stop.metres !== undefined) return;
      if (i === 0) stop.metres = here && estimate(here, stop.place.at);
      else stop.metres = walk?.(stops[i - 1].place, stop.place);
      changed ||= stop.metres !== undefined;
    });
    if (!changed) return;
    drawCard();
    drawList();
  }

  function show(walked: Walked, at = 0) {
    route = walked;
    step = at;
    continuedItem.hidden = true;
    notice.hidden = true;
    section.dataset.route = "on";
    card.hidden = false;
    list.hidden = false;
    hooks.setDimmed(true);
    drawMap();
    drawCard();
    drawList();
    frame();
  }

  // Once per route, clear of the buttons at the right and above the card, or
  // beside it on a phone held sideways, where nothing is left above.
  function frame() {
    if (!route) return;
    const points = [...(route.start ? [route.start] : []), ...route.stops.map(({ place }) => place.at)];
    const lngs = points.map((point) => point[0]);
    const lats = points.map((point) => point[1]);
    const margin = NUMBER_SIZE / 2 + 8;
    const area = section.getBoundingClientRect();
    const covered = card.getBoundingClientRect();
    const above = covered.top - area.top >= MIN_ROOM || area.right - covered.right < MIN_ROOM;
    map.fitBounds(
      [
        [Math.min(...lngs), Math.min(...lats)],
        [Math.max(...lngs), Math.max(...lats)],
      ],
      {
        padding: {
          top: margin,
          right: margin + 40,
          bottom: margin + (above ? area.bottom - covered.top : 0),
          left: margin + (above ? 0 : covered.right - area.left),
        },
        maxZoom: MAX_ZOOM_ON_OPEN,
        duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 800,
      },
    );
  }

  function stop() {
    const focusInside = card.contains(document.activeElement) || list.contains(document.activeElement);
    route = null;
    eraseSaved();
    delete section.dataset.route;
    card.hidden = true;
    list.hidden = true;
    hooks.setDimmed(false);
    drawMap();
    drawOffer();
    if (!focusInside) return;
    if (offer.hidden || suggest.disabled || suggest.offsetParent === null) hooks.focusMap();
    else suggest.focus();
  }

  const goTo = (to: number) => {
    if (!route || to < 0 || to > lastStep()) return;
    step = to;
    save();
    drawMap();
    drawCard();
  };

  suggest.addEventListener("click", () => {
    if (!suggestion || !here) return;
    show({ ...suggestion, start: here });
    save();
    card.focus({ preventScroll: true });
  });
  photoButton.addEventListener("click", () => {
    const place = route?.stops[step]?.place;
    if (place) showPhoto(place, photoButton);
  });
  previous.addEventListener("click", () => goTo(step - 1));
  next.addEventListener("click", () => goTo(step + 1));
  find(".route-stop").addEventListener("click", stop);
  // No step in the browser's history: "back" must leave the map, not undo a jump.
  toList.addEventListener("click", (event) => {
    event.preventDefault();
    const title = find("#route-title");
    title.focus({ preventScroll: true });
    title.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  map.on("click", (event) => {
    if (!route) return;
    // The first is the one drawn on top.
    const hit = map.queryRenderedFeatures(event.point, { layers: ["route-place"] })[0];
    if (hit) goTo(Number(hit.properties.stop));
  });
  map.on("mousemove", (event) => {
    if (!route) return;
    map.getCanvas().style.cursor = map.queryRenderedFeatures(event.point, { layers: ["route-place"] }).length > 0 ? "pointer" : "";
  });
  // For check-route.mjs, on each idle: the step drawn, where each number is.
  map.on("idle", () => {
    section.dataset.routeStep = String(step);
    section.dataset.routeDrawn = (route?.stops ?? [])
      .map(({ place }, i) => {
        const { x, y } = map.project(place.at);
        const drawn = map.queryRenderedFeatures([x, y], { layers: ["route-place"] }).some((feature) => feature.properties.stop === i);
        return drawn ? `${Math.round(x)},${Math.round(y)}` : "-";
      })
      .join(" ");
  });

  /**
   * A check box or a filter changed what the map shows (D6): a new route from
   * where the visitor is, or none. Returns the message to show when a route
   * stops because the position is not known.
   */
  function filtered(shown: ShownPlace[]): string | undefined {
    places = shown;
    drawOffer();
    if (!route) return undefined;
    if (suggestion && here) {
      show({ ...suggestion, start: here });
      save();
      return undefined;
    }
    // A route brought back while its distances load: decided once they are here.
    if (here && loading) {
      filteredWhileLoading = true;
      return undefined;
    }
    stop();
    return here ? undefined : data.route.stopped;
  }

  // An app left open for hours: the route ends as it would on opening the map.
  const expire = () => {
    if (route && Date.now() - steppedAt >= KEEP_MS) stop();
  };
  document.addEventListener("visibilitychange", expire);
  window.addEventListener("pageshow", expire);

  return {
    bringBack,
    isOn: () => route !== null,
    load,
    /**
     * Pixels that the lines under the button can still add once the distances
     * are there, so that the map can be framed clear of them.
     */
    heightToCome(): number {
      if (!loading) return 0;
      const before = offer.offsetHeight;
      reason.textContent = data.route.tooFew;
      reason.hidden = offerLeftOut.hidden = false;
      const after = offer.offsetHeight;
      drawOffer();
      return after - before;
    },
    /** The visitor has moved, or was just located. A route being walked stays as it is. */
    moved(at: LngLat, shown: ShownPlace[]) {
      here = at;
      places = shown;
      notice.hidden = true;
      void load();
      if (route) measure();
      else drawOffer();
    },
    filtered,
    /** The position is no longer known; `message` says why when it was refused. */
    lost(message?: string) {
      here = undefined;
      if (!route) drawOffer();
      notice.textContent = message ?? "";
      notice.hidden = !message;
    },
  };
}
