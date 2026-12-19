import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import request from "supertest";

import app from "../src/app.js";
import { resetStore } from "../src/data/store.js";
import { clearActionLog } from "../src/services/actionLogger.js";

const sampleCalls = JSON.parse(
  readFileSync(new URL("../data/sample_calls.json", import.meta.url), "utf8"),
);

// Give every sample call a clean starting state.
beforeEach(() => {
  resetStore();
  clearActionLog();
});

// Execute all eight original examples.
for (const sample of sampleCalls) {
  test(`Alcovia sample call: ${sample.tool}`, async () => {
    const response = await request(app)
      .post(`/tools/${sample.tool}`)
      .send(sample.request);

    assert.equal(response.status, 200);
    assert.equal(response.body.ok, true);

    if (sample.tool === "search_faqs") {
      // Alcovia allows additional relevant results.
      assert.deepEqual(
        response.body.data.results[0],
        sample.response.data.results[0],
      );
    } else {
      assert.deepEqual(response.body, sample.response);
    }
  });
}
