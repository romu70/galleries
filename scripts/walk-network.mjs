// Walking distances between the places of the map, from street segments
// (docs/route-plan.md, PR 1). Pure functions with no package needed, used by
// scripts/walk-distances.mjs and tested by scripts/walk-network.test.mjs.
import { distanceM } from "../src/lib/artist-map.mjs";

// 15 minutes at 4.5 km/h, more than one leg of a 30-minute route can take.
export const MAX_WALK_M = 1125;

// Around the places of an area, so that a detour outside their box is found.
const AREA_MARGIN_M = 1000;

const NOT_WALKABLE = new Set(["motorway", "motorway_link", "trunk", "trunk_link"]);

const SAME_STREET_M = 10;

const METRES_PER_DEGREE = 111_195;

// Flat x / y in metres around a latitude, exact enough over a few kilometres.
function projection(lat0) {
  const kx = METRES_PER_DEGREE * Math.cos((lat0 * Math.PI) / 180);
  return ([lon, lat]) => [lon * kx, lat * METRES_PER_DEGREE];
}

/**
 * Groups of places that can be within `maxM` of each other, directly or through
 * other places. `members` are indexes in `places`; `box` is
 * [west, south, east, north], margin included. A place alone gives no group.
 * @param {{ lat: number, lon: number }[]} places
 * @returns {{ members: number[], box: [number, number, number, number] }[]}
 */
export function groupAreas(places, maxM = MAX_WALK_M) {
  const areas = [];
  const seen = new Set();
  places.forEach((_, start) => {
    if (seen.has(start)) return;
    seen.add(start);
    const members = [start];
    for (const current of members) {
      places.forEach((place, index) => {
        if (seen.has(index) || distanceM(places[current], place) > maxM) return;
        seen.add(index);
        members.push(index);
      });
    }
    if (members.length < 2) return;
    members.sort((a, b) => a - b);
    const lats = members.map((i) => places[i].lat);
    const lons = members.map((i) => places[i].lon);
    const dLat = AREA_MARGIN_M / METRES_PER_DEGREE;
    const dLon = dLat / Math.cos((Math.max(...lats.map(Math.abs)) * Math.PI) / 180);
    areas.push({
      members,
      box: [Math.min(...lons) - dLon, Math.min(...lats) - dLat, Math.max(...lons) + dLon, Math.max(...lats) + dLat],
    });
  });
  return areas;
}

// The street network as nodes (positions in metres) and edges. Segments meet
// only at their shared connectors: two that cross without one (a bridge over a
// quay) stay apart. Only the largest connected part is kept, so that a place
// is not attached to a path that leads nowhere.
function buildNetwork(segments, project) {
  const points = [];
  const links = [];
  const connectors = new Map();
  const addNode = (point) => {
    points.push(point);
    links.push([]);
    return points.length - 1;
  };

  for (const { class: roadClass, coordinates, connectors: joints } of segments) {
    if (NOT_WALKABLE.has(roadClass) || coordinates.length < 2) continue;
    const line = coordinates.map(project);
    const along = [0];
    for (let i = 1; i < line.length; i++) {
      along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    }
    const length = along[along.length - 1];
    const pointAt = (distance) => {
      let i = 1;
      while (i < along.length - 1 && along[i] < distance) i++;
      const step = along[i] - along[i - 1];
      const t = step === 0 ? 0 : Math.min(1, Math.max(0, (distance - along[i - 1]) / step));
      return [line[i - 1][0] + t * (line[i][0] - line[i - 1][0]), line[i - 1][1] + t * (line[i][1] - line[i - 1][1])];
    };
    const stops = [
      ...joints.map(({ id, at }) => ({ distance: at * length, id })),
      ...along.map((distance) => ({ distance, id: null })),
    ].sort((a, b) => a.distance - b.distance);

    let previous = null;
    for (const { distance, id } of stops) {
      let node = id === null ? undefined : connectors.get(id);
      if (node === undefined) {
        node = addNode(pointAt(distance));
        if (id !== null) connectors.set(id, node);
      }
      if (previous && previous.node !== node) {
        const metres = distance - previous.distance;
        links[previous.node].push([node, metres]);
        links[node].push([previous.node, metres]);
      }
      previous = { node, distance };
    }
  }

  const part = new Array(points.length).fill(-1);
  let largest = { id: -1, size: 0 };
  for (let start = 0, id = 0; start < points.length; start++) {
    if (part[start] !== -1) continue;
    part[start] = id;
    const stack = [start];
    let size = 0;
    while (stack.length > 0) {
      const node = stack.pop();
      size++;
      for (const [next] of links[node]) {
        if (part[next] !== -1) continue;
        part[next] = id;
        stack.push(next);
      }
    }
    if (size > largest.size) largest = { id, size };
    id++;
  }

  const edges = [];
  links.forEach((list, from) => {
    if (part[from] !== largest.id) return;
    for (const [to, metres] of list) if (from < to) edges.push([from, to, metres]);
  });
  return { points, links, edges };
}

// Where a place joins the network: the nearest street, and every other one at
// most SAME_STREET_M farther. A road, its pavement and its cycle path are often
// drawn apart and joined far away, and the photo's position is not precise
// enough to tell which one it was taken from.
// Each with how far along the edge it is and its distance to the place, in a
// straight line.
function attach([x, y], { points, edges }) {
  const all = edges.map(([from, to, metres]) => {
    const [ax, ay] = points[from];
    const dx = points[to][0] - ax;
    const dy = points[to][1] - ay;
    const square = dx * dx + dy * dy;
    const t = square === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / square));
    return { from, to, metres, fromStart: t * metres, away: Math.hypot(x - ax - t * dx, y - ay - t * dy) };
  });
  const nearest = all.reduce((least, { away }) => Math.min(least, away), Infinity);
  return all.filter(({ away }) => away <= nearest + SAME_STREET_M);
}

// Distances from the starting nodes to every node within `maxM` (Dijkstra,
// with a binary heap).
function reach(starts, links, maxM) {
  const settled = new Map();
  const heap = [];
  const push = (item) => {
    let i = heap.push(item) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent][0] <= heap[i][0]) break;
      [heap[parent], heap[i]] = [heap[i], heap[parent]];
      i = parent;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length === 0) return top;
    heap[0] = last;
    for (let i = 0; ; ) {
      let child = 2 * i + 1;
      if (child >= heap.length) break;
      if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
      if (heap[i][0] <= heap[child][0]) break;
      [heap[i], heap[child]] = [heap[child], heap[i]];
      i = child;
    }
    return top;
  };

  for (const [node, metres] of starts) push([metres, node]);
  while (heap.length > 0) {
    const [metres, node] = pop();
    if (metres > maxM) break;
    if (settled.has(node)) continue;
    settled.set(node, metres);
    for (const [next, step] of links[node]) if (!settled.has(next)) push([metres + step, next]);
  }
  return settled;
}

/**
 * Walking distances between places, in whole metres, as [i, j, metres] with
 * i < j, for each pair within `maxM`. Each place joins the network at the
 * street nearest to it (see attach); the straight line to it is counted.
 * @param {{ lat: number, lon: number }[]} places
 * @param {{ class: string | null, coordinates: [number, number][], connectors: { id: string, at: number }[] }[]} segments
 *   `coordinates` in [lon, lat] order; `at` is the connector's place along the
 *   segment, from 0 to 1.
 * @returns {[number, number, number][]}
 */
export function walkDistances(places, segments, maxM = MAX_WALK_M) {
  if (places.length < 2) return [];
  const project = projection(places.reduce((sum, place) => sum + place.lat, 0) / places.length);
  const network = buildNetwork(segments, project);
  if (network.edges.length === 0) throw new Error("no walkable street around these places");
  const joined = places.map((place) => attach(project([place.lon, place.lat]), network));

  const pairs = [];
  joined.forEach((a, i) => {
    const settled = reach(
      a.flatMap(({ from, to, metres, fromStart, away }) => [
        [from, away + fromStart],
        [to, away + metres - fromStart],
      ]),
      network.links,
      maxM,
    );
    for (let j = i + 1; j < joined.length; j++) {
      let metres = Infinity;
      for (const b of joined[j]) {
        metres = Math.min(
          metres,
          (settled.get(b.from) ?? Infinity) + b.fromStart + b.away,
          (settled.get(b.to) ?? Infinity) + b.metres - b.fromStart + b.away,
        );
        // Both on the same edge: straight along it.
        for (const c of a) {
          if (c.from === b.from && c.to === b.to && c.metres === b.metres) {
            metres = Math.min(metres, c.away + Math.abs(c.fromStart - b.fromStart) + b.away);
          }
        }
      }
      if (metres <= maxM) pairs.push([i, j, Math.round(metres)]);
    }
  });
  return pairs;
}
