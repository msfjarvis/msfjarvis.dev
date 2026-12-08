import { MEDIA_BASE_URL } from "../lib/media.ts";
import { markdownImages } from "./markdown-images.ts";
import { load } from "cheerio";
import assert from "node:assert/strict";
import test from "node:test";
import { markdownToHtml } from "satteri";

function render(markdown: string) {
  const { html } = markdownToHtml(markdown, { hastPlugins: [markdownImages] });

  return load(html);
}

test("renders a new CDN image with a caption and a link, without needing image metadata", () => {
  const src = `${MEDIA_BASE_URL}/content/new.webp`;
  const $ = render(`![A photo](${src} "A caption & more")`);
  const link = $("figure > a.pswp-gallery-item");

  assert.equal(link.attr("href"), src);
  assert.equal(link.attr("aria-label"), "A photo");
  assert.equal(link.attr("data-pswp-caption"), "A caption & more");
  assert.equal(link.attr("data-pswp-width"), undefined);
  assert.equal(link.find("img").attr("src"), src);
  assert.equal(link.find("img").attr("loading"), "lazy");
  assert.equal($("figcaption").text(), "A caption & more");
});

test("uses the title marker per image occurrence without displaying it", () => {
  const src = `${MEDIA_BASE_URL}/content/new.webp`;

  const $ = render(
    [`![](${src} "[small] A caption")`, `![](${src} "[small]")`, `![](${src} "[small]ish")`].join(
      "\n\n",
    ),
  );

  const figures = $("figure");

  assert.equal(figures.filter(".half").length, 2);
  assert.equal(figures.eq(0).find("figcaption").text(), "A caption");
  assert.equal(figures.eq(0).find("a").attr("data-pswp-caption"), "A caption");
  assert.equal(figures.eq(0).find("a").attr("aria-label"), "A caption");
  assert.equal(figures.eq(1).find("figcaption").length, 0);
  assert.equal(figures.eq(1).find("a").attr("data-pswp-caption"), undefined);
  assert.equal(figures.eq(2).hasClass("half"), false);
  assert.equal(figures.eq(2).find("figcaption").text(), "[small]ish");
});

test("retains migrated dimensions independently of the width marker and preserves dark-mode alternatives", () => {
  const small = `${MEDIA_BASE_URL}/content/weeknotes/week-49-2026/pluto-pets.webp`;
  const base = `${MEDIA_BASE_URL}/content/posts/my-first-spam-webmention/bsky-spam-post`;
  const $ = render(`![Pluto](${small})\n\n![Bluesky screenshot](${base}-light.webp)`);

  assert.equal($("figure.half").length, 0);
  assert.equal($("figure img").first().attr("width"), "3072");
  assert.equal($("figure img").first().attr("height"), "4080");
  assert.equal($("picture source").attr("srcset"), `${base}-dark.webp`);
  assert.equal($("picture img").attr("src"), `${base}-light.webp`);
  assert.equal($("a:has(picture)").attr("data-pswp-dark-src"), `${base}-dark.webp`);
});

test("does not intercept linked images or turn inline images into block figures", () => {
  const src = `${MEDIA_BASE_URL}/content/new.webp`;
  const $ = render(`[![Linked](${src})](/target/)\n\nAn ![inline image](${src}) in a sentence.`);

  assert.equal($("figure").length, 0);
  assert.equal($("p a").attr("href"), "/target/");
  assert.equal($("p img").length, 2);
});
