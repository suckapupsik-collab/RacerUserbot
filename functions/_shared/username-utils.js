export const MAX_USERNAMES_PER_REQUEST = 10;
export const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]$/;

export function normalizeUsername(value) {
  return String(value ?? "")
    .trim()
    .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i, "")
    .replace(/^@+/, "")
    .replace(/\/$/, "");
}

export function isValidUsername(value) {
  return USERNAME_PATTERN.test(normalizeUsername(value));
}

export function parseUsernames(value, limit = MAX_USERNAMES_PER_REQUEST) {
  const seen = new Set();
  const values = String(value ?? "")
    .split(/[\s,;]+/)
    .map(normalizeUsername)
    .filter(Boolean);
  const usernames = [];
  let truncated = false;

  for (const username of values) {
    const key = username.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (usernames.length >= limit) {
      truncated = true;
      continue;
    }
    usernames.push(username);
  }

  return { usernames, truncated };
}

function randomInt(max) {
  return Math.floor(Math.random() * max);
}

function randomString(chars, length) {
  let value = "";
  for (let i = 0; i < length; i += 1) value += chars[randomInt(chars.length)];
  return value;
}

export function generateCandidates(seed = "", limit = 10, options = {}) {
  const cleanedSeed = normalizeUsername(seed)
    .replace(/[^A-Za-z0-9_]/g, "")
    .replace(/^[^A-Za-z]+/, "")
    .replace(/_+$/g, "")
    .slice(0, 24);

  const minLength = Math.max(5, Math.min(32, Number(options.minLength) || 5));
  const maxLength = Math.max(minLength, Math.min(32, Number(options.maxLength) || 12));
  const mode = options.mode || "balanced";
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const lettersAndDigits = letters + "0123456789";
  const stems = cleanedSeed.length >= 3
    ? [cleanedSeed.toLowerCase()]
    : ["nova", "racer", "zen", "flame", "fox", "milo", "vortex", "pixel", "luna", "wave", "astro", "nex"];

  const candidates = new Set();
  let attempts = 0;
  const target = Math.max(1, Math.min(30, Number(limit) || 10));

  while (candidates.size < target && attempts < target * 80) {
    attempts += 1;
    const root = stems[randomInt(stems.length)];
    let candidate = "";

    if (mode === "short") {
      const low = Math.max(5, Math.min(minLength, maxLength));
      const high = Math.max(low, Math.min(7, maxLength));
      const length = low + randomInt(Math.max(1, high - low + 1));
      candidate = randomString(letters, 1) + randomString(lettersAndDigits, length - 1);
    } else if (mode === "numbers") {
      const room = Math.max(2, maxLength - root.length);
      const suffixLength = Math.max(2, Math.min(room, 2 + randomInt(Math.max(1, room - 1))));
      candidate = root.slice(0, maxLength - suffixLength) + randomString("0123456789", suffixLength);
    } else if (mode === "letters") {
      const room = Math.max(1, maxLength - root.length);
      const suffixLength = Math.max(1, Math.min(room, randomInt(room) + 1));
      candidate = root.slice(0, maxLength - suffixLength) + randomString(letters, suffixLength);
    } else {
      const room = Math.max(2, maxLength - root.length);
      const suffixLength = Math.max(2, Math.min(room, 2 + randomInt(Math.max(1, room - 1))));
      const suffix = mode === "words"
        ? randomString(letters, suffixLength)
        : randomString(lettersAndDigits, suffixLength);
      candidate = root.slice(0, maxLength - suffixLength) + suffix;
    }

    if (candidate.length >= minLength && candidate.length <= maxLength && isValidUsername(candidate)) {
      candidates.add(candidate);
    }
  }

  return [...candidates];
}
