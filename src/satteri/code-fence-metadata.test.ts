import { preserveCodeFenceMetadata, restoreCodeFenceMetadata } from "./code-fence-metadata.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { defineHastPlugin, markdownToHtml } from "satteri";

void test("preserves fenced code language and options through raw HTML parsing", async () => {
  let metadata: unknown;

  const inspect = defineHastPlugin({
    name: "inspect-code-metadata",
    element: {
      filter: ["pre"],
      visit(node) {
        const code = node.children[0];

        if (code?.type === "element") {
          metadata = code.data;
        }
      },
    },
  });

  const { html } = await Promise.resolve(
    markdownToHtml('```json title="example.json"\n{}\n```\n\nInline `code`.', {
      features: { rawHtml: true },
      mdastPlugins: [preserveCodeFenceMetadata],
      hastPlugins: [restoreCodeFenceMetadata, inspect],
    }),
  );

  assert.deepEqual(metadata, { lang: "json", meta: 'title="example.json"' });
  assert.doesNotMatch(html, /data-code-fence-/);
  assert.match(html, /<code>code<\/code>/);
});
