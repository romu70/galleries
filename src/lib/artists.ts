import { getCollection, type CollectionEntry } from "astro:content";
import { ARTIST_SLUG_PATTERN, normalizeName, normalizedNameKeys } from "./artist-name.mjs";

export { ARTIST_SLUG_PATTERN, normalizeName };

type Artist = CollectionEntry<"artists">;
type Streetart = CollectionEntry<"streetarts">;

export type ArtistEntry = Artist;

export interface ArtistFigures {
  count: number;
  lastPubDate: Date | null;
}

export interface ArtistLink {
  slug: string;
  name: string;
}

export async function getArtists(): Promise<Artist[]> {
  return getCollection("artists");
}

export async function getVisibleArtists(): Promise<Artist[]> {
  return (await getCollection("artists")).filter((artist) => artist.data.visible);
}

/**
 * getStaticPaths for the artist page, shared by the default-locale route
 * (src/pages/artists/[slug].astro) and the localized ones (src/pages/fr/...).
 * Fails the build on a malformed slug or a name/alias collision; invisible
 * artists get no page: their URL 404s.
 */
export async function getArtistStaticPaths() {
  const artists = await getArtists();
  await checkArtists(artists);
  return (await getVisibleArtists()).map((artist) => ({
    params: { slug: artist.id },
    props: { artist },
  }));
}

export async function getArtistBySlug(slug: string): Promise<Artist | undefined> {
  return (await getCollection("artists")).find((artist) => artist.id === slug);
}

// A single tag value (one side of a "+" split) matches an artist when it equals
// one of the artist's normalized keys (name or alias).
function artistMatchesTag(artist: Artist, tag: string): boolean {
  const normalized = normalizeName(tag);
  if (!normalized) return false;
  return normalizedNameKeys(artist.data).includes(normalized);
}

/** The artist a single tag value refers to, if any (visible or not). */
export async function getArtistForTag(tag: string): Promise<Artist | undefined> {
  return (await getCollection("artists")).find((artist) => artistMatchesTag(artist, tag));
}

/** Street-art entries tagged with this artist, most recent first. */
export async function getWorksForArtist(artist: Artist): Promise<Streetart[]> {
  const streetarts = await getCollection("streetarts");
  const works = streetarts.filter((entry) =>
    entry.data.tag
      .split("+")
      .map((tag) => tag.trim())
      .some((tag) => artistMatchesTag(artist, tag)),
  );
  works.sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime());
  return works;
}

/** "<n> photos · Last photo <date>" data, from the artist's works. */
export async function getArtistFigures(artist: Artist): Promise<ArtistFigures> {
  const works = await getWorksForArtist(artist);
  return {
    count: works.length,
    lastPubDate: works.length > 0 ? works[0].data.pubDate : null,
  };
}

/**
 * For every distinct single tag value in `entries`, the visible artist it
 * matches, as { tag -> { slug, name } }. Used by the detail view, the filter
 * bar and the ?artist= param.
 */
export async function getArtistLinksByTag(entries: Streetart[]): Promise<Record<string, ArtistLink>> {
  const artists = await getVisibleArtists();
  const result: Record<string, ArtistLink> = {};
  for (const entry of entries) {
    for (const tag of entry.data.tag.split("+").map((t) => t.trim())) {
      if (result[tag]) continue;
      const artist = artists.find((a) => artistMatchesTag(a, tag));
      if (artist) result[tag] = { slug: artist.id, name: artist.data.name };
    }
  }
  return result;
}

/**
 * Search plan D17: ?artist= tries an artist page slug first, then a tag value.
 * Fails the build when a tag value on a photo normalises to the slug of an
 * artist it does not belong to: ?artist=<that tag> would open the other
 * artist's photos.
 */
export function checkTagSlugCollisions(entries: Streetart[], artists: Artist[]): void {
  const errors = new Set<string>();
  for (const entry of entries) {
    for (const tag of entry.data.tag.split("+").map((t) => t.trim())) {
      const key = normalizeName(tag);
      const owner = artists.find((artist) => artist.id === key);
      if (owner && !artistMatchesTag(owner, tag)) {
        errors.add(`tag "${tag}" (${entry.id}) equals the slug of artist "${owner.id}" but is not one of its names: ?artist=${key} would be ambiguous`);
      }
    }
  }
  if (errors.size > 0) {
    throw new Error(`[artists] ${errors.size} tag/slug collision(s):\n- ${[...errors].join("\n- ")}`);
  }
}

/**
 * Build-time consistency checks. Throws (fails the build) on a malformed slug,
 * a name that normalizes to nothing, or any normalized key (name or alias)
 * claimed by two artists — such a collision would make getArtistForTag()
 * ambiguous. Warns on a visible artist with zero works: allowed, renders the
 * empty state.
 */
export async function checkArtists(artists: Artist[]): Promise<void> {
  const errors: string[] = [];
  const claimedBy = new Map<string, string>();

  for (const artist of artists) {
    if (!ARTIST_SLUG_PATTERN.test(artist.id)) {
      errors.push(`artist file "${artist.id}": slug does not match ${ARTIST_SLUG_PATTERN}`);
    }
    const keys = normalizedNameKeys(artist.data);
    if (keys[0] === "") {
      errors.push(`artist file "${artist.id}": name "${artist.data.name}" normalizes to an empty string`);
    }
    const seenInFile = new Set<string>();
    for (const key of keys) {
      if (key === "") continue;
      if (seenInFile.has(key)) {
        errors.push(`artist file "${artist.id}": name/alias "${key}" is duplicated within the file`);
        continue;
      }
      seenInFile.add(key);
      const existing = claimedBy.get(key);
      if (existing !== undefined) {
        errors.push(`artist files "${existing}" and "${artist.id}": both claim the normalized name "${key}"`);
      } else {
        claimedBy.set(key, artist.id);
      }
    }
  }

  for (const artist of artists) {
    if (!artist.data.visible) continue;
    const works = await getWorksForArtist(artist);
    if (works.length === 0) {
      console.warn(`[artists] artist "${artist.id}" is visible but has no works`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`[artists] ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
  }
}
