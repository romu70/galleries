import { z } from "astro/zod";
import { defineCollection, reference, type SchemaContext } from "astro:content";
import { glob } from "astro/loaders";
import { locales } from "./i18n/ui";
import { streetartPlaceError } from "./lib/countries.mjs";

// Fields shared by fonts and street art.
function getBaseSchema(params: SchemaContext) {
  return z.object({
    place: z.string(),
    pubDate: z.coerce.date(),
    geo: z.string(),
    image: z.object({
      file: params.image(),
    }),
    tag: z.string(),
  });
}

// Street art adds the wall the photo belongs to.
// Missing or null both mean "not processed yet" by the gallery-walls skill.
// Its place must be "City, Country" with a country from src/lib/countries.mjs,
// never the ingest placeholder (search plan PR 1, D10, D18). Fonts keep a free place.
function getStreetartSchema(params: SchemaContext) {
  return getBaseSchema(params).extend({
    place: z.string().superRefine((place, ctx) => {
      const error = streetartPlaceError(place);
      if (error) ctx.addIssue({ code: "custom", message: error });
    }),
    wall: reference("walls").nullish(),
  });
}

const fonts = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/fonts" }),
  schema: getBaseSchema,
});

const streetarts = defineCollection({
  loader: glob({ pattern: "**/*.json", base: "./src/content/streetarts" }),
  schema: getStreetartSchema,
});

// One physical painted surface. The file name is the wall id: <town>-wNNN.
const walls = defineCollection({
  loader: glob({ pattern: "**/*.json", base: "./src/content/walls" }),
  schema: z.object({
    place: z.string(),
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
    label: z.string().optional(),
  }),
});

// One street-art artist. The file name is the slug: ador.json -> /artists/ador.
// Stored fields only; figures are computed at build time (see src/lib/artists.ts).
function getArtistSchema(params: SchemaContext) {
  return z.object({
    name: z.string(),
    aliases: z.array(z.string()).default([]),
    bio: z.string().default(""),
    // Language `bio` is written in, and hand-reviewed translations of it by
    // site locale (plan F13). The artist page falls back to `bio`.
    bioLang: z.enum(locales).default("en"),
    bioTranslations: z.partialRecord(z.enum(locales), z.string().min(1)).default({}),
    links: z.array(z.object({ label: z.string(), url: z.url() })).default([]),
    avatar: params.image().optional(),
    basedIn: z.string().optional(),
    visible: z.boolean().default(true),
    featured: z.boolean().default(false),
  }).refine((d) => !Object.hasOwn(d.bioTranslations, d.bioLang), {
    message: "bioTranslations must not have an entry for bioLang: that text belongs in bio",
    path: ["bioTranslations"],
  }).refine((d) => d.bio !== "" || Object.keys(d.bioTranslations).length === 0, {
    message: "bioTranslations needs an original bio to translate",
    path: ["bio"],
  });
}

const artists = defineCollection({
  loader: glob({ pattern: "**/*.json", base: "./src/content/artists" }),
  schema: getArtistSchema,
});

// Export a single `collections` object to register your collection(s)
export const collections = {
  fonts: fonts,
  streetarts: streetarts,
  walls: walls,
  artists: artists,
};
