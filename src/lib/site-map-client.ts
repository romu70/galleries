// Browser side of the map of every photo (docs/map-plan.md, PR 3). Street art
// as circles, fonts as diamonds (D4, D5), each category in its own clustered
// source so a bubble keeps its shape and colour (D6). Pins are drawn by the
// map, not as DOM markers (D8).

import type { PinFeatureCollection } from "./site-map.mjs";
import { loadMapLibre, type MapLibre, type MapStyle } from "./map-loader";

export interface SiteMapData {
  bounds: [[number, number], [number, number]] | null;
  streetart: PinFeatureCollection;
  fonts: PinFeatureCollection;
  maplibreLocale: Record<string, string>;
}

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
  streetart: { source: "streetart", pin: "streetart-pin", bubble: "streetart-bubble" },
  fonts: { source: "fonts", pin: "fonts-pin", bubble: "fonts-bubble" },
} as const;
type Category = keyof typeof CATEGORIES;

type MapInstance = InstanceType<MapLibre["Map"]>;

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

function addLayers(map: MapInstance, data: SiteMapData): void {
  const pin = diamond(20, FONTS_COLOUR);
  const bubble = diamond(42, FONTS_COLOUR);
  map.addImage("fonts-pin", pin.image, { pixelRatio: pin.pixelRatio });
  map.addImage("fonts-bubble", bubble.image, { pixelRatio: bubble.pixelRatio });

  map.addSource("streetart", { type: "geojson", data: data.streetart, ...CLUSTER });
  map.addSource("fonts", { type: "geojson", data: data.fonts, ...CLUSTER });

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

// D6: a click on a bubble zooms to the level where it splits.
function zoomOnBubbles(map: MapInstance): void {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  for (const category of Object.keys(CATEGORIES) as Category[]) {
    const { source, bubble } = CATEGORIES[category];
    map.on("click", bubble, async (event) => {
      const feature = event.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      if (!feature || typeof clusterId !== "number") return;
      const geojson = map.getSource(source) as { getClusterExpansionZoom(id: number): Promise<number> } | undefined;
      if (!geojson) return;
      const zoom = await geojson.getClusterExpansionZoom(clusterId);
      const [lon, lat] = pointOf(feature);
      map.easeTo({ center: [lon, lat], zoom, duration: reduceMotion ? 0 : 500 });
    });
    map.on("mouseenter", bubble, () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", bubble, () => (map.getCanvas().style.cursor = ""));
  }
}

// D18: for the CI check (scripts/check-map.mjs), on each idle: per category,
// the pins on screen plus the photo-pin counts of the bubbles on screen; the
// zoom; and where one bubble is, in CSS pixels from the map's top left.
function report(map: MapInstance, section: HTMLElement): void {
  let bubble: string | undefined;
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
      if (!bubble && typeof props.cluster_id === "number") {
        const point = map.project(pointOf(feature));
        const shift = category === "streetart" ? -BUBBLE_SHIFT : BUBBLE_SHIFT;
        bubble = `${category},${Math.round(point.x + shift)},${Math.round(point.y)}`;
      }
    }
    section.dataset[`rendered${category === "streetart" ? "Streetart" : "Fonts"}`] = String(total);
  }
  section.dataset.zoom = map.getZoom().toFixed(2);
  section.dataset.bubble = bubble ?? "";
  section.dataset.state = "ready";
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
    section.dataset.state = "failed";
  };
  if (!container || !data.bounds) {
    fail("no pin");
    return;
  }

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
      // D15: framed on the pins of both categories.
      bounds: data.bounds,
      fitBoundsOptions: { padding: 48, maxZoom: MAX_ZOOM_ON_OPEN },
      // D14: the page does not scroll, so plain gestures move the map. North
      // stays up.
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
      addLayers(map, data);
    } catch (error) {
      fail(error);
      return;
    }
    zoomOnBubbles(map);
    map.on("idle", () => report(map, section));
  });
}
