import { cloneAstNode } from "../lib/nodejs.ts";
import type { Blockquote, Emphasis, Paragraph } from "mdast";
import type { ElementContent } from "hast";
import { defineHastPlugin, defineMdastPlugin } from "satteri";
import type { HastNode, MdastNode } from "satteri";

const alertPattern = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)]/i;

function isString(value: unknown): value is string {
  try {
    return String.prototype.valueOf.call(value) === value;
  } catch {
    return false;
  }
}

type AlertType = "note" | "tip" | "important" | "warning" | "caution";

function isAlertType(value: string | undefined): value is AlertType {
  return (
    value === "note" ||
    value === "tip" ||
    value === "important" ||
    value === "warning" ||
    value === "caution"
  );
}

const alertIconPaths: Record<AlertType, string> = {
  note: "M0 8a8 8 0 1 1 16 0A8 8 0 0 1 0 8Zm8-6.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM6.5 7.75A.75.75 0 0 1 7.25 7h1a.75.75 0 0 1 .75.75v2.75h.25a.75.75 0 0 1 0 1.5h-2a.75.75 0 0 1 0-1.5h.25v-2h-.25a.75.75 0 0 1-.75-.75ZM8 6a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
  tip: "M8 1.5c-2.363 0-4 1.69-4 3.75 0 .984.424 1.625.984 2.304l.214.253c.223.264.47.556.673.848.284.411.537.896.621 1.49a.75.75 0 0 1-1.484.211c-.04-.282-.163-.547-.37-.847a8.456 8.456 0 0 0-.542-.68c-.084-.1-.173-.205-.268-.32C3.201 7.75 2.5 6.766 2.5 5.25 2.5 2.31 4.863 0 8 0s5.5 2.31 5.5 5.25c0 1.516-.701 2.5-1.328 3.259-.095.115-.184.22-.268.319-.207.245-.383.453-.541.681-.208.3-.33.565-.37.847a.751.751 0 0 1-1.485-.212c.084-.593.337-1.078.621-1.489.203-.292.45-.584.673-.848.075-.088.147-.173.213-.253.561-.679.985-1.32.985-2.304 0-2.06-1.637-3.75-4-3.75ZM5.75 12h4.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5ZM6 15.25a.75.75 0 0 1 .75-.75h2.5a.75.75 0 0 1 0 1.5h-2.5a.75.75 0 0 1-.75-.75Z",
  important:
    "M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  warning:
    "M6.457 1.047c.659-1.234 2.427-1.234 3.086 0l6.082 11.378A1.75 1.75 0 0 1 14.082 15H1.918a1.75 1.75 0 0 1-1.543-2.575Zm1.763.707a.25.25 0 0 0-.44 0L1.698 13.132a.25.25 0 0 0 .22.368h12.164a.25.25 0 0 0 .22-.368Zm.53 3.996v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 11a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  caution:
    "M4.47.22A.749.749 0 0 1 5 0h6c.199 0 .389.079.53.22l4.25 4.25c.141.14.22.331.22.53v6a.749.749 0 0 1-.22.53l-4.25 4.25A.749.749 0 0 1 11 16H5a.749.749 0 0 1-.53-.22L.22 11.53A.749.749 0 0 1 0 11V5c0-.199.079-.389.22-.53Zm.84 1.28L1.5 5.31v5.38l3.81 3.81h5.38l3.81-3.81V5.31L10.69 1.5ZM8 4a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 8 4Zm0 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z",
};

function alertIcon(type: AlertType): Emphasis {
  return {
    type: "emphasis",
    data: {
      hName: "svg",
      hProperties: {
        className: ["octicon"],
        viewBox: "0 0 16 16",
        width: "16",
        height: "16",
        ariaHidden: "true",
      },
    },
    children: [
      {
        type: "emphasis",
        data: {
          hName: "path",
          hProperties: { d: alertIconPaths[type] },
        },
        children: [],
      },
    ],
  };
}

export const githubAlerts = defineMdastPlugin({
  name: "github-alerts",

  blockquote(node) {
    // SAFETY: this Mdast plugin callback receives a blockquote node, and cloning preserves its node type.
    const replacement = cloneAstNode(node) as Blockquote;
    let alertType: AlertType | undefined;
    let seekingMarker = true;

    for (const child of replacement.children) {
      if (!seekingMarker || child.type !== "paragraph") {
        continue;
      }

      const first = child.children[0];
      const text = first?.type === "text" ? first.value : "";
      const match = text.match(alertPattern);

      if (!match) {
        continue;
      }

      seekingMarker = false;

      const normalizedAlertType = match[1]?.toLocaleLowerCase();

      if (isAlertType(normalizedAlertType)) {
        alertType = normalizedAlertType;
      }

      if (text.includes("\n")) {
        child.children[0] = {
          type: "text",
          value: text.replace(alertPattern, "").replace(/^\n+/, ""),
        };
      } else {
        child.children = child.children.filter(
          (item, index) => index !== 0 && !(index === 1 && item.type === "break"),
        );
      }
    }

    if (!alertType) {
      return;
    }

    replacement.data = {
      hName: "div",
      hProperties: {
        className: ["markdown-alert", `markdown-alert-${alertType}`],
        dir: "auto",
      },
    };
    // SAFETY: this paragraph uses the HAST metadata shape supported by the Mdast plugin.
    replacement.children.unshift({
      type: "paragraph",
      data: {
        hProperties: {
          className: ["markdown-alert-title"],
          dir: "auto",
        },
      } as NonNullable<Paragraph["data"]> & {
        hProperties: { className: Array<string>; dir: string };
      },
      children: [alertIcon(alertType), { type: "text", value: alertType.toLocaleUpperCase() }],
    } satisfies Paragraph);

    // SAFETY: replacement is cloned from the Mdast blockquote passed to this callback.
    return replacement as MdastNode;
  },
});

export const remarkSmartypantsCompatibility = defineMdastPlugin({
  name: "remark-smartypants-compatibility",

  text(node, context) {
    const value = node.value
      .replaceAll(/(?<!-)--(?!-)/g, "—")
      .replaceAll(/(?:\.\s+){2}\./g, "…")
      .replaceAll("``", "“")
      .replaceAll("’’", "”");

    if (value !== node.value) {
      context.setProperty(node, "value", value);
    }
  },
});

function isElement(node: HastNode): node is Extract<HastNode, { type: "element" }> {
  return node.type === "element";
}

function isElementContent(node: HastNode): node is ElementContent {
  return node.type !== "doctype";
}

function removeFootnoteBacklinks(node: HastNode): void {
  if (!isElement(node)) {
    return;
  }

  for (let index = node.children.length - 1; index >= 0; index--) {
    // SAFETY: children of this HAST element are all HAST nodes.
    const child = node.children[index] as HastNode;

    if (isElement(child)) {
      const href = child.properties?.href;

      if (
        child.tagName === "a" &&
        ("dataFootnoteBackref" in (child.properties ?? {}) ||
          (isString(href) && href.startsWith("#user-content-fnref-")))
      ) {
        node.children.splice(index, 1);
        continue;
      }

      removeFootnoteBacklinks(child);
    }
  }
}

export const footnoteSidenotes = () => {
  const references: Array<{ node: HastNode; block: HastNode; targetId: string }> = [];
  let referenceCount = 0;

  return defineHastPlugin({
    name: "footnote-sidenotes",
    element: [
      {
        filter: ["p", "li", "h1", "h2", "h3", "h4", "h5", "h6"],
        visit(node) {
          // SAFETY: the visitor supplies a HAST element.
          const block = node as HastNode;

          const collect = (current: HastNode): void => {
            if (!isElement(current)) {
              return;
            }

            if (current !== block && ["p", "li", "ul", "ol"].includes(current.tagName)) {
              return;
            }

            if (current.tagName === "a" && "dataFootnoteRef" in (current.properties ?? {})) {
              const href = current.properties?.href;

              if (isString(href) && href.startsWith("#")) {
                references.push({ node: current, block, targetId: href.slice(1) });
              }

              return;
            }

            for (const child of current.children) {
              // SAFETY: HAST element children are HAST nodes.
              collect(child);
            }
          };

          collect(block);
        },
      },
      {
        filter: ["a"],
        visit(node) {
          if ("dataFootnoteRef" in (node.properties ?? {})) {
            referenceCount++;
          }
        },
      },
      {
        filter: ["section"],
        visit(node, context) {
          if (
            !("dataFootnotes" in (node.properties ?? {})) &&
            !("data-footnotes" in (node.properties ?? {}))
          ) {
            return;
          }

          const definitions = new Map<string, Array<ElementContent>>();

          const collect = (current: HastNode): void => {
            if (!isElement(current)) {
              return;
            }

            const id = current.properties?.id;

            if (current.tagName === "li" && isString(id))
            // SAFETY: HAST element children are HAST nodes.
            {
              definitions.set(id, current.children.filter(isElementContent));
            }

            for (const child of current.children) {
              // SAFETY: HAST element children are HAST nodes.
              collect(child);
            }
          };

          for (const child of node.children) {
            // SAFETY: HAST element children are HAST nodes.
            collect(child as HastNode);
          }

          const notesByBlock = new Map<HastNode, Array<HastNode>>();
          let index = 0;

          for (const { node: reference, block, targetId } of references) {
            const definition = definitions.get(targetId);

            if (!definition || !isElement(reference)) {
              continue;
            }

            const id = `sidenote-${++index}`;
            const anchor = `--sidenote-${index}`;
            const children = cloneAstNode(definition);

            for (const child of children) {
              removeFootnoteBacklinks(child);
            }

            context.setProperty(reference, "href", `#${id}`);
            context.setProperty(reference, "dataFootnoteTarget", targetId);
            context.setProperty(reference, "dataAnchor", anchor);
            context.setProperty(reference, "ariaDescribedBy", null);

            const notes = notesByBlock.get(block) ?? [];

            const sidenote: HastNode = {
              type: "element",
              tagName: "aside",
              properties: { className: ["sidenote"], role: "note", id, dataAnchor: anchor },
              children: [
                {
                  type: "element",
                  tagName: "sup",
                  properties: { className: ["sidenote-number"] },
                  children: cloneAstNode(reference.children.filter(isElementContent)),
                },
                ...children,
              ],
            };

            notes.push(sidenote);
            notesByBlock.set(block, notes);
          }

          for (const [block, notes] of notesByBlock) {
            if (isElement(block) && block.tagName === "li") {
              context.appendChild(block, notes);
            } else {
              context.insertAfter(block, notes);
            }
          }

          // Preserve unhandled references and definitions rather than breaking their links.
          if (index !== referenceCount) {
            return;
          }

          if (!isElement(node)) {
            return;
          }

          const fallback: HastNode = {
            type: "element",
            tagName: "template",
            properties: { dataFootnotesFallback: true },
            children: [cloneAstNode(node)],
          };

          context.replaceNode(node, fallback);
        },
      },
    ],
  });
};

export const legacyTableAlignment = defineHastPlugin({
  name: "legacy-table-alignment",

  element: {
    filter: ["th", "td"],
    visit(node, context) {
      const style = node.properties?.style;

      if (!isString(style)) {
        return;
      }

      const match = /^text-align:\s*(left|right|center)\s*;?$/.exec(style);

      if (!match) {
        return;
      }

      context.setProperty(node, "align", match[1]);
      context.setProperty(node, "style", null);
    },
  },
});
