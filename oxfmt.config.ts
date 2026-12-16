import { defineConfig } from "oxfmt";

export default defineConfig({
  ignorePatterns: [".agents/**", "tools/oxlint/anti-slop/**"],
  // Astro formatting requires @astrojs/compiler-rs at runtime.
  astro: true,
});
