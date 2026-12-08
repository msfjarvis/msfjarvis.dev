import { getMigratedImage, MEDIA_BASE_URL } from "../lib/media.ts";
import { z } from "astro/zod";
import { defineHastPlugin } from "satteri";
import type { HastNode } from "satteri";

type Element = Extract<HastNode, { type: "element" }>;

const textProperty = z.string().catch("");
const smallImageMarker = /^\[small\](?:\s+|$)/;

export const markdownImages = defineHastPlugin({
  name: "markdown-images",
  element: {
    filter: ["p"],
    visit(node, context) {
      // A linked or inline image keeps its original destination and paragraph.
      const [image] = node.children;

      if (node.children.length !== 1 || image?.type !== "element" || image.tagName !== "img")
        return;

      const { src: source, alt, title, ...properties } = image.properties ?? {};
      const src = textProperty.parse(source);

      if (!src) return;

      const imageTitle = textProperty.parse(title);
      const small = smallImageMarker.test(imageTitle);
      const caption = imageTitle.replace(smallImageMarker, "");
      const [width, height, layout] = getMigratedImage(src) ?? [];
      const darkSrc = layout?.dark ? `${MEDIA_BASE_URL}/${layout.dark}` : undefined;

      const img: Element = {
        ...image,
        properties: {
          ...properties,
          src,
          alt,
          width: width ?? properties.width,
          height: height ?? properties.height,
          loading: "lazy",
          decoding: "async",
        },
      };

      const picture: Element = darkSrc
        ? {
            type: "element",
            tagName: "picture",
            properties: {},
            children: [
              {
                type: "element",
                tagName: "source",
                properties: { media: "(prefers-color-scheme: dark)", srcSet: darkSrc },
                children: [],
              },
              img,
            ],
          }
        : img;

      const link: Element = {
        type: "element",
        tagName: "a",
        properties: {
          href: src,
          className: ["pswp-gallery-item", "image-modal__trigger"],
          ariaLabel: textProperty.parse(alt) || caption || "Open image in gallery",
          "data-pswp-width": width,
          "data-pswp-height": height,
          "data-pswp-caption": caption || undefined,
          "data-pswp-light-src": darkSrc ? src : undefined,
          "data-pswp-dark-src": darkSrc,
        },
        children: [picture],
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
