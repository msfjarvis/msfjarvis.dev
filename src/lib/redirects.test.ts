import { generateRedirects } from "./redirects.ts";
import type { RedirectCollections } from "./redirects.ts";
import assert from "node:assert/strict";
import test from "node:test";

const emptyCollections: RedirectCollections = { posts: [], notes: [], weeknotes: [] };

void test("generates weeknote migrations before the cutoff in id order", () => {
  const lines = generateRedirects({
    ...emptyCollections,
    weeknotes: [
      { id: "z-week", data: { date: new Date("2026-04-30T23:59:59.999Z") } },
      { id: "after-cutoff", data: { date: new Date("2026-05-01T00:00:00.000Z") } },
      { id: "a-week", data: { date: new Date("2025-12-01T00:00:00.000Z") } },
    ],
  });

  assert.deepEqual(
    lines.filter((line) => line.startsWith("/posts/weeknotes-")),
    [
      "/posts/weeknotes-a-week/\t/weeknotes/a-week/\t301",
      "/posts/weeknotes-z-week/\t/weeknotes/z-week/\t301",
    ],
  );
});

void test("normalizes aliases and keeps posts, notes, and weeknotes grouped", () => {
  const lines = generateRedirects({
    posts: [{ id: "post", data: { aliases: ["old", "/older/", "nested/path"] } }],
    notes: [{ id: "note", data: { aliases: ["/old-note"] } }],
    weeknotes: [{ id: "week", data: { aliases: ["old-week/"] } }],
  });

  assert.deepEqual(
    lines.filter((line) => line.includes("\t") && line.endsWith("\t301")),
    [
      "/old/\t/posts/post/\t301",
      "/older/\t/posts/post/\t301",
      "/nested/path/\t/posts/post/\t301",
      "/old-note/\t/notes/note/\t301",
      "/old-week/\t/weeknotes/week/\t301",
    ],
  );
});

void test("always includes manually maintained redirects in their established order", () => {
  const lines = generateRedirects(emptyCollections);

  assert.deepEqual(lines.slice(3), [
    "# Manually instantiated redirects",
    "/index.xml /rss.xml 301",
    "/notes/index.xml /notes/rss.xml 301",
    "/favicon.ico https://media.msfjarvis.dev/site/favicon.ico 301",
    "/favicon.svg https://media.msfjarvis.dev/site/favicon.svg 301",
    "/apple-touch-icon.png https://media.msfjarvis.dev/site/apple-touch-icon.png 301",
    "/images/harsh-shandilya.webp https://media.msfjarvis.dev/site/harsh-shandilya.webp 301",
    "/harsh-shandilya.webp https://media.msfjarvis.dev/site/harsh-shandilya.webp 301",
    "/posts/how-i-use-git/diff-so-fancy-screenshot.webp https://media.msfjarvis.dev/content/posts/how-i-use-git/diff-so-fancy-screenshot.webp 301",
  ]);
});
