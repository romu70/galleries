// Tests of the suggested route (docs/route-plan.md, PR 2).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { estimate, matchPlaces, METRES_PER_MINUTE, MIN_PLACES, MINUTES_PER_PLACE, paintedOver, ROUTE_MINUTES, suggestRoute, walkBetween } from "../src/lib/route.mjs";
import { filtersOf, KEEP_MS, parseSaved, resume, searchOf } from "../src/lib/saved-route.mjs";

// Metres east and north of (0, 0).
const METRES_PER_DEGREE = 111_195;
const lngLat = (x, y) => [x / METRES_PER_DEGREE, y / METRES_PER_DEGREE];
const place = (index, x, y, category = "streetart") => ({ category, index, at: lngLat(x, y) });
const geoPoint = (x, y) => ({ lon: x / METRES_PER_DEGREE, lat: y / METRES_PER_DEGREE });
const estimated = (a, b) => estimate(a.at, b.at);
const order = (route) => route.stops.map((stop) => stop.place.index);

// --- Works still there (D14)

const photo = (id, date, tag, wall = "w") => ({ id, pubDate: new Date(date), tag, wall });
const gone = (...photos) => {
  const ids = [...paintedOver(photos)].sort();
  assert.deepEqual([...paintedOver(photos.toReversed())].sort(), ids, "the order of the photos changes nothing");
  return ids;
};

test("a work is painted over by another artist, or by an unknown one", () => {
  assert.deepEqual(gone(photo("a", "2023-01-01", "Ador"), photo("b", "2024-01-01", "Korsé")), ["a"]);
  assert.deepEqual(gone(photo("a", "2023-01-01", "Ador"), photo("b", "2024-01-01", "unknown")), ["a"]);
});

test("an unknown work followed by another unknown one counts as painted over", () => {
  assert.deepEqual(gone(photo("a", "2023-01-01", "unknown"), photo("b", "2024-01-01", "unknown")), ["a"]);
});

test("a wall photographed again, or repainted by the same artist, is not painted over", () => {
  assert.deepEqual(gone(photo("a", "2023-01-01", "Ador"), photo("b", "2024-01-01", "Ador")), []);
  assert.deepEqual(gone(photo("a", "2023-01-01", "Ador"), photo("b", "2024-01-01", "Ador + Gaëts")), []);
});

test("one of two artists left is painted over; so is a work the artist came back over", () => {
  assert.deepEqual(gone(photo("a", "2023-01-01", "Ador + Gaëts"), photo("b", "2024-01-01", "Ador")), ["a"]);
  assert.deepEqual(gone(photo("a", "2022-01-01", "Ador"), photo("b", "2023-01-01", "Korsé"), photo("c", "2024-01-01", "Ador")), ["b"]);
});

test("the photos of the latest day all count", () => {
  assert.deepEqual(gone(photo("a", "2024-01-01", "Ador"), photo("b", "2024-01-01", "unknown"), photo("c", "2023-01-01", "Ador")), []);
});

test("walls do not mix, and a photo with no wall is still there", () => {
  assert.deepEqual(gone(photo("a", "2023-01-01", "Ador", "w1"), photo("b", "2024-01-01", "Korsé", "w2"), photo("c", "2020-01-01", "Stend", null), photo("d", "2024-01-01", "Ador", null)), []);
});

// --- Matching pins to the recorded places

test("two pins near one recorded place: the closest has it, in both orders", () => {
  const places = [{ category: "streetart", ...geoPoint(0, 0) }];
  const [near, far] = [geoPoint(4, 0), geoPoint(12, 0)];
  assert.deepEqual(matchPlaces([near, far], places, "streetart"), [0, null]);
  assert.deepEqual(matchPlaces([far, near], places, "streetart"), [null, 0]);
});

test("a pin matches within 25 m and in its own category only", () => {
  const places = [{ category: "fonts", ...geoPoint(0, 0) }, { category: "streetart", ...geoPoint(100, 0) }];
  assert.deepEqual(matchPlaces([geoPoint(0, 0), geoPoint(80, 0), geoPoint(130, 0)], places, "streetart"), [null, 1, null]);
});

// --- Distances

test("calculated in both directions, too far when absent, estimated when not recorded", () => {
  const walk = walkBetween({ recorded: { streetart: [1, 0, null], fonts: [2] }, distances: [[[1, 400]], [], []] });
  const [a, b, c] = [place(0, 0, 0), place(1, 100, 0), place(2, 200, 0)];
  assert.equal(walk(a, b), 400);
  assert.equal(walk(b, a), 400);
  assert.equal(walk(a, place(0, 50, 0, "fonts")), Infinity);
  assert.ok(Math.abs(walk(a, c) - 300) < 1);
});

// --- The route

test("a square is walked around, not across", () => {
  const corners = [place(0, 100, 100), place(1, 0, 100), place(2, 100, 0)];
  const route = suggestRoute(lngLat(0, 0), corners, estimated);
  assert.ok(["1,0,2", "2,0,1"].includes(order(route).join()), order(route).join());
  assert.ok(Math.abs(route.metres - 600) < 1);
  assert.ok(Math.abs(route.minutes - (600 / METRES_PER_MINUTE + 3 * MINUTES_PER_PLACE)) < 0.1);
  assert.equal(route.metres, route.stops.reduce((sum, stop) => sum + stop.metres, 0) + route.back);
});

test("a place that does not fit in the 30 minutes is left out", () => {
  const near = [place(0, 50, 0), place(1, 50, 50), place(2, 0, 50)];
  assert.deepEqual(order(suggestRoute(lngLat(0, 0), [...near, place(3, 900, 0)], estimated)).sort(), [0, 1, 2]);
});

test("fewer than 3 places in reach give nothing", () => {
  assert.equal(suggestRoute(lngLat(0, 0), [], estimated), null);
  assert.equal(suggestRoute(lngLat(0, 0), [place(0, 50, 0), place(1, 0, 50)], estimated), null);
  assert.equal(suggestRoute(lngLat(0, 0), [place(0, 50, 0), place(1, 0, 50), place(2, 5000, 0)], estimated), null);
});

test("two places too far apart on foot are not walked one after the other", () => {
  // Across a river from each other, whatever the straight line says.
  const banks = [place(0, 100, 0), place(1, 120, 0), place(2, 140, 0), place(3, 130, 10)];
  const walk = (a, b) => ((a.index === 3) !== (b.index === 3) ? Infinity : estimated(a, b));
  const route = suggestRoute(lngLat(0, 0), banks, walk);
  assert.deepEqual(order(route).sort(), [0, 1, 2]);
  assert.ok(Number.isFinite(route.metres));
});

test("a nearest place cut off from the others does not prevent a route", () => {
  const places = [place(0, 30, 0), place(1, -60, 0), place(2, -80, 0), place(3, -100, 0)];
  const walk = (a, b) => (a.index === 0 || b.index === 0 ? Infinity : estimated(a, b));
  assert.deepEqual(order(suggestRoute(lngLat(0, 0), places, walk)).sort(), [1, 2, 3]);
});

// Nantes and Rezé as they were on 2026-12-24, so that new photos do not change
// the result.
test("100 starts in Nantes: at most 30 minutes, no place twice, the same each time", () => {
  const { places, distances } = JSON.parse(readFileSync(new URL("./fixtures/route-nantes.json", import.meta.url), "utf8"));
  const recorded = { streetart: [], fonts: [] };
  const shown = places.map(({ category, lat, lon }, row) => ({ category, index: recorded[category].push(row) - 1, at: [lon, lat] }));
  const walk = walkBetween({ recorded, distances });

  const legsOf = (stops, start) => {
    const metres = (a, b) => (a === null || b === null ? estimate(start, (a ?? b).at) : walk(a, b));
    return stops.concat(null).reduce((sum, stop, i) => sum + metres(stops[i - 1] ?? null, stop), 0);
  };
  let found = 0;
  let stopsInAll = 0;
  for (let i = 0; i < 100; i++) {
    // Around each third place or so, up to 300 m away.
    const [lon, lat] = shown[(i * 3) % shown.length].at;
    const metres = (i * 37) % 300;
    const start = [lon + (metres * Math.cos(i)) / 75_550, lat + (metres * Math.sin(i)) / METRES_PER_DEGREE];
    const route = suggestRoute(start, shown, walk);
    assert.deepEqual(suggestRoute(start, shown, walk), route);
    if (!route) continue;
    found++;
    assert.ok(route.minutes <= ROUTE_MINUTES, `start ${i}: ${route.minutes} min`);
    assert.ok(route.stops.length >= MIN_PLACES);
    const stops = route.stops.map((stop) => stop.place);
    assert.equal(new Set(stops).size, stops.length);
    stopsInAll += stops.length;
    assert.ok(Math.abs(legsOf(stops, start) - route.metres) < 0.01);
    // The loop does not cross itself: no part of it is shorter reversed.
    for (let from = 0; from < stops.length; from++) {
      for (let to = from + 2; to <= stops.length; to++) {
        const reversed = [...stops.slice(0, from), ...stops.slice(from, to).reverse(), ...stops.slice(to)];
        assert.ok(legsOf(reversed, start) >= route.metres - 0.02, `start ${i}: shorter with ${from}-${to} reversed`);
      }
    }
  }
  // Exact, as the places are frozen: a lower number is a poorer route.
  assert.deepEqual({ found, stopsInAll }, { found: 94, stopsInAll: 621 });
});

// --- The route kept on the device (D12, PR 5)

const NOW = Date.parse("2026-12-24T12:00:00Z");
const kept = { works: [["streetart", "a"], ["fonts", "a"], ["streetart", "b"], ["streetart", "c"]], step: 1, filters: { artist: null, q: null, show: null }, time: NOW };
// One place per list of photo ids; "!" marks a work painted over.
const spots = (category, ...lists) => lists.map((ids) => ({ category, photos: ids.map((id) => (id.startsWith("!") ? { id: id.slice(1), gone: true } : { id })) }));
const resumed = (places, saved = kept) => {
  const found = resume(saved, places);
  return found && [found.stops.map(({ place, photo }) => `${place.category} ${photo.id}`), found.step];
};

test("a kept route is read back for 3 hours after its last step", () => {
  assert.deepEqual(parseSaved(JSON.stringify(kept), NOW), kept);
  assert.deepEqual(parseSaved(JSON.stringify(kept), NOW + KEEP_MS - 1), kept);
  assert.equal(parseSaved(JSON.stringify(kept), NOW + KEEP_MS), null);
  assert.equal(parseSaved(JSON.stringify(kept), NOW - 1), null, "a time to come");
});

test("an unreadable kept route is refused", () => {
  const without = (changes) => JSON.stringify({ ...kept, ...changes });
  for (const text of ["", "{", "null", "[]", "3", without({ works: "a" }), without({ works: kept.works.slice(0, 2) }), without({ works: [...kept.works, ["streetart"]] }), without({ works: [...kept.works, ["streetart", 3]] }), without({ step: -1 }), without({ step: "1" }), without({ filters: undefined }), without({ filters: { artist: 3, q: null, show: null } }), without({ time: null })])
    assert.equal(parseSaved(text, NOW), null, text);
});

test("the filters go to the address and back", () => {
  for (const search of ["", "?artist=ador", "?q=a+b%26c", "?artist=ador&q=x&show=fonts"]) assert.equal(searchOf(filtersOf(search)), search);
  assert.equal(searchOf(filtersOf("?utm=1&show=fonts")), "?show=fonts");
  assert.equal(searchOf(filtersOf("?show=bad")), "");
});

test("the kept works are found again, by category and id", () => {
  const all = [...spots("streetart", ["c"], ["b"], ["a"]), ...spots("fonts", ["b"], ["a"])];
  assert.deepEqual(resumed(all), [["streetart a", "fonts a", "streetart b", "streetart c"], 1]);
});

test("a photo added to a place since does not replace the kept one", () => {
  const all = [...spots("streetart", ["new", "a"], ["b"], ["c"]), ...spots("fonts", ["a"])];
  assert.deepEqual(resumed(all), [["streetart a", "fonts a", "streetart b", "streetart c"], 1]);
});

test("a work gone or painted over is skipped, and the next one is current", () => {
  assert.deepEqual(resumed(spots("streetart", ["a"], ["b"], ["c"])), [["streetart a", "streetart b", "streetart c"], 1]);
  assert.deepEqual(resumed([...spots("streetart", ["!a"], ["b"], ["c"]), ...spots("fonts", ["a"])]), [["fonts a", "streetart b", "streetart c"], 0]);
  const last = { ...kept, step: 3 };
  assert.deepEqual(resumed([...spots("streetart", ["a"], ["b"]), ...spots("fonts", ["a"])], last), [["streetart a", "fonts a", "streetart b"], 2], "nothing after it: the last");
});

test("two works that share a place now count once", () => {
  const all = [...spots("streetart", ["a"], ["b", "c"]), ...spots("fonts", ["a"])];
  assert.deepEqual(resumed(all, { ...kept, step: 3 }), [["streetart a", "fonts a", "streetart b"], 2]);
  assert.equal(resumed([...spots("streetart", ["a", "b", "c"]), ...spots("fonts", ["a"])]), null);
});

test("on the way back, the kept route opens on its last work", () => {
  const all = [...spots("streetart", ["a"], ["b"], ["c"]), ...spots("fonts", ["a"])];
  assert.equal(resumed(all, { ...kept, step: 4 })[1], 3);
});

test("fewer than 3 kept works left: no route", () => {
  assert.equal(resumed(spots("streetart", ["a"], ["b"])), null);
});
