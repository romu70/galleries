// Tests of the walking distances (docs/route-plan.md, PR 1). No package needed:
// CI runs them without node_modules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { distanceM } from "../src/lib/artist-map.mjs";
import { groupAreas, MAX_WALK_M, walkDistances } from "./walk-network.mjs";

// A made-up town around (0, 0), described in metres east and north.
const METRES_PER_DEGREE = 111_195;
const at = (x, y) => ({ lon: x / METRES_PER_DEGREE, lat: y / METRES_PER_DEGREE });
const street = (points, connectors = [], roadClass = "residential") => ({
  class: roadClass,
  coordinates: points.map(([x, y]) => [x / METRES_PER_DEGREE, y / METRES_PER_DEGREE]),
  connectors: connectors.map(([id, position]) => ({ id, at: position })),
});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1, `${actual} m, expected ${expected} m`);

// Two quays 50 m apart, joined by one bridge 300 m to the east.
const quays = [
  street([[0, 0], [300, 0]], [["south", 1]]),
  street([[0, 50], [300, 50]], [["north", 1]]),
];
const bridge = street([[300, 0], [300, 50]], [["south", 0], ["north", 1]]);

test("two works facing each other across a river are joined by the bridge", () => {
  const [[i, j, metres]] = walkDistances([at(0, 0), at(0, 50)], [...quays, bridge]);
  assert.deepEqual([i, j], [0, 1]);
  near(metres, 650);
});

test("streets that cross without a connector are not joined", () => {
  const over = street([[150, -100], [150, 150]]);
  const [[, , metres]] = walkDistances([at(0, 0), at(0, 50)], [...quays, bridge, over]);
  near(metres, 650);
});

test("a motorway or a trunk road is not walked", () => {
  for (const roadClass of ["motorway", "motorway_link", "trunk", "trunk_link"]) {
    const shortcut = street([[0, 0], [0, 50]], [["a", 0], ["b", 1]], roadClass);
    const joined = [
      street([[0, 0], [300, 0]], [["a", 0], ["south", 1]]),
      street([[0, 50], [300, 50]], [["b", 0], ["north", 1]]),
    ];
    near(walkDistances([at(0, 0), at(0, 50)], [...joined, bridge, shortcut])[0][2], 650);
  }
});

test("a connector in the middle of a street joins it", () => {
  const main = street([[0, 0], [200, 0]], [["corner", 0.5]]);
  const side = street([[100, 0], [100, 80]], [["corner", 0]]);
  near(walkDistances([at(0, 0), at(100, 80)], [main, side])[0][2], 180);
});

test("works along one street, away from it, count the way to the street", () => {
  const pairs = walkDistances([at(20, 10), at(120, -5), at(20, -5)], [street([[0, 0], [300, 0]])]);
  assert.deepEqual(pairs.map(([i, j]) => [i, j]), [[0, 1], [0, 2], [1, 2]]);
  near(pairs[0][2], 115);
  near(pairs[1][2], 15);
  near(pairs[2][2], 110);
});

test("a place joins the pavement as well as the road drawn next to it", () => {
  // The two meet only at the far end; one work is nearer the road, the other
  // nearer the pavement.
  const road = street([[0, 0], [400, 0]], [["end", 1]]);
  const pavement = street([[0, 6], [394, 6], [400, 0]], [["end", 1]]);
  near(walkDistances([at(50, 1), at(150, 5)], [road, pavement])[0][2], 106);
});

test("a path that leads nowhere is not used, even if it is nearer", () => {
  const island = street([[0, 70], [10, 70]]);
  near(walkDistances([at(0, 0), at(0, 70)], [...quays, bridge, island])[0][2], 670);
});

test("pairs too far apart are left out", () => {
  const road = street([[0, 0], [3000, 0]]);
  const places = [at(0, 0), at(MAX_WALK_M - 5, 0), at(MAX_WALK_M + 5, 0)];
  assert.deepEqual(walkDistances(places, [road]).map(([i, j]) => [i, j]), [[0, 1], [1, 2]]);
});

test("no street around the places is an error, not an empty result", () => {
  assert.throws(() => walkDistances([at(0, 0), at(10, 0)], []), /no walkable street/);
});

test("areas hold the places a walk can join, with a margin; a place alone gives none", () => {
  const places = [at(0, 0), at(50_000, 0), at(1000, 0), at(2000, 0), at(90_000, 0), at(90_100, 0)];
  const areas = groupAreas(places);
  assert.deepEqual(areas.map((area) => area.members), [[0, 2, 3], [4, 5]]);
  const [west, south, east, north] = areas[0].box.map((degrees) => degrees * METRES_PER_DEGREE);
  assert.ok(west <= -999 && south <= -999 && east >= 2999 && north >= 999);
});

// The committed file, whatever photos it was made from: it can be older than
// the content, so it is not compared with it.
test("walk-distances.json: sorted, credited, no distance shorter than the straight line", () => {
  const { attribution, places, distances } = JSON.parse(readFileSync(new URL("../src/data/walk-distances.json", import.meta.url), "utf8"));
  assert.match(attribution, /OpenStreetMap.*Open Database License.*TomTom/);
  assert.equal(distances.length, places.length);
  assert.ok(distances.flat().length > 0);
  distances.forEach((row, i) => {
    row.forEach(([j, metres], k) => {
      assert.ok(Number.isInteger(j) && j > (k === 0 ? i : row[k - 1][0]) && j < places.length, `place ${i}: index ${j}`);
      assert.ok(Number.isInteger(metres) && metres <= MAX_WALK_M, `places ${i} and ${j}: ${metres} m`);
      const straight = distanceM(places[i], places[j]);
      assert.ok(metres >= straight - 5, `places ${i} and ${j}: ${metres} m walked, ${Math.round(straight)} m in a straight line`);
    });
  });
});
