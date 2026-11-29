import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyTelegramError,
  generateCandidates,
  isValidUsername,
  normalizeUsername,
  parseUsernames,
} from "../functions/_shared/username-utils.js";

test("normalizes @ prefix without changing case", () => {
  assert.equal(normalizeUsername("  @@Racer_123  "), "Racer_123");
});

test("validates Telegram username length and characters", () => {
  assert.equal(isValidUsername("Racer_123"), true);
  assert.equal(isValidUsername("abc"), false);
  assert.equal(isValidUsername("bad-name"), false);
  assert.equal(isValidUsername("1start"), false);
});

test("parses unique names and caps batches", () => {
  const parsed = parseUsernames("@Alpha_1 alpha_1\nBeta_22, Gamma_333 Delta_444", 3);
  assert.deepEqual(parsed.usernames, ["Alpha_1", "Beta_22", "Gamma_333"]);
  assert.equal(parsed.truncated, true);
});

test("classifies Telegram's occupied and not-occupied errors", () => {
  assert.deepEqual(classifyTelegramError({ errorMessage: "USERNAME_NOT_OCCUPIED" }), { status: "free" });
  assert.deepEqual(classifyTelegramError(new Error("USERNAME_INVALID")), { status: "invalid" });
  assert.deepEqual(classifyTelegramError(new Error("FLOOD_WAIT_17")), { status: "rate_limited", retryAfter: 17 });
  assert.deepEqual(classifyTelegramError(new Error("temporary network error")), { status: "unknown" });
});

test("generates valid distinct candidate names", () => {
  const names = generateCandidates("Racer", 6);
  assert.equal(names.length, 6);
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, 6);
  assert.ok(names.every(isValidUsername));
});
