import { load } from "cheerio";

export function renderLightDark(html: string): string {
  const $ = load(html, null, false);
  const figures = $.root().children("figure[data-image-modal-root]");

  const content = $.root()
    .contents()
    .filter((_, node) => {
      if (node.type === "comment") {
        return false;
      }

      return node.type !== "text" || node.data.trim() !== "";
    });

  const light = figures.eq(0);
  const trigger = light.children("a.pswp-gallery-item");
  const image = trigger.children("img");
  const lightSrc = image.attr("src");
  const dark = figures.eq(1).children("a.pswp-gallery-item").children("img");
  const darkSrc = dark.attr("src");

  if (content.length !== 2 || figures.length !== 2 || !lightSrc || !darkSrc) {
    throw new Error(
      "<LightDark> needs two standalone Markdown images, with the light image first and a blank line between them.",
    );
  }

  const source = $("<source>").attr({
    media: "(prefers-color-scheme: dark)",
    srcset: darkSrc,
  });

  const width = dark.attr("width");
  const height = dark.attr("height");

  if (width && height) {
    source.attr({ width, height });
  }

  trigger.attr({ "data-pswp-light-src": lightSrc, "data-pswp-dark-src": darkSrc });
  image.wrap("<picture>").before(source);

  return $.html(light);
}
