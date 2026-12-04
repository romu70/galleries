import { getCollection, type CollectionEntry } from "astro:content";

type Artist = CollectionEntry<"artists">;
type Streetart = CollectionEntry<"streetarts">;

export interface ArtistFigures {
  count: number;
  lastPubDate: Date | null;
}

export interface ArtistLink {
  slug: string;
  name: string;
}

// File name = slug: lowercase ASCII, digits and dashes.
export const ARTIST_SLUG_PATTERN = /^[a-z0-9-]+$/;

/** Lowercase, diacritics stripped, trimmed: "Gaëts" -> "gaets". */
export function normalizeName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export async function getArtists(): Promise<Artist[]> {
  return getCollection("artists");
}

export async function getVisibleArtists(): Promise<Artist[]> {
  return (await getCollection("artists")).filter((artist) => artist.data.visible);
}

export async function getArtistBySlug(slug: string): Promise<Artist | undefined> {
  return (await getCollection("artists")).find((artist) => artist.id === slug);
}

// A single tag value (one side of a "+" split) matches an artist when it equals
// the name or an alias, case- and accent-insensitively.
function artistMatchesTag(artist: Artist, tag: string): boolean {
  const normalized = normalizeName(tag);
  if (!normalized) return false;
  return [artist.data.name, ...artist.data.aliases].some((name) => normalizeName(name) === normalized);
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
 * Build-time consistency checks. Throws (fails the build) on a malformed slug
 * or two artists with the same normalized name. Warns on a visible artist with
 * zero works: allowed, renders the empty state.
 */
export async function checkArtists(artists: Artist[]): Promise<void> {
  const errors: string[] = [];
  const seenNames = new Map<string, string>();

  for (const artist of artists) {
    if (!ARTIST_SLUG_PATTERN.test(artist.id)) {
      errors.push(`artist file "${artist.id}": slug does not match ${ARTIST_SLUG_PATTERN}`);
    }
    const normalized = normalizeName(artist.data.name);
    const existing = seenNames.get(normalized);
    if (existing !== undefined) {
      errors.push(`artist files "${existing}" and "${artist.id}": same normalized name "${normalized}"`);
    } else {
      seenNames.set(normalized, artist.id);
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
