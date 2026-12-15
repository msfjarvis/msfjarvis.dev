import { formatReelMdx, parseReelMdx } from "./reel-format.ts";
import type { ReelEntry } from "./reel-format.ts";
import assert from "node:assert/strict";
import test from "node:test";

const entry: ReelEntry = {
  title: "HoloTrials: Case Covered",
  date: "2026-09-13",
  cover: "https://media.msfjarvis.dev/content/games/holotrials/cover.webp",
  subtitle: "Thirty-one frames, left to right.",
  frames: [
    {
      src: "https://media.msfjarvis.dev/content/games/holotrials/opening_shot.webp",
      alt: "Wide view of a low-poly schoolyard.",
      title: "Schoolyard, first frame",
      caption: "Wide shot of the schoolyard.",
    },
    {
      src: "https://media.msfjarvis.dev/content/games/holotrials/cover.webp",
      alt: "Kronii in the trial room.",
      title: "Ouro Kronii, trial room",
      caption: "Eyes closed, one hand raised.",
    },
  ],
};

void test("reel entries round-trip through the custom format", () => {
  const mdx = formatReelMdx(entry);

  assert.match(mdx, /^---\ntitle: "HoloTrials: Case Covered"\n/);
  assert.match(mdx, /^import Frame from "@components\/Frame\.astro";$/m);
  assert.doesNotMatch(mdx, /^import .*webp/m);
  assert.ok(mdx.includes(`image={"${entry.frames[0]?.src}"}`));

  assert.deepEqual(parseReelMdx(mdx), entry);
});

void test("an omitted subtitle is not written or parsed", () => {
  const { subtitle: _subtitle, ...withoutSubtitle } = entry;
  const mdx = formatReelMdx(withoutSubtitle);

  assert.doesNotMatch(mdx, /^subtitle:/m);
  assert.deepEqual(parseReelMdx(mdx), withoutSubtitle);
});

void test("plain string image attributes are accepted", () => {
  const mdx = [
    "---",
    'title: "Plain"',
    'date: "2026-09-13"',
    'cover: "https://example.com/cover.webp"',
    "---",
    "",
    '<Frame image="https://example.com/shot.webp" title="Shot" caption="Caption" alt="Alt" />',
    "",
  ].join("\n");

  assert.deepEqual(parseReelMdx(mdx).frames, [
    { src: "https://example.com/shot.webp", alt: "Alt", title: "Shot", caption: "Caption" },
  ]);
});
