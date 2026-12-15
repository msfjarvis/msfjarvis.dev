import { markdownImages } from "../satteri/markdown-images.ts";
import { renderLightDark } from "./light-dark.ts";
import { load } from "cheerio";
import assert from "node:assert/strict";
import test from "node:test";
import { markdownToHtml } from "satteri";

function render(markdown: string) {
  const { html } = markdownToHtml(markdown, { hastPlugins: [markdownImages] });

  return load(renderLightDark(html));
}

void test("combines two images into one theme-aware figure and lightbox item", () => {
  const $ = render(
    [
      '![A dashboard](https://example.com/light.webp "[small] Traffic over time")',
      '![Dark dashboard](https://example.com/dark.webp?version=1&size=large "Unused caption")',
    ].join("\n\n"),
  );

  const dark = "https://example.com/dark.webp?version=1&size=large";
  const lightbox = $("figure.half > a.pswp-gallery-item");

  assert.equal($("figure").length, 1);
  assert.equal($("img").length, 1);
  assert.equal($("figcaption").text(), "Traffic over time");
  assert.equal(lightbox.attr("href"), "https://example.com/light.webp");
  assert.equal(lightbox.attr("data-pswp-light-src"), "https://example.com/light.webp");
  assert.equal(lightbox.attr("data-pswp-dark-src"), dark);
  assert.equal(lightbox.attr("data-pswp-caption"), "Traffic over time");
  assert.equal(lightbox.find("picture img").attr("alt"), "A dashboard");
  assert.equal(lightbox.find("picture source").attr("srcset"), dark);
  assert.equal(lightbox.find("picture source").attr("media"), "(prefers-color-scheme: dark)");
});

void test("keeps each variant's own dimensions for browsers to reserve the right aspect ratio", () => {
  const { html } = markdownToHtml("![Light](light.webp)\n\n![Dark](dark.webp)", {
    hastPlugins: [markdownImages],
  });

  const input = load(html, null, false);

  input("img").eq(0).attr({ width: "800", height: "600" });
  input("img").eq(1).attr({ width: "1200", height: "700" });

  const $ = load(renderLightDark(input.html()));

  assert.equal($("picture img").attr("width"), "800");
  assert.equal($("picture img").attr("height"), "600");
  assert.equal($("picture source").attr("width"), "1200");
  assert.equal($("picture source").attr("height"), "700");
});

void test("requires exactly two standalone images", () => {
  const light = "![Light](light.webp)";
  const dark = "![Dark](dark.webp)";
  const extra = "![Extra](extra.webp)";

  for (const markdown of [
    "",
    light,
    `${light}\n${dark}`,
    `${light}\n\n${dark}\n\n${extra}`,
    `${light}\n\nNot an image`,
    `${light}\n\n${dark}\n\nA paragraph`,
  ]) {
    assert.throws(() => render(markdown), /<LightDark> needs two standalone Markdown images/);
  }
});
