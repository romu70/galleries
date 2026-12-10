// Unit tests for src/lib/artist-text.ts on values the site data does not
// cover (plan F9, F13, F16): Ador has 29 photos and a French bio, so the
// singular and the bio fallback never show up on the built site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { figuresKey, genericLinkKey, pickBio } from "../src/lib/artist-text.ts";

test("F9: 0 has its own sentence in every locale", () => {
  assert.equal(figuresKey("en", 0), "artist.figures.none");
  assert.equal(figuresKey("fr", 0), "artist.figures.none");
});

test("F9: 1 is singular in both locales, 2 and more plural", () => {
  for (const locale of ["en", "fr"]) {
    assert.equal(figuresKey(locale, 1), "artist.figures.one", locale);
    for (const n of [2, 29, 1000000]) assert.equal(figuresKey(locale, n), "artist.figures.other", `${locale} ${n}`);
  }
});

test("F13: the translation for the page locale, in that language", () => {
  assert.deepEqual(pickBio("fr", "Hello", "en", { fr: "Bonjour" }), { text: "Bonjour", lang: "fr" });
});

test("F13: no translation falls back to the original in its own language", () => {
  assert.deepEqual(pickBio("fr", "Hello", "en", {}), { text: "Hello", lang: "en" });
  assert.deepEqual(pickBio("en", "Bonjour", "fr", {}), { text: "Bonjour", lang: "fr" });
});

test("F13: an empty translation falls back to the original", () => {
  assert.deepEqual(pickBio("fr", "Hello", "en", { fr: "" }), { text: "Hello", lang: "en" });
});

test("F13: inherited object keys are not translations", () => {
  assert.deepEqual(pickBio("constructor", "Hello", "en", {}), { text: "Hello", lang: "en" });
});

test("F16: only the exact generic label is UI", () => {
  assert.equal(genericLinkKey("Website"), "artist.link.website");
  for (const label of ["Instagram", "website", "toString", "constructor", "__proto__"]) {
    assert.equal(genericLinkKey(label), undefined, label);
  }
});
