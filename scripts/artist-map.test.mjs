// Unit tests for src/lib/artist-map.mjs (docs/artist-map-plan.md, PR 1:
// D1, D9, D11, D18).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bounds, buildPins, distanceM, hasPins, parseGeo } from "../src/lib/artist-map.mjs";

const EARTH_RADIUS_M = 6371008.8;
const ORIGIN = { lat: 47.2, lon: -1.55 };

// A point `north` and `east` metres from ORIGIN.
function at(north, east = 0) {
  const lat = ORIGIN.lat + (north / EARTH_RADIUS_M) * (180 / Math.PI);
  const lon = ORIGIN.lon + (east / (EARTH_RADIUS_M * Math.cos((ORIGIN.lat * Math.PI) / 180))) * (180 / Math.PI);
  return { lat, lon };
}

function geo({ lat, lon }) {
  return `mlat=${lat}&mlon=${lon}#map=19/${lat}/${lon}`;
}

function photo(id, pubDate, point, wall) {
  return { id, pubDate: new Date(pubDate), geo: point ? geo(point) : "#", ...(wall ? { wall } : {}) };
}

const ids = (pin) => pin.photos.map((p) => p.id);

test("parseGeo: the site's format", () => {
  assert.deepEqual(parseGeo("mlat=47.19807&mlon=-1.54868#map=19/47.19807/-1.54868"), { lat: 47.19807, lon: -1.54868 });
});

test("parseGeo: negative longitude and latitude", () => {
  assert.deepEqual(parseGeo("mlat=-33.9&mlon=-70.65#map=18/-33.9/-70.65"), { lat: -33.9, lon: -70.65 });
});

test('parseGeo: "#", empty, missing or out-of-range values → null', () => {
  for (const value of ["#", "", "mlat=&mlon=#map=", "mlat=47.2#map=1/2/3", "mlat=95&mlon=1", "mlat=a&mlon=1", undefined, null]) {
    assert.equal(parseGeo(value), null, String(value));
  }
});

test("test helper: at() places points at the stated distance", () => {
  assert.ok(Math.abs(distanceM(at(0), at(12)) - 12) < 0.01);
  assert.ok(Math.abs(distanceM(at(0), at(0, 12)) - 12) < 0.01);
});

test("D1: a walled photo 500 m from its wall lands on the wall pin, at the wall's coordinates", () => {
  const wall = { id: "nantes-w001", ...at(0) };
  const pins = buildPins([photo("a", "2024-01-01", at(500), "nantes-w001")], [wall]);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].wallId, "nantes-w001");
  assert.equal(pins[0].lat, wall.lat);
  assert.equal(pins[0].lon, wall.lon);
  assert.deepEqual(ids(pins[0]), ["a"]);
});

test("a wall without lon: its photos use their own GPS", () => {
  const wall = { id: "nantes-w001", lat: ORIGIN.lat };
  const own = at(500);
  const pins = buildPins([photo("a", "2024-01-01", own, "nantes-w001")], [wall]);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].wallId, undefined);
  assert.equal(pins[0].lat, own.lat);
  assert.equal(pins[0].lon, own.lon);
});

test("a walled photo whose wall has no file entry and no GPS is left out", () => {
  assert.deepEqual(buildPins([photo("a", "2024-01-01", null, "nantes-w001")], []), []);
});

test("D18: an unwalled photo 10 m from a wall goes on the wall pin, at the wall's coordinates", () => {
  const wall = { id: "nantes-w001", ...at(0) };
  // The unwalled photo is the newest: the wall still comes first.
  const works = [photo("walled", "2024-01-01", at(0), "nantes-w001"), photo("free", "2025-01-01", at(10))];
  const pins = buildPins(works, [wall]);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].wallId, "nantes-w001");
  assert.equal(pins[0].lat, wall.lat);
  assert.equal(pins[0].lon, wall.lon);
  assert.deepEqual(ids(pins[0]), ["free", "walled"]);
});

test("D18: 10 m from a wall and 5 m from another unwalled photo → the wall wins", () => {
  const wall = { id: "nantes-w001", ...at(0) };
  const works = [
    photo("walled", "2023-01-01", at(0), "nantes-w001"),
    photo("x", "2024-01-01", at(10)),
    photo("y", "2025-01-01", at(10, 5)),
  ];
  const pins = buildPins(works, [wall]);
  assert.equal(pins.length, 1);
  assert.deepEqual(ids(pins[0]), ["y", "x", "walled"]);
});

test("D18: a wall none of the artist's photos is on is not an anchor", () => {
  const pins = buildPins([photo("free", "2025-01-01", at(10))], [{ id: "nantes-w001", ...at(0) }]);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].wallId, undefined);
});

test("D1: two unwalled photos 10 m apart → one pin, at the newest photo", () => {
  const pins = buildPins([photo("old", "2024-01-01", at(10)), photo("new", "2025-01-01", at(0))], []);
  assert.equal(pins.length, 1);
  assert.deepEqual(ids(pins[0]), ["new", "old"]);
  assert.deepEqual({ lat: pins[0].lat, lon: pins[0].lon }, at(0));
});

test("D1: two unwalled photos 20 m apart → two pins", () => {
  assert.equal(buildPins([photo("a", "2024-01-01", at(0)), photo("b", "2025-01-01", at(20))], []).length, 2);
});

test("D1: no chaining — A–B 12 m, B–C 12 m, A–C 24 m → two pins", () => {
  const works = [photo("a", "2025-01-01", at(0)), photo("b", "2024-01-01", at(12)), photo("c", "2023-01-01", at(24))];
  const pins = buildPins(works, []);
  assert.equal(pins.length, 2);
  assert.deepEqual(pins.map(ids), [["a", "b"], ["c"]]);
});

test("D1: same input in two orders → same pins", () => {
  const walls = [{ id: "nantes-w001", ...at(0) }, { id: "nantes-w002", ...at(200) }];
  const works = [
    photo("w1", "2024-03-01", at(300), "nantes-w001"),
    photo("w2", "2022-03-01", at(200), "nantes-w002"),
    photo("near-w1", "2025-01-01", at(8)),
    photo("a", "2024-01-01", at(50)),
    photo("b", "2024-01-01", at(62)),
    photo("c", "2023-01-01", at(74)),
    photo("same-day-1", "2023-06-01", at(1000)),
    photo("same-day-2", "2023-06-01", at(1010)),
    photo("nowhere", "2023-06-01", null),
  ];
  const forward = buildPins(works, walls);
  const backward = buildPins([...works].reverse(), [...walls].reverse());
  assert.deepEqual(backward, forward);
  // Rotations, too.
  for (let i = 1; i < works.length; i++) {
    assert.deepEqual(buildPins([...works.slice(i), ...works.slice(0, i)], walls), forward, `rotation ${i}`);
  }
});

test("D9: empty input → no pins, hasPins false", () => {
  assert.deepEqual(buildPins([], []), []);
  assert.equal(hasPins([], []), false);
  assert.equal(bounds([]), null);
});

test("D9: only unlocated photos → no pins, hasPins false", () => {
  const works = [photo("a", "2024-01-01", null), photo("b", "2024-01-02", null)];
  assert.deepEqual(buildPins(works, []), []);
  assert.equal(hasPins(works, []), false);
});

test("D9: unlocated photos are left off, located ones kept", () => {
  const pins = buildPins([photo("a", "2024-01-01", null), photo("b", "2024-01-02", at(0))], []);
  assert.deepEqual(pins.map(ids), [["b"]]);
  assert.equal(hasPins([photo("b", "2024-01-02", at(0))], []), true);
});

test("photos inside a pin are newest first", () => {
  const wall = { id: "nantes-w001", ...at(0) };
  const works = [
    photo("2022", "2022-01-01", at(0), "nantes-w001"),
    photo("2025", "2025-01-01", at(3)),
    photo("2023", "2023-01-01", at(0), "nantes-w001"),
    photo("2024", "2024-01-01", at(5)),
  ];
  const pins = buildPins(works, [wall]);
  assert.equal(pins.length, 1);
  assert.deepEqual(ids(pins[0]), ["2025", "2024", "2023", "2022"]);
});

test("bounds: [[west, south], [east, north]]", () => {
  assert.deepEqual(
    bounds([
      { lat: 41.9, lon: 8.7 },
      { lat: 47.6, lon: -2.7 },
      { lat: 40.8, lon: 14.2 },
    ]),
    [
      [-2.7, 40.8],
      [14.2, 47.6],
    ],
  );
});
