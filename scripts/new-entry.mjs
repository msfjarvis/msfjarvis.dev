#!/usr/bin/env node

import { deriveWeeknoteMetadata } from "../src/lib/weeknote-metadata.ts";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const PROJECT_ROOT = path.join(import.meta.dirname, "..");

const TYPE_TO_DIR = {
  posts: "posts",
  notes: "notes",
  weeknotes: "weeknotes",
  games: "games",
};

export function slugifyTitle(str) {
  return str
    .replaceAll(/\s+/g, "-")
    .replaceAll(/[^A-Za-z0-9-]/g, "-")
    .replaceAll(/-{2,}/g, "-")
    .replaceAll(/^-|-$/g, "");
}

/**
 * Emits a properly formatted YAML key for categories since I am tired of manually adding weeknotes
 * category.
 *
 * @param {Array<string>} categories
 */
function formatCategories(categories) {
  if (categories.length === 0) {
    return "categories: []";
  }

  const formatted = categories.map((category) => `  - ${category}`).join("\n");

  return `categories:\n${formatted}`;
}

function buildFrontmatter({ title, now, categories, type }) {
  if (type === "games") {
    return `---\ntitle: ${JSON.stringify(title)}\n---\n`;
  }

  const timestamp = now.toISOString();

  return `---\ntitle: ${JSON.stringify(title)}\ndate: ${JSON.stringify(timestamp)}\nlastmod: ${JSON.stringify(timestamp)}\nsummary: ""\ntags: []\n${formatCategories(categories)}\ndraft: true\ndeleted: false\n---\n`;
}

export function createEntry({ root = PROJECT_ROOT, type, title, now = new Date() }) {
  const collection = TYPE_TO_DIR[type];

  if (!collection) {
    throw new Error(`Invalid content type: ${type}`);
  }

  const resolved =
    type === "weeknotes"
      ? deriveWeeknoteMetadata(now)
      : title?.trim()
        ? { title: title.trim(), slug: slugifyTitle(title.trim()) }
        : null;

  if (!resolved) {
    throw new Error("A title is required");
  }

  const { title: resolvedTitle, slug } = resolved;
  const entryDir = path.join(root, "src", "content", collection, slug.toLowerCase());
  const entryPath = path.join(entryDir, "index.mdx");

  if (existsSync(entryPath)) {
    throw new Error(`Entry already exists: ${entryPath}`);
  }

  mkdirSync(entryDir, { recursive: true });
  writeFileSync(
    entryPath,
    `${buildFrontmatter({
      title: resolvedTitle,
      now,
      type,
      categories: type === "weeknotes" ? ["weeknotes"] : [],
    })}\n`,
    "utf8",
  );

  return entryPath;
}

function main() {
  const [, , type, ...titleParts] = process.argv;
  const title = titleParts.join(" ").trim();

  if (!type || (type !== "weeknotes" && !title)) {
    process.stderr.write("Usage: node scripts/new-entry.mjs <posts|notes|games> <title>\n");
    process.stderr.write("   or: node scripts/new-entry.mjs <weeknotes>\n");
    process.exit(1);
  }

  try {
    const entryPath = createEntry({ type, title });
    process.stdout.write(`✓ Created ${path.relative(PROJECT_ROOT, entryPath)}\n`);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
