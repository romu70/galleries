// How the lists and the card of the map of every photo name a place, shared by
// near-me-client.ts and route-client.ts.

import { splitTag } from "./artist-name.mjs";
import type { Category, PopupPhoto, SiteMapData } from "./site-map-client";

// Phase 2 D7: metres under 1 km, km with one decimal above, in the page's number
// format. Rounded first, so 999.6 m reads "1.0 km", not "1,000 m".
export function formatDistance(metres: number, locale: string): string {
  const rounded = Math.round(metres);
  if (rounded < 1000) return new Intl.NumberFormat(locale, { style: "unit", unit: "meter", maximumFractionDigits: 0 }).format(rounded);
  return new Intl.NumberFormat(locale, { style: "unit", unit: "kilometer", minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(metres / 1000);
}

/** Who made what these photos show: "Ador, Gaëts"; "Font" for a font. */
export function whoMade(data: SiteMapData, category: Category, photos: PopupPhoto[]): string {
  if (category === "fonts") return data.nearby.font;
  const artistName = (tag: string) => (tag.toLowerCase() === "unknown" ? data.nearby.unknownArtist : (data.artistLinks[tag]?.name ?? tag));
  const names = [...new Set(photos.flatMap((photo) => splitTag(photo.tag ?? "")).filter(Boolean).map(artistName))];
  // "Unknown artist" only when no artist is known.
  const known = names.filter((name) => name !== data.nearby.unknownArtist);
  return (known.length > 0 ? known : names).join(", ") || data.nearby.unknownArtist;
}

/** The category's shape, as in the legend. */
export function categoryShape(category: Category): HTMLElement {
  const shape = document.createElement("span");
  shape.className = `legend-shape ${category === "fonts" ? "legend-diamond" : "legend-circle"}`;
  shape.setAttribute("aria-hidden", "true");
  return shape;
}

/** A place's small photo, decorative: the text beside it says what it is. */
export function thumbnail(photo: PopupPhoto): HTMLImageElement {
  const image = document.createElement("img");
  image.src = photo.thumb;
  image.alt = "";
  image.width = 64;
  image.height = 48;
  image.loading = "lazy";
  image.decoding = "async";
  return image;
}
