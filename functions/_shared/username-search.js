import { checkUsername } from "./username-checker.js";
import { generateCandidates } from "./username-utils.js";

const MAX_SCAN = 20;
const BATCH_SIZE = 5;
const VALID_MODES = new Set(["balanced", "short", "letters", "numbers", "words"]);

function boundedInteger(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(number)));
}

export async function searchUsernames(env = {}, input = {}) {
  const mode = VALID_MODES.has(input.mode) ? input.mode : "balanced";
  const minLength = boundedInteger(input.minLength, 5, 5, 32);
  const maxLength = boundedInteger(input.maxLength, 12, 5, 32);
  if (maxLength < minLength) {
    throw new Error("Максимальная длина должна быть не меньше минимальной.");
  }

  const maxCandidates = boundedInteger(input.maxCandidates, 15, 5, MAX_SCAN);
  const seed = String(input.seed || "").trim().slice(0, 80);
  const candidates = generateCandidates(seed, maxCandidates, {
    mode,
    minLength,
    maxLength,
  });

  if (!candidates.length) {
    throw new Error("Не получилось сгенерировать username с такими параметрами. Измени слово или длину.");
  }

  const checked = [];
  for (let index = 0; index < candidates.length; index += BATCH_SIZE) {
    const batch = candidates.slice(index, index + BATCH_SIZE);
    checked.push(...await Promise.all(batch.map((username) => checkUsername(username, env))));
  }

  const priority = { available: 0, collectible: 1, unknown: 2, occupied: 3, invalid: 4 };
  checked.sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9));

  const summary = checked.reduce((counts, item) => {
    counts[item.status] = (counts[item.status] || 0) + 1;
    return counts;
  }, { available: 0, occupied: 0, collectible: 0, unknown: 0, invalid: 0 });

  return {
    mode,
    seed: seed || null,
    candidatesScanned: candidates.length,
    results: checked,
    summary,
  };
}
