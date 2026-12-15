import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

const layout = readFileSync(new URL("./VideoPostLayout.astro", import.meta.url), "utf8");
const script = layout.match(/<script is:inline>([\s\S]*?)<\/script>/)?.[1];

function missingHandler(_event: any): void {
  assert.fail("missing keydown handler");
}

function player(inRow: boolean) {
  const video = {
    style: { zoom: "0.1", aspectRatio: "" },
    readyState: 1,
    videoWidth: 90,
    videoHeight: 195,
    classList: { add() {} },
    getAttribute: () => null,
  };

  return {
    video,
    closest: () => (inRow ? {} : null),
    querySelector: (selector: string) => (selector === "video" ? video : null),
    getAttribute: () => null,
  };
}

void test("video-focused layout preserves standalone scale but leaves rows unscaled", () => {
  assert.ok(script);

  const standalone = player(false);
  const row = player(true);

  const shell = {
    querySelectorAll: (selector: string) => (selector === ".video-player" ? [standalone, row] : []),
  };

  runInNewContext(script, { document: { querySelector: () => shell } });

  assert.equal(standalone.video.style.zoom, "0.1");
  assert.equal(row.video.style.zoom, "");
});

void test("Page Up and Down navigate row anchors without trapping other keyboard behavior", () => {
  assert.ok(script);
  let scrollY = 0;
  let handler: (event: any) => void = missingHandler;
  const anchors = [500, 1100, 1700];
  const rows = anchors.map((top) => ({ getBoundingClientRect: () => ({ top: top - scrollY }) }));

  const shell = {
    querySelectorAll: (selector: string) => (selector === ":scope > .vp-row" ? rows : []),
  };

  let modalOpen = false;
  let reducedMotion = false;
  let behavior = "";
  let scrollCalls = 0;

  const document = {
    querySelector: (selector: string) =>
      selector === "[data-video-focused]" ? shell : modalOpen ? {} : null,
    documentElement: { scrollHeight: 2100 },
    addEventListener: (_type: string, listener: typeof handler) => {
      handler = listener;
    },
  };

  const window = {
    get scrollY() {
      return scrollY;
    },
    innerHeight: 500,
    addEventListener: () => {},
    matchMedia: () => ({ matches: reducedMotion }),
    scrollTo: (options: { top: number; behavior: string }) => {
      scrollCalls++;
      scrollY = options.top;
      behavior = options.behavior;
    },
  };

  runInNewContext(script, { document, window });

  function press(key: string, extra = {}) {
    const event = {
      key,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      ...extra,
    };

    handler(event);

    return event.defaultPrevented;
  }

  assert.equal(press("PageDown"), true);
  assert.equal(scrollY, 500);
  assert.equal(behavior, "smooth");
  assert.equal(press("PageDown", { repeat: true }), false);
  assert.equal(behavior, "instant");
  assert.equal(scrollCalls, 2);
  assert.equal(press("PageDown", { repeat: true }), false);
  assert.equal(scrollCalls, 2);
  reducedMotion = true;
  assert.equal(press("PageDown"), true);
  assert.equal(behavior, "instant");
  assert.equal(scrollY, 1100);
  assert.equal(press("PageDown"), true);
  assert.equal(scrollY, 1600); // Last row is clamped to the document's scroll limit.
  assert.equal(press("PageDown"), false);
  assert.equal(press("PageUp"), true);
  assert.equal(scrollY, 1100);
  assert.equal(press("PageDown", { ctrlKey: true }), false);
  assert.equal(press("PageDown", { defaultPrevented: true }), true);
  assert.equal(press("PageDown", { target: { closest: () => ({}) } }), false);
  modalOpen = true;
  assert.equal(press("PageDown"), false);
  assert.equal(scrollY, 1100);
});
