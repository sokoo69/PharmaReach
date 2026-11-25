import { createSerwistRoute } from "@serwist/turbopack";

/**
 * Serves the bundled service worker at /serwist/sw.js (built from src/app/sw.ts at build time).
 *
 * cacheComponents is on, which forbids the `dynamic` / `dynamicParams` / `revalidate` segment
 * exports createSerwistRoute also returns; generateStaticParams alone prerenders the files.
 * The offline fallback page is precached; its revision changes with every build.
 */
const route = createSerwistRoute({
  swSrc: "src/app/sw.ts",
  useNativeEsbuild: true,
  additionalPrecacheEntries: [
    { url: "/offline", revision: process.env.BUILD_ID ?? crypto.randomUUID() },
  ],
});

export const { generateStaticParams, GET } = route;
