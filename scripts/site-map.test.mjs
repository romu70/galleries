// Unit tests for src/lib/site-map.mjs (docs/map-plan.md, PR 1: D2, D3, D13;
// filterPins: docs/map-phase2-plan.md, PR 3),
// plus invariants on the real content read by scripts/site-map-counts.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPins, distanceM, parseGeo } from "../src/lib/artist-map.mjs";
import { buildSiteMapPins, filterPins, lngLatDistanceM, siteBounds, sortByDistance, toFeatureCollection } from "../src/lib/site-map.mjs";
import { readSiteContent } from "./site-map-counts.mjs";

const EARTH_RADIUS_M = 6371008.8;
const ORIGIN = { lat: 47.2, lon: -1.55 };

// A point `north` and `east` metres from ORIGIN.
function at(north, east = 0) {
  const lat = ORIGIN.lat + (north / EARTH_RADIUS_M) * (180 / Math.PI);
  const lon = ORIGIN.lon + (east / (EARTH_RADIUS_M * Math.cos((ORIGIN.lat * Math.PI) / 180))) * (180 / Math.PI);
  return { lat, lon };
}

function photo(id, pubDate, point, wall) {
  const geo = point ? `mlat=${point.lat}&mlon=${point.lon}#map=19/${point.lat}/${point.lon}` : "#";
  return { id, pubDate: new Date(pubDate), geo, ...(wall ? { wall } : {}) };
}

const ids = (pins) => pins.map((pin) => pin.photos.map((p) => p.id));

test("a font 5 m from a street-art photo stays on a font pin (D3)", () => {
  const pins = buildSiteMapPins({
    streetarts: [photo("sa", "2024-01-01", at(0))],
    fonts: [photo("font", "2024-01-01", at(5))],
    walls: [],
  });
  assert.deepEqual(ids(pins.streetart), [["sa"]]);
  assert.deepEqual(ids(pins.fonts), [["font"]]);
});

test("a font 5 m from a wall is not put on the wall (D3)", () => {
  const wall = { id: "nantes-w001", ...at(0) };
  const pins = buildSiteMapPins({
    streetarts: [photo("sa", "2024-01-01", at(300), "nantes-w001")],
    fonts: [photo("font", "2024-01-01", at(5)), photo("font-with-wall", "2024-01-02", at(6), "nantes-w001")],
    walls: [wall],
  });
  assert.equal(pins.streetart.length, 1);
  assert.equal(pins.streetart[0].wallId, "nantes-w001");
  assert.deepEqual(ids(pins.streetart), [["sa"]]);
  assert.equal(pins.fonts.length, 1);
  assert.equal(pins.fonts[0].wallId, undefined);
  assert.deepEqual(ids(pins.fonts), [["font-with-wall", "font"]]);
});

test("fonts use the 15 m rule: 10 m apart → one pin, 20 m apart → two (D3)", () => {
  const near = buildSiteMapPins({ streetarts: [], fonts: [photo("a", "2024-01-01", at(0)), photo("b", "2024-01-02", at(10))], walls: [] });
  assert.equal(near.fonts.length, 1);
  const far = buildSiteMapPins({ streetarts: [], fonts: [photo("a", "2024-01-01", at(0)), photo("b", "2024-01-02", at(20))], walls: [] });
  assert.equal(far.fonts.length, 2);
});

test("street-art pins are buildPins' pins (D2)", () => {
  const walls = [{ id: "reze-w001", ...at(100) }];
  const streetarts = [
    photo("w1", "2024-01-01", at(600), "reze-w001"),
    photo("near-wall", "2024-02-01", at(110)),
    photo("a", "2024-03-01", at(0)),
    photo("b", "2024-04-01", at(12)),
    photo("c", "2024-05-01", at(24)),
    photo("nowhere", "2024-06-01", null),
  ];
  assert.deepEqual(buildSiteMapPins({ streetarts, fonts: [], walls }).streetart, buildPins(streetarts, walls));
});

test("photos without position are left out", () => {
  const pins = buildSiteMapPins({ streetarts: [photo("sa", "2024-01-01", null)], fonts: [photo("font", "2024-01-01", null)], walls: [] });
  assert.deepEqual(pins, { streetart: [], fonts: [] });
});

test("toFeatureCollection: one point per pin, [lon, lat], index and photo count", () => {
  const pins = [
    { lat: 47.2, lon: -1.55, photos: [{}, {}] },
    { lat: 40.85, lon: 14.25, photos: [{}] },
  ];
  assert.deepEqual(toFeatureCollection(pins), {
    type: "FeatureCollection",
    features: [
      { type: "Feature", geometry: { type: "Point", coordinates: [-1.55, 47.2] }, properties: { pin: 0, photos: 2 } },
      { type: "Feature", geometry: { type: "Point", coordinates: [14.25, 40.85] }, properties: { pin: 1, photos: 1 } },
    ],
  });
  assert.deepEqual(toFeatureCollection([]), { type: "FeatureCollection", features: [] });
});

test("siteBounds covers both categories; no pin → null", () => {
  const streetart = [{ lat: 47.2, lon: -1.55 }];
  const fonts = [
    { lat: 40.85, lon: 14.25 },
    { lat: 48.86, lon: 2.35 },
  ];
  assert.deepEqual(siteBounds(streetart, fonts), [
    [-1.55, 40.85],
    [14.25, 48.86],
  ]);
  assert.equal(siteBounds([], []), null);
  assert.equal(siteBounds(), null);
});

// filterPins (docs/map-phase2-plan.md, PR 3).
test("filterPins: no match → no pin (phase 2 D13, D20)", () => {
  const pins = [{ photos: ["a", "b"] }, { photos: ["c"] }];
  assert.deepEqual(filterPins(pins, () => false), []);
  assert.deepEqual(filterPins([], () => true), []);
});

test("filterPins: a partial pin keeps only its matching photos, in order, and its index (phase 2 D13)", () => {
  const pins = [{ photos: ["a1", "b1", "a2"] }, { photos: ["b2"] }, { photos: ["a3"] }];
  assert.deepEqual(filterPins(pins, (p) => p.startsWith("a")), [
    { index: 0, photos: ["a1", "a2"] },
    { index: 2, photos: ["a3"] },
  ]);
});

test("filterPins: a whole pin keeps every photo; the input is not changed (phase 2 D13)", () => {
  const pins = [{ photos: ["a1", "a2"] }, { photos: ["b1"] }];
  const before = structuredClone(pins);
  const kept = filterPins(pins, (p) => p.startsWith("a"));
  assert.deepEqual(kept, [{ index: 0, photos: ["a1", "a2"] }]);
  assert.deepEqual(pins, before);
  assert.notEqual(kept[0].photos, pins[0].photos);
});

const lngLat = ({ lat, lon }) => [lon, lat];

test("lngLatDistanceM reads [lon, lat] and equals distanceM", () => {
  const [a, b] = [at(0), at(300, 400)];
  assert.equal(lngLatDistanceM(lngLat(a), lngLat(b)), distanceM(a, b));
  assert.ok(Math.abs(lngLatDistanceM(lngLat(a), lngLat(b)) - 500) < 0.1);
});

test("sortByDistance: nearest first, ties keep their order, the input is left alone", () => {
  const place = (name, point) => ({ name, at: lngLat(point) });
  const places = [place("far", at(900)), place("tie 1", at(50)), place("tie 2", at(50)), place("near", at(0, 20))];
  const before = [...places];
  const sorted = sortByDistance(lngLat(ORIGIN), places);
  assert.deepEqual(sorted.map(({ place }) => place.name), ["near", "tie 1", "tie 2", "far"]);
  assert.deepEqual(sorted.map(({ metres }) => Math.round(metres)), [20, 50, 50, 900]);
  assert.deepEqual(places, before);
  assert.deepEqual(sortByDistance(lngLat(ORIGIN), []), []);
});

// Real content: invariants, not figures, so an ingest that adds photos does not
// break CI. The figures come from `node scripts/site-map-counts.mjs`.
test("real content: each located photo is on exactly one pin of its category", () => {
  const content = readSiteContent();
  const pins = buildSiteMapPins(content);
  for (const [name, entries, list] of [
    ["streetart", content.streetarts, pins.streetart],
    ["fonts", content.fonts, pins.fonts],
  ]) {
    const onPins = list.flatMap((pin) => pin.photos.map((p) => p.id)).sort();
    const located = entries.filter((e) => parseGeo(e.geo)).map((e) => e.id).sort();
    assert.deepEqual(onPins, located, name);
    assert.ok(list.length > 0, `${name}: no pin`);
    assert.equal(toFeatureCollection(list).features.length, list.length, name);
  }
});

test("real content: one street-art pin per wall with coordinates that has photos; fonts have no wall pin", () => {
  const content = readSiteContent();
  const pins = buildSiteMapPins(content);
  const located = new Set(content.walls.filter((w) => typeof w.lat === "number" && typeof w.lon === "number").map((w) => w.id));
  const used = new Set(content.streetarts.map((e) => e.wall).filter((id) => id && located.has(id)));
  const wallPins = pins.streetart.filter((pin) => pin.wallId).map((pin) => pin.wallId).sort();
  assert.deepEqual(wallPins, [...used].sort());
  assert.equal(pins.fonts.filter((pin) => pin.wallId).length, 0);
});
