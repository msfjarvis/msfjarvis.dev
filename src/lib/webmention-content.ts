import { z } from "astro/zod";
import { fromHtml } from "hast-util-from-html";
import { toHtml } from "hast-util-to-html";
import type { ElementContent, RootContent } from "hast";

const allowedTags = new Set([
  "p",
  "br",
  "a",
  "em",
  "strong",
  "b",
  "i",
  "blockquote",
  "code",
  "pre",
  "ul",
  "ol",
  "li",
]);

const droppedTags = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "template",
]);

function sanitize(nodes: Array<RootContent | ElementContent>): Array<ElementContent> {
  return nodes.flatMap((node): Array<ElementContent> => {
    if (node.type === "text") {
      return [node];
    }

    if (node.type !== "element" || droppedTags.has(node.tagName)) {
      return [];
    }

    const children = sanitize(node.children);

    if (!allowedTags.has(node.tagName)) {
      return children;
    }

    const properties: Record<string, string> = {};
    const href = z.string().safeParse(node.properties.href);

    if (node.tagName === "a" && href.success) {
      try {
        const url = new URL(href.data);

        if (url.protocol === "http:" || url.protocol === "https:") {
          properties.href = href.data;
          properties.rel = "nofollow ugc";
        }
      } catch {
        // Relative and invalid URLs are not safe link destinations here.
      }
    }

    return [{ type: "element", tagName: node.tagName, properties, children }];
  });
}

export function sanitizeWebmentionContent(content: string): string {
  const root = fromHtml(content, { fragment: true });

  return toHtml({ type: "root", children: sanitize(root.children) });
}
