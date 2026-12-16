// Unit tests for scripts/check-photo-ids.mjs (docs/photo-pages-plan.md, PR 2, decisions 13 and 18).
import { test } from "node:test";
import assert from "node:assert/strict";
import { findRemovedIds, photoId } from "./check-photo-ids.mjs";

const BASE = [
  "src/content/streetarts/2023-01-12-01.json",
  "src/content/streetarts/2023-01-12-02.json",
  "src/content/streetarts/images/2023-01-12-01.jpg",
  "src/content/fonts/2020-03-28-1.md",
  "src/content/fonts/images/2020-03-28-1.jpg",
];

test("photoId: entries only, never images or other folders", () => {
  assert.deepEqual(photoId("src/content/streetarts/2023-01-12-01.json"), { collection: "streetarts", id: "2023-01-12-01" });
  assert.deepEqual(photoId("src/content/fonts/2020-03-28-1.md"), { collection: "fonts", id: "2020-03-28-1" });
  assert.equal(photoId("src/content/streetarts/images/2023-01-12-01.jpg"), null);
  assert.equal(photoId("src/content/walls/nantes-w004.json"), null);
  assert.equal(photoId("src/content/artists/ador.json"), null);
  assert.equal(photoId("src/content/fonts/2020-03-28-1.json"), null);
});

test("unchanged or edited entries pass", () => {
  assert.deepEqual(findRemovedIds(BASE, BASE), []);
});

test("an added entry passes", () => {
  assert.deepEqual(findRemovedIds(BASE, [...BASE, "src/content/streetarts/2026-12-15-01.json"]), []);
});

test("a deleted entry fails, in either collection", () => {
  assert.deepEqual(findRemovedIds(BASE, BASE.filter((f) => !f.endsWith("2023-01-12-02.json"))), [
    { collection: "streetarts", id: "2023-01-12-02" },
  ]);
  assert.deepEqual(findRemovedIds(BASE, BASE.filter((f) => !f.endsWith(".md"))), [{ collection: "fonts", id: "2020-03-28-1" }]);
});

test("a renamed entry fails under its old id", () => {
  const head = BASE.map((f) => f.replace("2023-01-12-01.json", "2023-01-12-09.json"));
  assert.deepEqual(findRemovedIds(BASE, head), [{ collection: "streetarts", id: "2023-01-12-01" }]);
});

test("an entry moved to the other collection fails", () => {
  const head = [...BASE.filter((f) => !f.endsWith(".md")), "src/content/streetarts/2020-03-28-1.json"];
  assert.deepEqual(findRemovedIds(BASE, head), [{ collection: "fonts", id: "2020-03-28-1" }]);
});

test("a deleted image alone is not a removed entry: an image file is not a photo URL", () => {
  assert.deepEqual(findRemovedIds(BASE, BASE.filter((f) => !f.endsWith(".jpg"))), []);
});
