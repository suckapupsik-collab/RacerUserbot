import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_USERNAMES_PER_REQUEST,
  generateCandidates,
  isValidUsername,
  normalizeUsername,
  parseUsernames,
} from "../functions/_shared/username-utils.js";

test("normalizes @ prefixes and Telegram public links", () => {
  assert.equal(normalizeUsername("  @@Racer_123  "), "Racer_123");
  assert.equal(normalizeUsername("https://t.me/Racer_123/"), "Racer_123");
  assert.equal(normalizeUsername("https://telegram.me/Nova22"), "Nova22");
});

test("validates Telegram username length and allowed characters", () => {
  assert.equal(isValidUsername("Racer_123"), true);
  assert.equal(isValidUsername("Alpha1"), true);
  assert.equal(isValidUsername("abc"), false);
  assert.equal(isValidUsername("bad-name"), false);
  assert.equal(isValidUsername("1start"), false);
  assert.equal(isValidUsername("ends_"), false);
  assert.equal(isValidUsername("this_username_is_far_too_long_for_telegram"), false);
});

test("parses unique names and caps batches", () => {
  const parsed = parseUsernames("@Alpha_1 alpha_1\nhttps://t.me/Beta_22, Gamma_333 Delta_444", 3);
  assert.deepEqual(parsed.usernames, ["Alpha_1", "Beta_22", "Gamma_333"]);
  assert.equal(parsed.truncated, true);
});

test("parses up to the configured default batch size", () => {
  const parsed = parseUsernames(Array.from({ length: 14 }, (_, i) => "Racer" + (100 + i)).join("\n"));
  assert.equal(parsed.usernames.length, MAX_USERNAMES_PER_REQUEST);
  assert.equal(parsed.truncated, true);
});

test("generates valid distinct balanced candidates", () => {
  const names = generateCandidates("Racer", 8);
  assert.equal(names.length, 8);
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, 8);
  assert.ok(names.every(isValidUsername));
});

test("generates short candidates within 5 to 7 characters", () => {
  const names = generateCandidates("", 10, { mode: "short", minLength: 5, maxLength: 7 });
  assert.equal(names.length, 10);
  assert.ok(names.every((name) => name.length >= 5 && name.length <= 7 && isValidUsername(name)));
});

test("supports numbers and letters generation modes", () => {
  const numbers = generateCandidates("Racer", 6, { mode: "numbers", minLength: 5, maxLength: 12 });
  const letters = generateCandidates("Nova", 6, { mode: "letters", minLength: 5, maxLength: 12 });
  assert.equal(numbers.length, 6);
  assert.equal(letters.length, 6);
  assert.ok(numbers.every(isValidUsername));
  assert.ok(letters.every(isValidUsername));
});

test("short generation respects a minimum length above seven", () => {
  const names = generateCandidates("", 6, { mode: "short", minLength: 8, maxLength: 12 });
  assert.equal(names.length, 6);
  assert.ok(names.every((name) => name.length >= 8 && name.length <= 12 && isValidUsername(name)));
});

test("letter generation truncates long seeds to the selected maximum", () => {
  const names = generateCandidates("averylongusernamebase", 6, { mode: "letters", minLength: 5, maxLength: 12 });
  assert.equal(names.length, 6);
  assert.ok(names.every((name) => name.length >= 5 && name.length <= 12 && isValidUsername(name)));
});

test("automatic search candidate batches support up to twenty generated names", () => {
  const names = generateCandidates("Racer", 20, {
    mode: "balanced",
    minLength: 5,
    maxLength: 12,
  });
  assert.equal(names.length, 20);
  assert.equal(new Set(names.map((name) => name.toLowerCase())).size, 20);
  assert.ok(names.every((name) => name.length >= 5 && name.length <= 12 && isValidUsername(name)));
});

test("automatic search generation accepts an empty seed", () => {
  for (const mode of ["balanced", "short", "letters", "numbers", "words"]) {
    const names = generateCandidates("", 10, { mode, minLength: 5, maxLength: mode === "short" ? 7 : 12 });
    assert.equal(names.length, 10);
    assert.ok(names.every(isValidUsername));
  }
});
