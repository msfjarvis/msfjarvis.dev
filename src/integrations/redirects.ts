import { generateRedirects } from "../lib/redirects.ts";
import type { AstroIntegration } from "astro";
import { writeFile } from "node:fs/promises";

export default function redirects(): AstroIntegration {
  return {
    name: "redirects",
    hooks: {
      "astro:build:done": async ({ collections, dir, logger }) => {
        if (!collections.entries) {
          throw new Error("Redirect generation requires experimental.collectionMetadata");
        }

        const [posts, notes, weeknotes] = await Promise.all([
          collections.entries("posts", { content: false }),
          collections.entries("notes", { content: false }),
          collections.entries("weeknotes", { content: false }),
        ]);

        const lines = generateRedirects({ posts, notes, weeknotes });

        await writeFile(new URL("_redirects", dir), lines.join("\n"));
        logger.info(`Wrote ${lines.filter((line) => line.startsWith("/")).length} redirects`);
      },
    },
  };
}
