// The walking distances between the pins of the map, for the suggested route
// (docs/route-plan.md, PR 2): src/data/walk-distances.json, matched to the pins
// of this build. Same pins in the same order as MapPage.astro.
import { getCollection } from "astro:content";
import walkDistances from "../data/walk-distances.json";
import { pinsVersion } from "../lib/pins-version";
import { matchPlaces, type RouteData } from "../lib/route.mjs";
import { buildSiteMapPins } from "../lib/site-map.mjs";

export async function GET() {
  const pins = buildSiteMapPins({
    streetarts: (await getCollection("streetarts")).map(({ id, data }) => ({ id, pubDate: data.pubDate, geo: data.geo, wall: data.wall?.id ?? null })),
    fonts: (await getCollection("fonts")).map(({ id, data }) => ({ id, pubDate: data.pubDate, geo: data.geo })),
    walls: (await getCollection("walls")).map(({ id, data }) => ({ id, lat: data.lat, lon: data.lon })),
  });
  const { attribution, places, distances } = walkDistances;
  const data: RouteData = {
    attribution,
    pins: pinsVersion(pins),
    recorded: {
      streetart: matchPlaces(pins.streetart, places, "streetart"),
      fonts: matchPlaces(pins.fonts, places, "fonts"),
    },
    distances: distances as RouteData["distances"],
  };
  return new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
}
