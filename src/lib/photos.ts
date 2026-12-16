import { getCollection, type CollectionEntry } from "astro:content";
import { getWallMembers, type WallInfo } from "./walls";
import { getArtistLinksByTag, type ArtistLink } from "./artists";
import { localizePlace } from "./countries.mjs";
import { photoAlt } from "./photo-text";

// One page per photo (docs/photo-pages-plan.md): /streetart/<id>/ and
// /fonts/<id>/, plus /fr/…. The id is the entry's file name and never changes
// (decision 2); scripts/check-photo-ids.mjs fails a PR that removes one.

export type PhotoCollection = "streetarts" | "fonts";
export type PhotoEntry = CollectionEntry<"streetarts"> | CollectionEntry<"fonts">;

export interface PhotoPageProps {
  entry: PhotoEntry;
  // Street art only: the wall the photo is on, with links to its other photos.
  wall?: WallInfo;
  // Street art only: tag value -> visible artist, as in the gallery.
  artistLinks: Record<string, ArtistLink>;
}

/**
 * getStaticPaths for the photo pages, shared by the default-locale routes
 * (src/pages/streetart/[id].astro, src/pages/fonts/[id].astro) and their /fr/
 * copies. Wall and artist data are computed once for the whole collection.
 */
export async function getPhotoStaticPaths(collection: PhotoCollection) {
  if (collection === "streetarts") {
    const entries = await getCollection("streetarts");
    const walls = getWallMembers(entries);
    const artistLinks = await getArtistLinksByTag(entries);
    return entries.map((entry) => ({
      params: { id: entry.id },
      props: { entry, wall: walls.get(entry.id), artistLinks } satisfies PhotoPageProps,
    }));
  }
  const entries = await getCollection("fonts");
  return entries.map((entry) => ({
    params: { id: entry.id },
    props: { entry, artistLinks: {} } satisfies PhotoPageProps,
  }));
}

/**
 * Items of the RSS feeds (src/pages/streetart/rss.xml.js, src/pages/fonts/rss.xml.js;
 * decision 17). The feeds are in English: each item is titled with the photo's
 * alt text, as on its English photo page, and links to that page.
 */
export async function getPhotoFeedItems(collection: PhotoCollection, site: URL) {
  const route = collection === "streetarts" ? "streetart" : "fonts";
  const entries: PhotoEntry[] = await getCollection(collection);
  return entries.map((entry) => {
    // As on the photo page (PhotoPage.astro): on street art, the country in the page language.
    const place = collection === "streetarts" ? localizePlace(entry.data.place, "en") : entry.data.place;
    return {
      title: photoAlt(entry, place, "en"),
      pubDate: entry.data.pubDate,
      link: new URL(`/${route}/${entry.id}/`, site).href,
    };
  });
}
