import { bookSchema } from "./lib/books";
import { httpsImageUrl } from "./lib/media";
import { nowEntrySchema, nowFileSchema } from "./lib/now";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { defineCollection } from "astro:content";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const postSchema = z.object({
  title: z.string(),
  date: z.coerce.date(),
  lastmod: z.coerce.date().optional(),
  slug: z.string().optional(),
  summary: z.string().optional(),
  tags: z.array(z.string()).optional().default([]),
  categories: z.array(z.string()).optional().default([]),
  aliases: z.array(z.string()).optional().default([]),
  draft: z.boolean().optional().default(false),
  deleted: z.boolean().optional().default(false),
  videoFocused: z.boolean().optional().default(false),
});

const posts = defineCollection({
  loader: glob({ base: "./src/content/posts", pattern: "**/index.{md,mdx}" }),
  schema: postSchema,
});

const notes = defineCollection({
  loader: glob({ base: "./src/content/notes", pattern: "**/index.{md,mdx}" }),
  schema: postSchema,
});

const weeknotes = defineCollection({
  loader: glob({
    base: "./src/content/weeknotes",
    pattern: "**/index.{md,mdx}",
  }),
  schema: postSchema,
});

const games = defineCollection({
  loader: glob({ base: "./src/content/games", pattern: "**/index.{md,mdx}" }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    cover: httpsImageUrl,
    subtitle: z.string().optional(),
  }),
});

const books = defineCollection({
  loader: glob({ base: "./src/content/books", pattern: "**/index.{md,mdx}" }),
  schema: bookSchema,
});

const NOW_FILE_PATH = "src/data/now.json";

const now = defineCollection({
  loader: {
    name: "now-json",
    async load(context) {
      const fileUrl = new URL(NOW_FILE_PATH, context.config.root);
      const absolutePath = fileURLToPath(fileUrl);

      const sync = async () => {
        const raw = await fs.readFile(absolutePath, "utf8");
        const entries = nowFileSchema.parse(JSON.parse(raw));

        context.store.clear();

        for (const entry of entries) {
          const id = entry.section.trim().toLowerCase();
          const data = await context.parseData({ id, data: entry, filePath: absolutePath });
          const rendered = await context.renderMarkdown(entry.text, { fileURL: fileUrl });

          context.store.set({
            id,
            data,
            body: entry.text,
            rendered,
            digest: context.generateDigest(entry),
            filePath: NOW_FILE_PATH,
          });
        }
      };

      await sync();

      context.watcher?.add(absolutePath);
      context.watcher?.on("change", (changedPath) => {
        if (path.resolve(changedPath) === absolutePath) {
          void sync();
        }
      });
    },
  },
  schema: nowEntrySchema,
});

export const collections = {
  posts,
  notes,
  weeknotes,
  games,
  books,
  now,
};
