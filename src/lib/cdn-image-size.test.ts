import { createCdnImageSizeLookup } from "./cdn-image-size.ts";
import { MEDIA_BASE_URL } from "./media.ts";
import assert from "node:assert/strict";
import test from "node:test";

const imageUrl = `${MEDIA_BASE_URL}/content/test.gif`;
const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

void test("reads a bounded range and shares a probe for the same CDN object", async () => {
  const requests: Array<string> = [];

  const lookup = createCdnImageSizeLookup(async (input, options) => {
    requests.push(String(input));
    assert.equal(new Headers(options?.headers).get("Range"), "bytes=0-65535");
    assert.equal(options?.redirect, "manual");
    assert.ok(options?.signal);

    return new Response(gif, { status: 206 });
  });

  const [first, second] = await Promise.all([lookup(imageUrl), lookup(`${imageUrl}#photo`)]);

  assert.deepEqual(first, { width: 1, height: 1 });
  assert.deepEqual(second, first);
  assert.deepEqual(requests, [imageUrl]);
});

void test("does not fetch non-CDN URLs", () => {
  const lookup = createCdnImageSizeLookup(() => {
    assert.fail("non-CDN URL reached fetch");
  });

  const host = new URL(MEDIA_BASE_URL).host;

  for (const url of [
    "photo.webp",
    `http://${host}/image.webp`,
    `https://${host}.example/photo.webp`,
  ]) {
    assert.equal(lookup(url), undefined);
  }
});

void test("falls back on missing images, redirects, network failures, and unrecognized formats", async () => {
  const lookup = createCdnImageSizeLookup(async (input) => {
    const name = new URL(String(input)).pathname;

    switch (name) {
      case "/missing":
        return new Response(null, { status: 404 });
      case "/redirect":
        return Response.redirect("https://elsewhere.example/photo.webp");
      case "/bad":
        return new Response("not an image");
    }

    throw new Error("offline");
  });

  for (const name of ["missing", "redirect", "bad", "offline"]) {
    assert.equal(await lookup(`${MEDIA_BASE_URL}/${name}`), undefined);
  }
});

void test("cancels the body when the server ignores Range", async () => {
  let canceled = false;

  const lookup = createCdnImageSizeLookup(async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(gif);
        controller.enqueue(new Uint8Array(64 * 1024));
      },
      cancel() {
        canceled = true;
      },
    });

    return new Response(stream);
  });

  assert.deepEqual(await lookup(imageUrl), { width: 1, height: 1 });
  assert.equal(canceled, true);
});
