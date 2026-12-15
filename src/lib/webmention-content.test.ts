import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeWebmentionContent } from "./webmention-content.ts";

void test("renders webmention paragraphs, links, and entities as markup", () => {
  const result = sanitizeWebmentionContent(
    '<p><a href="https://fantastic.earth/@msfjarvis">@msfjarvis</a> a writer&#39;s work</p><p>More</p>',
  );

  assert.match(
    result,
    /<p><a href="https:\/\/fantastic\.earth\/@msfjarvis" rel="nofollow ugc">@msfjarvis<\/a> a writer's work<\/p><p>More<\/p>/,
  );
});

void test("removes active content, unsafe links, and untrusted attributes", () => {
  const result = sanitizeWebmentionContent(
    '<p onclick="alert(1)">Safe <a href="javascript:alert(1)" onmouseover="alert(1)">link</a><img src=x onerror=alert(1)><script>alert(1)</script></p>',
  );

  assert.equal(result, "<p>Safe <a>link</a></p>");
});
