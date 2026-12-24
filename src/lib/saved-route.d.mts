export interface MapFilters {
  artist: string | null;
  q: string | null;
  show: string | null;
}

/** `works`: category and photo id, as an id alone can name two photos. */
export interface SavedRoute {
  works: [category: string, id: string][];
  /** The work reached; `works.length` on the way back. */
  step: number;
  filters: MapFilters;
  time: number;
}

interface SavedPlace<Photo> {
  category: string;
  photos: Photo[];
}

export const KEEP_MS: number;
export function filtersOf(search: string): MapFilters;
export function searchOf(filters: MapFilters): string;
export function parseSaved(text: string, now: number): SavedRoute | null;
export function readSaved(): SavedRoute | null;
export function writeSaved(works: SavedRoute["works"], step: number): void;
export function eraseSaved(): void;
export function resume<Photo extends { id: string; gone?: true }, Place extends SavedPlace<Photo>>(
  saved: Pick<SavedRoute, "works" | "step">,
  places: Place[],
): { stops: { place: Place; photo: Place["photos"][number] }[]; step: number } | null;
