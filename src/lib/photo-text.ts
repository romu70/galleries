import { formatLongDate } from "./walls";
import { useTranslations } from "./i18n";

// Text and image sizes shared by the gallery's detail view and the photo pages
// (docs/photo-pages-plan.md, decisions 3, 14 and 16), so both say the same thing.

/** Widths of the detail view's image. The largest is also the photo page's preview image (decision 14). */
export const DETAIL_WIDTHS = [800, 1600];

interface PhotoLike {
  collection: string;
  data: { tag: string; pubDate: Date };
}

/** The artists of a street-art photo, as tagged ("Ador + Shok" -> ["Ador", "Shok"]). */
export function splitTag(tag: string): string[] {
  return tag.split("+").map((a) => a.trim());
}

export function isUnknownTag(tag: string): boolean {
  const artists = splitTag(tag);
  return artists.length === 1 && artists[0].toLowerCase() === "unknown";
}

/**
 * The photo's alt text: "Work by Ador, Nantes, France", "Photo taken in Rezé,
 * France on 12 January 2023", "Sans-Serif lettering, Nantes, France".
 * Templates are UI (plan F5); names stay as authored, `place` is as shown
 * (street art: the country in the page language, search plan D16).
 */
export function photoAlt(item: PhotoLike, place: string, locale: string): string {
  const t = useTranslations(locale);
  if (item.collection === "fonts") return t("detail.alt.fonts", { style: item.data.tag, place });
  if (isUnknownTag(item.data.tag)) return t("detail.alt.unknown", { place, date: formatLongDate(item.data.pubDate, locale) });
  return t("detail.alt.known", { artists: splitTag(item.data.tag).join(` ${t("detail.alt.and")} `), place });
}
