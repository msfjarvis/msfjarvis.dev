import {
  footnoteSidenotes,
  githubAlerts,
  legacyTableAlignment,
  remarkSmartypantsCompatibility,
} from "./compatibility.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { markdownToHtml } from "satteri";
import type { CompileOptions } from "satteri";

const options: CompileOptions = {
  features: {
    gfm: true,
    smartPunctuation: {
      quotes: true,
      dashes: false,
      ellipses: true,
    },
  },
  mdastPlugins: [remarkSmartypantsCompatibility, githubAlerts],
  hastPlugins: [footnoteSidenotes, legacyTableAlignment],
};

void test("preserves GitHub alert markup", async () => {
  const { html } = await markdownToHtml("> [!NOTE]\n> Hello **world**.", options);

  assert.match(html, /^<div class="markdown-alert markdown-alert-note" dir="auto">/);
  assert.match(html, /<p class="markdown-alert-title" dir="auto"><svg class="octicon"/);
  assert.match(html, /aria-hidden="true"><path d="[^"]+"><\/path><\/svg>NOTE<\/p>/);
  assert.match(html, /<p>Hello <strong>world<\/strong>\.<\/p>/);
});

void test("preserves Remark smartypants behavior", async () => {
  const { html } = await markdownToHtml("\"Hello *world*.\" -- Wait... . . . ``fine''", options);

  assert.equal(html, "<p>“Hello <em>world</em>.” — Wait… … “fine”</p>\n");
});

void test("preserves legacy GFM table alignment attributes", async () => {
  const { html } = await markdownToHtml(
    "| left | right |\n| :--- | ---: |\n| one | two |",
    options,
  );

  assert.match(html, /<th align="left">left<\/th>/);
  assert.match(html, /<th align="right">right<\/th>/);
  assert.doesNotMatch(html, /style="text-align:/);
});

void test("renders linked sidenotes after the referencing block", async () => {
  const { html } = await markdownToHtml(
    "A note[^1] and another reference[^1].\n\n[^1]: Definition with **bold** text.\n",
    options,
  );

  assert.equal((html.match(/class="sidenote"/g) ?? []).length, 2);
  assert.match(html, /href="#sidenote-1"[^>]*data-anchor="--sidenote-1"/);
  assert.match(
    html,
    /<\/p><aside class="sidenote" role="note" id="sidenote-1" data-anchor="--sidenote-1">/,
  );
  assert.match(html, /<sup class="sidenote-number">1<\/sup>/);
  assert.match(html, /<strong>bold<\/strong> text\./);
  assert.match(html, /<template data-footnotes-fallback><section data-footnotes/);
  const notes = [...html.matchAll(/<aside class="sidenote"[^>]*>([\s\S]*?)<\/aside>/g)];

  for (const [, content] of notes) {
    assert.doesNotMatch(content, /data-footnote-backref/);
  }
});

void test("places notes inside list items after their paragraphs", async () => {
  const { html } = await markdownToHtml(
    "- Item[^a]\n\n[^a]: First paragraph.\n\n    Second paragraph.",
    options,
  );

  assert.match(html, /<\/sup><aside class="sidenote"/);
  assert.match(html, /Second paragraph\./);
  assert.match(html, /<\/aside>\s*<\/li>/);
});

void test("retains GFM task lists, autolinks, and strikethrough", async () => {
  const { html } = await markdownToHtml(
    "- [x] done\n- [ ] todo\n\nhttps://example.com and ~~removed~~",
    options,
  );

  assert.match(html, /<ul class="contains-task-list">/);
  assert.match(html, /<input type="checkbox" checked disabled> done/);
  assert.match(html, /<input type="checkbox" disabled> todo/);
  assert.match(html, /<a href="https:\/\/example.com">https:\/\/example.com<\/a>/);
  assert.match(html, /<del>removed<\/del>/);
});
