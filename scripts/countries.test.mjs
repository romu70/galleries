// Unit tests for src/lib/countries.mjs (search plan PR 1, D10, D18).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  COUNTRY_CODES,
  PLACE_PLACEHOLDER,
  countryCode,
  localizePlace,
  splitPlace,
  streetartPlaceError,
} from "../src/lib/countries.mjs";

test("D10: the three stored countries map to their ISO codes", () => {
  assert.equal(countryCode("France"), "FR");
  assert.equal(countryCode("Italia"), "IT");
  assert.equal(countryCode("España"), "ES");
});

test("D10: names not in the table have no code, prototype keys included", () => {
  for (const name of ["Germany", "Italy", "Espana", "france", "", "toString", "constructor"]) {
    assert.equal(countryCode(name), undefined, name);
  }
});

test("D10: every code is a valid region for Intl.DisplayNames, in both locales", () => {
  for (const code of Object.values(COUNTRY_CODES)) {
    assert.match(code, /^[A-Z]{2}$/);
    for (const locale of ["en", "fr"]) {
      const name = new Intl.DisplayNames([locale], { type: "region" }).of(code);
      assert.notEqual(name, code, `${locale} ${code}`);
    }
  }
});

test("splitPlace: two parts separated by \", \"", () => {
  assert.deepEqual(splitPlace("Napoli, Italia"), { city: "Napoli", country: "Italia" });
  assert.deepEqual(splitPlace("Les Moutiers-en-Retz, France"), { city: "Les Moutiers-en-Retz", country: "France" });
});

test("splitPlace: anything but two clean non-empty parts is null", () => {
  for (const place of ["Nantes", "Nantes,France", "Nantes, ", ", France", "A, B, C", " Nantes, France", "Nantes, France ", "Nantes,  France", ""]) {
    assert.equal(splitPlace(place), null, JSON.stringify(place));
  }
});

test("streetartPlaceError: every stored country with a city is valid", () => {
  for (const country of Object.keys(COUNTRY_CODES)) {
    assert.equal(streetartPlaceError(`Somewhere, ${country}`), null, country);
  }
});

test("D18: the ingest placeholder is rejected and named as such", () => {
  assert.equal(PLACE_PLACEHOLDER, "City, Country");
  assert.match(streetartPlaceError(PLACE_PLACEHOLDER), /placeholder/);
});

test("D10: an unknown country is rejected and points to the table", () => {
  assert.match(streetartPlaceError("Berlin, Germany"), /unknown country "Germany".*countries\.mjs/);
});

test("a malformed place is rejected", () => {
  assert.match(streetartPlaceError("Nantes"), /must be "City, Country"/);
  assert.match(streetartPlaceError("Nantes, Pays de la Loire, France"), /must be "City, Country"/);
});

test("D16: localizePlace keeps the city and shows the country in the page language", () => {
  assert.equal(localizePlace("Napoli, Italia", "en"), "Napoli, Italy");
  assert.equal(localizePlace("Napoli, Italia", "fr"), "Napoli, Italie");
  assert.equal(localizePlace("Zaragoza, España", "en"), "Zaragoza, Spain");
  assert.equal(localizePlace("Zaragoza, España", "fr"), "Zaragoza, Espagne");
  assert.equal(localizePlace("Rezé, France", "en"), "Rezé, France");
  assert.equal(localizePlace("Rezé, France", "fr"), "Rezé, France");
});

test("D16: localizePlace returns an unparsable or unknown place as stored", () => {
  for (const place of ["Pamplona, Spain", "City, Country", "Nantes", "A, B, C"]) {
    for (const locale of ["en", "fr"]) assert.equal(localizePlace(place, locale), place, `${locale} ${place}`);
  }
});
