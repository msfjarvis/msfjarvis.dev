import { getCdnImageSize } from "../lib/cdn-image-size.ts";
import { z } from "astro/zod";
import { defineHastPlugin } from "satteri";
import type { HastNode } from "satteri";

type Element = Extract<HastNode, { type: "element" }>;

const textProperty = z.string().catch("");
const smallImageMarker = /^\[small\](?:\s+|$)/;

export const markdownImageDimensions = defineHastPlugin({
  name: "markdown-image-dimensions",
  element: {
    filter: ["img"],
    visit(node, context) {
      const { src, width, height } = node.properties ?? {};

      if (width && height) {
        return;
      }

      const dimensions = getCdnImageSize(textProperty.parse(src));

      return dimensions?.then((size) => {
        if (!size) {
          return;
        }

        context.setProperty(node, "width", size.width);
        context.setProperty(node, "height", size.height);
      });
    },
  },
});

export const markdownImages = defineHastPlugin({
  name: "markdown-images",
  element: {
    filter: ["p"],
    visit(node, context) {
      // A linked or inline image keeps its original destination and paragraph.
      const [image] = node.children;

      if (node.children.length !== 1 || image?.type !== "element" || image.tagName !== "img") {
        return;
      }

      const { src: source, alt, title, ...properties } = image.properties ?? {};
      const src = textProperty.parse(source);

      if (!src) {
        return;
      }

      const imageTitle = textProperty.parse(title);
      const small = smallImageMarker.test(imageTitle);
      const caption = imageTitle.replace(smallImageMarker, "");

      const img: Element = {
        ...image,
        properties: { ...properties, src, alt, loading: "lazy", decoding: "async" },
      };

      const link: Element = {
        type: "element",
        tagName: "a",
        properties: {
          href: src,
          className: ["pswp-gallery-item", "image-modal__trigger"],
          ariaLabel: textProperty.parse(alt) || caption || "Open image in gallery",
          "data-pswp-caption": caption || undefined,
        },
        children: [img],
      };

      context.replaceNode(node, {
        type: "element",
        tagName: "figure",
        properties: {
          "data-image-modal-root": true,
          className: small ? ["half"] : undefined,
        },
        children: caption
          ? [
              link,
              {
                type: "element",
                tagName: "figcaption",
                properties: { className: ["figure-caption"] },
                children: [{ type: "text", value: caption }],
              },
            ]
          : [link],
      });
    },
  },
});
