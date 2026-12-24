// Unit tests for src/lib/gallery-search.mjs (docs/search-plan.md, PR 3).
// The query side (tokenize + matches) runs against real haystacks from
// buildHaystack, so each test checks what a visitor would get.
import { test } from "node:test";
import assert from "node:assert/strict";
import { splitTag } from "../src/lib/artist-name.mjs";
import { buildHaystack, matches, parsePlace, tokenize } from "../src/lib/gallery-search.mjs";

const ARTISTS = [
  { name: "Ador", aliases: [] },
  { name: "Shok", aliases: [] },
  { name: "Ratz-One", aliases: ["Ratz", "Pierre Bouttier"] },
  { name: "Gaëts", aliases: [] },
];

const photo = (tag, place, date) => buildHaystack({ tag, place, pubDate: new Date(date) }, ARTISTS);
const find = (haystack, query) => matches(haystack, tokenize(query));

const rezeAdorShok = photo("Ador + Shok", "Rezé, France", "2025-06-01T10:00:00Z");
const napoliUnknown = photo("unknown", "Napoli, Italia", "2024-05-25T10:00:00Z");
const nantesRatz = photo("Ratz-One", "Nantes, France", "2023-01-01T00:30:00+02:00");
const zaragoza = photo("Some One", "Zaragoza, España", "2022-03-04T12:00:00Z");

test("parsePlace splits City, Country; anything else is all city", () => {
  assert.deepEqual(parsePlace("Napoli, Italia"), { city: "Napoli", country: "Italia" });
  assert.deepEqual(parsePlace("Nantes"), { city: "Nantes", country: "" });
});

test("tokenize: normalised words, no blanks, no duplicates", () => {
  assert.deepEqual(tokenize("  Rezé   2025 "), ["reze", "2025"]);
  assert.deepEqual(tokenize("ADOR ador Ador"), ["ador"]);
  assert.deepEqual(tokenize(""), []);
  assert.deepEqual(tokenize("   "), []);
});

test("an empty query matches every photo", () => {
  for (const h of [rezeAdorShok, napoliUnknown, nantesRatz, zaragoza]) assert.equal(find(h, ""), true);
});

test("accents and case are ignored on both sides", () => {
  for (const q of ["rezé", "Reze", "REZÉ", "reze"]) assert.equal(find(rezeAdorShok, q), true, q);
  assert.equal(find(photo("Gaëts", "Nantes, France", "2025-01-01"), "gaets"), true);
  assert.equal(find(photo("Gaets", "Nantes, France", "2025-01-01"), "GAËTS"), true);
});

test("several artists split on +: each one matches alone", () => {
  assert.equal(find(rezeAdorShok, "shok"), true);
  assert.equal(find(rezeAdorShok, "ador"), true);
  assert.equal(find(rezeAdorShok, "+"), false);
});

test("words combine with AND, in any order", () => {
  assert.equal(find(rezeAdorShok, "reze 2025"), true);
  assert.equal(find(rezeAdorShok, "2025 shok reze"), true);
  assert.equal(find(rezeAdorShok, "reze 2024"), false);
  assert.equal(find(rezeAdorShok, "ador nantes"), false);
  assert.equal(find(nantesRatz, "ratz nantes"), true);
});

test("a word matches anywhere inside a value (substring, D5)", () => {
  assert.equal(find(napoliUnknown, "nap"), true);
  assert.equal(find(rezeAdorShok, "ado"), true);
});

test("a word never matches across two values", () => {
  // haystack has "... reze france 2025": "france2025" or "ze fr" must not match
  assert.equal(find(rezeAdorShok, "france2025"), false);
  assert.equal(find(rezeAdorShok, "shokreze"), false);
});

test("year photographed, in UTC (D6, D13)", () => {
  assert.equal(find(napoliUnknown, "2024"), true);
  assert.equal(find(napoliUnknown, "2025"), false);
  // 2023-01-01 00:30 in Paris is 2022-12-31 in UTC
  assert.equal(find(nantesRatz, "2022"), true);
  assert.equal(find(nantesRatz, "2023"), false);
});

test("country as stored, in English and in French", () => {
  for (const q of ["italia", "italy", "italie", "ITALIE"]) assert.equal(find(napoliUnknown, q), true, q);
  for (const q of ["españa", "espana", "spain", "espagne"]) assert.equal(find(zaragoza, q), true, q);
  assert.equal(find(napoliUnknown, "france"), false);
});

test("aliases from the artist files are searchable (D19)", () => {
  assert.equal(find(nantesRatz, "bouttier"), true);
  assert.equal(find(nantesRatz, "pierre bouttier"), true);
  assert.equal(find(photo("Ratz", "Nantes, France", "2025-01-01"), "ratz-one"), true, "tag is an alias: the name is searchable too");
});

test("an artist without a file is searchable by the name on the photo only", () => {
  assert.equal(find(zaragoza, "some one"), true);
  assert.equal(find(zaragoza, "bouttier"), false);
});

test("unknown artist: 'unknown' and 'inconnu' both match, on any locale", () => {
  assert.equal(find(napoliUnknown, "unknown"), true);
  assert.equal(find(napoliUnknown, "inconnu"), true);
  assert.equal(find(napoliUnknown, "Unknown napoli"), true);
  assert.equal(find(rezeAdorShok, "inconnu"), false);
});

test("the haystack is normalised: no capitals, no accents, single spaces", () => {
  for (const h of [rezeAdorShok, napoliUnknown, nantesRatz, zaragoza]) {
    assert.equal(h, h.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
    assert.doesNotMatch(h, /\s{2,}|^\s|\s$/);
  }
});

test("splitTag: one name per artist, trimmed", () => {
  assert.deepEqual(splitTag("Ador + Shok"), ["Ador", "Shok"]);
  assert.deepEqual(splitTag(" Ratz-One "), ["Ratz-One"]);
  assert.deepEqual(splitTag("Ador+"), ["Ador", ""]);
});
