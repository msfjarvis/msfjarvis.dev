import { getNowContent, nowFileSchema } from "./now.ts";
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

void test("src/data/now.json satisfies the flat-file now schema with Work and Personal entries", () => {
  const raw = JSON.parse(fs.readFileSync(new URL("../data/now.json", import.meta.url), "utf8"));
  const entries = nowFileSchema.parse(raw);

  assert.deepEqual(
    entries.map((entry) => entry.section),
    ["Work", "Personal"],
  );
  assert.ok(entries.every((entry) => entry.text.trim().length > 0));
});

void test("getNowContent filters to Work and Personal in order and omits empty sections", () => {
  const result = getNowContent([
    {
      data: { section: "Personal", text: "Trip", updated: "2026-12-20" },
      rendered: { html: "<p>Trip</p>" },
    },
    {
      data: { section: "Reading", text: "Books", updated: "2026-12-30" },
      rendered: { html: "<p>Books</p>" },
    },
    {
      data: { section: "Work", text: "SDKs", updated: "2026-12-25" },
      rendered: { html: "<p>SDKs</p>" },
    },
  ]);

  assert.deepEqual(result, {
    sections: [
      { heading: "Work", html: "<p>SDKs</p>" },
      { heading: "Personal", html: "<p>Trip</p>" },
    ],
    updated: { iso: "2026-12-25", display: "25 December 2026" },
  });
});

void test("getNowContent omits updated when no displayed entry has a date and skips blank HTML", () => {
  const result = getNowContent([
    {
      data: { section: "Work", text: "Shipping" },
      rendered: { html: "<p>Shipping</p>" },
    },
    {
      data: { section: "Personal", text: "" },
      rendered: { html: "   " },
    },
  ]);

  assert.deepEqual(result, {
    sections: [{ heading: "Work", html: "<p>Shipping</p>" }],
    updated: undefined,
  });
});
