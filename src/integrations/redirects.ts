import { generateRedirects } from "../lib/redirects.ts";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const COLLECTION_NAMES = ["posts", "notes", "weeknotes"] as const;

export default function redirects() {
  return {
    name: "redirects",
    hooks: {
      "astro:build:done": async ({ collections, dir, logger }) => {
        if (!collections.entries) {
          throw new Error("Redirect generation requires experimental.collectionMetadata");
        }

        const [posts, notes, weeknotes] = await Promise.all(
          COLLECTION_NAMES.map((name) => collections.entries!(name, { content: false })),
        );

        const lines = generateRedirects({ posts, notes, weeknotes });

        await writeFile(join(fileURLToPath(dir), "_redirects"), lines.join("\n"), "utf8");

        logger.info(
          "redirects",
          `Wrote ${lines.filter((line) => line.includes("301")).length} redirects`,
        );
      },
    },
  };
}
