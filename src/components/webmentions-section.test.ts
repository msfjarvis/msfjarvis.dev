import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { load } from "cheerio";
import ts from "typescript";
import { z } from "astro/zod";
import { sanitizeWebmentionContent } from "../lib/webmention-content.ts";

void test("webmention replies render HTML markup on a weeknote", async () => {
  const component = readFileSync(new URL("./WebmentionsSection.astro", import.meta.url), "utf8");
  const script = component.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);

  const js = ts.transpile(script.replaceAll(/^\s*import .*;\s*$/gm, ""), {
    module: ts.ModuleKind.None,
    target: ts.ScriptTarget.ES2022,
  });

  const heading = { innerHTML: "" };
  const container = { innerHTML: "" };
  let requestedUrl = "";

  runInNewContext(js, {
    z,
    sanitizeWebmentionContent,
    URL,
    console,
    window: { location: { href: "https://msfjarvis.dev/weeknotes/week-48-2026/" } },
    document: {
      querySelector: () => ({
        querySelector: () => heading,
        getAttribute: () => "https://msfjarvis.dev",
      }),
      getElementById: () => container,
    },
    fetch: async (url: string) => {
      requestedUrl = url;

      return {
        json: async () => ({
          mentions: [
            {
              id: 1,
              verified_at: 1_796_105_091,
              source: "https://example.com/reply",
              content: '<p><a href="https://example.com">Reply</a> a writer&#39;s work</p>',
              interaction_type: "reply",
            },
          ],
        }),
      };
    },
  });
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
  assert.equal(
    requestedUrl,
    "/api/webmentions.json?target=https%3A%2F%2Fmsfjarvis.dev%2Fweeknotes%2Fweek-48-2026%2F",
  );
  const $ = load(container.innerHTML);
  assert.equal($(".webmention-text p a").text(), "Reply");
  assert.equal($(".webmention-text p").text(), "Reply a writer's work");
});
