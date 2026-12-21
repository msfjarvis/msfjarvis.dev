import { z } from "astro/zod";
import { defineHastPlugin, defineMdastPlugin } from "satteri";

const fenceMetadata = z.object({
  dataCodeFenceLanguage: z.string(),
  dataCodeFenceMeta: z.string(),
});

// Sätteri's raw HTML pass reparses HAST and drops the non-HTML code.data fields
// that astro-expressive-code uses. Carry the fence info through as attributes.
export const preserveCodeFenceMetadata = defineMdastPlugin({
  name: "preserve-code-fence-metadata",
  code(node, context) {
    const data = z
      .object({ hProperties: z.record(z.string(), z.unknown()).optional() })
      .safeParse(node.data);

    context.setProperty(node, "data", {
      ...node.data,
      hProperties: {
        ...(data.success ? data.data.hProperties : undefined),
        dataCodeFenceLanguage: node.lang ?? "",
        dataCodeFenceMeta: node.meta ?? "",
      },
    });
  },
});

export const restoreCodeFenceMetadata = defineHastPlugin({
  name: "restore-code-fence-metadata",
  element: {
    filter: ["code"],
    visit(node, context) {
      const result = fenceMetadata.safeParse(node.properties);

      if (!result.success) {
        return;
      }

      context.setProperty(node, "data", {
        ...node.data,
        lang: result.data.dataCodeFenceLanguage,
        meta: result.data.dataCodeFenceMeta,
      });
      context.setProperty(node, "dataCodeFenceLanguage", null);
      context.setProperty(node, "dataCodeFenceMeta", null);
    },
  },
});
