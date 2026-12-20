import assert from "node:assert/strict";
import { test } from "node:test";
import config from "../cloudflare.config.ts";

void test("drafts and production select separate Workers and domains with the same bindings", () => {
  const original = process.env.INCLUDE_DRAFTS;

  try {
    delete process.env.INCLUDE_DRAFTS;
    const production = config({});
    process.env.INCLUDE_DRAFTS = "true";
    const drafts = config({});

    assert.equal(production.worker.name, "msfjarvis-dev");
    assert.deepEqual(production.worker.domains, ["msfjarvis.dev"]);
    assert.equal(drafts.worker.name, "msfjarvis-dev-drafts");
    assert.deepEqual(drafts.worker.domains, ["drafts.msfjarvis.dev"]);
    assert.deepEqual(drafts.worker.env, production.worker.env);
  } finally {
    if (original === undefined) {
      delete process.env.INCLUDE_DRAFTS;
    } else {
      process.env.INCLUDE_DRAFTS = original;
    }
  }
});
