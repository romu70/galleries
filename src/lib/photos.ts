import { getCollection, type CollectionEntry } from "astro:content";
import { getWallMembers, type WallInfo } from "./walls";
import { getArtistLinksByTag, type ArtistLink } from "./artists";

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
