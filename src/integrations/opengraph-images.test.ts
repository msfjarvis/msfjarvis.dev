import { parseOpenGraphPage } from "./opengraph-images-local.ts";
import { getImagePath, getPageHtmlPath } from "./opengraph-images-paths.ts";
import { getPagePathname } from "./opengraph-images.ts";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const metadata = (overrides: Record<string, string> = {}) => {
  const values = {
    title: "Title",
    url: "https://example.test/post/",
    type: "article",
    image: "https://example.test/post/index.png",
    description: "Description",
    ...overrides,
  };

  return Object.entries(values)
    .map(
      ([name, content]) =>
        `<meta property="og:${name}" content="${content.replaceAll('"', "&quot;")}">`,
    )
    .join("");
};

void test("extracts required Open Graph metadata and a distinct description", () => {
  assert.deepEqual(parseOpenGraphPage(`<html><head>${metadata()}</head></html>`), {
    title: "Title",
    url: "https://example.test/post/",
    type: "article",
    image: "https://example.test/post/index.png",
    description: "Description",
  });
});

void test("throws with the names of missing and empty required metadata", () => {
  assert.throws(
    () =>
      parseOpenGraphPage(
        '<meta property="og:title" content=" "><meta property="og:url" content=""><meta property="og:type" content="article">',
      ),
    /og:title, og:url, og:image/,
  );
});

void test("omits an empty or title-identical description", () => {
  for (const description of ["", "Title"]) {
    const details = parseOpenGraphPage(metadata({ description }));
    assert.equal(details.description, undefined);
  }
});

void test("extracts trimmed date and valid collection markers", () => {
  assert.deepEqual(
    parseOpenGraphPage(
      `${metadata()}<span data-og-date="  2026-06-01  "></span><i data-og-collection=" notes "></i>`,
    ),
    {
      title: "Title",
      url: "https://example.test/post/",
      type: "article",
      image: "https://example.test/post/index.png",
      description: "Description",
      date: "2026-06-01",
      collection: "notes",
    },
  );
});

void test("omits missing, blank, and invalid date or collection markers", () => {
  for (const markers of [
    "",
    '<span data-og-date="  "></span><span data-og-collection="  "></span>',
    '<span data-og-date=" "></span><span data-og-collection="books"></span>',
  ]) {
    const result = parseOpenGraphPage(`${metadata()}${markers}`);
    assert.equal(result.date, undefined);
    assert.equal(result.collection, undefined);
  }
});

void test("decodes HTML entities in metadata and marker attributes", () => {
  const result = parseOpenGraphPage(
    '<meta property="og:title" content="Fish &amp; Chips &quot;Today&quot;"><meta property="og:url" content="https://example.test/?a=1&amp;b=2"><meta property="og:type" content="article"><meta property="og:image" content="https://example.test/image.png"><span data-og-date="2026-06-01&amp;tz=UTC" data-og-collection="posts"></span>',
  );

  assert.equal(result.title, 'Fish & Chips "Today"');
  assert.equal(result.url, "https://example.test/?a=1&b=2");
  assert.equal(result.date, "2026-06-01&tz=UTC");
});

void test("ignores metadata-looking text in script and style without executing it", () => {
  const result = parseOpenGraphPage(
    `<html><head>${metadata({ title: "Real title" })}<style>meta[property="og:title"] { color: red }</style><script>globalThis.ogParserExecuted = true; const fake = '<meta property="og:title" content="Fake">';</script></head><body></body></html>`,
  );

  assert.equal(result.title, "Real title");
  assert.equal("ogParserExecuted" in globalThis, false);
});

void test("maps directory, file, and error page URLs to generated image URLs", () => {
  const site = new URL("https://drafts.example.test/base/");
  assert.equal(
    getImagePath({ url: new URL("https://dev.example.test/posts/foo/"), site }).href,
    "https://drafts.example.test/base/posts/foo/index.png",
  );
  assert.equal(
    getImagePath({ url: new URL("https://dev.example.test/about"), site }).href,
    "https://drafts.example.test/base/about.png",
  );
  assert.equal(
    getImagePath({ url: new URL("https://dev.example.test/404/"), site }).href,
    "https://drafts.example.test/base/404.png",
  );
  assert.equal(
    getImagePath({ url: new URL("https://dev.example.test/500/"), site }).href,
    "https://drafts.example.test/base/500.png",
  );
});

void test("maps the root and every supported collection directory", () => {
  const site = new URL("https://example.test/");

  for (const pathname of ["/", "/posts/foo/", "/notes/foo/", "/weeknotes/foo/"]) {
    assert.equal(
      getImagePath({
        url: new URL(`${pathname}?preview=true#heading`, site),
        site,
      }).href,
      `https://example.test${pathname}index.png`,
    );
  }
});

void test("preserves URL encoding and the origin of the supplied draft site", () => {
  const image = getImagePath({
    url: new URL("http://localhost:4321/posts/café/"),
    site: new URL("https://drafts.example.test/"),
  });

  assert.equal(image.origin, "https://drafts.example.test");
  assert.equal(image.pathname, "/posts/caf%C3%A9/index.png");
});

void test("maps directory OpenGraph image paths back to page paths", () => {
  assert.equal(getPagePathname("/posts/example/index.png"), "/posts/example/");
  assert.equal(getPagePathname("/notes/example/index.png"), "/notes/example/");
  assert.equal(getPagePathname("/posts/example.png"), undefined);
  assert.equal(getPagePathname("/posts/example/index.webp"), undefined);
});

void test("finds directory-index and flat built HTML output", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "og-html-path-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "posts", "directory"), { recursive: true });
  await writeFile(path.join(dir, "posts", "directory", "index.html"), "directory");
  await writeFile(path.join(dir, "posts", "flat.html"), "flat");

  assert.equal(
    await getPageHtmlPath({ dir, page: "posts/directory/" }),
    path.join(dir, "posts", "directory", "index.html"),
  );
  assert.equal(
    await getPageHtmlPath({ dir, page: "posts/flat/" }),
    path.join(dir, "posts", "flat.html"),
  );
});

void test("finds Unicode output paths and reports missing built HTML", async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "og-html-path-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "posts", "café"), { recursive: true });
  await writeFile(path.join(dir, "posts", "café", "index.html"), "unicode");
  assert.equal(
    await getPageHtmlPath({ dir, page: "posts/caf%C3%A9/" }),
    path.join(dir, "posts", "café", "index.html"),
  );
  await assert.rejects(getPageHtmlPath({ dir, page: "missing/" }), /missing/);
});
