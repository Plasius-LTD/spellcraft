import assert from "node:assert/strict";
import test from "node:test";
import config from "../vitest.config.js";

test("executes the owning coverage configuration with all required floors", () => {
  assert.equal(config.test.environment, "node");
  assert.equal(config.test.passWithNoTests, false);
  assert.equal(config.test.coverage.provider, "v8");
  assert.deepEqual(config.test.coverage.thresholds, { lines: 80, functions: 80, statements: 80, branches: 80 });
  assert.ok(config.test.coverage.reporter.includes("lcov"));
  assert.deepEqual(config.test.include, ["tests/**/*.test.{ts,tsx}"]);
});
