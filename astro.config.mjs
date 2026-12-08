import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://streetgalleries.art",
  // base stays "/" (default), correct for a custom domain served at the root
  i18n: {
    defaultLocale: "en",
    locales: ["en", "fr"],
    routing: {
      // English keeps its unprefixed URLs; French lives under /fr/.
      prefixDefaultLocale: false,
      // "/" must never redirect to a locale-prefixed home.
      redirectToDefaultLocale: false,
    },
  },
});
