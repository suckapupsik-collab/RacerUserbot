export const MAX_USERNAMES_PER_REQUEST = 10;
export const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;

export function normalizeUsername(value) {
  return String(value ?? "").trim().replace(/^@+/, "");
}

export function isValidUsername(value) {
  return USERNAME_PATTERN.test(normalizeUsername(value));
}

export function parseUsernames(value, limit = MAX_USERNAMES_PER_REQUEST) {
  const seen = new Set();
  const values = String(value ?? "").split(/[\s,;]+/).map(normalizeUsername).filter(Boolean);
  const result = [];
  let truncated = false;

  for (const username of values) {
    const key = username.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (result.length >= limit) {
      truncated = true;
      continue;
    }
    result.push(username);
  }

  return { usernames: result, truncated };
}

export function classifyTelegramError(error) {
  const message = [
    error?.errorMessage,
    error?.message,
    error?.type,
    error?.code,
    error?.constructor?.name,
  ].filter(Boolean).join(" ").toUpperCase();

  if (message.includes("USERNAME_NOT_OCCUPIED")) {
    return { status: "free" };
  }
  if (message.includes("USERNAME_INVALID")) {
    return { status: "invalid" };
  }
  if (message.includes("USERNAME_PURCHASE_AVAILABLE")) {
    return { status: "collectible" };
  }

  const floodWait = message.match(/FLOOD_WAIT[_\s:]*(\d+)/);
  if (floodWait) {
    return { status: "rate_limited", retryAfter: Number(floodWait[1]) };
  }
  if (message.includes("FLOOD_PREMIUM_WAIT") || message.includes("FLOOD_WAIT")) {
    return { status: "rate_limited", retryAfter: null };
  }

  return { status: "unknown" };
}

export function generateCandidates(seed = "", limit = 6) {
  const cleanedSeed = normalizeUsername(seed)
    .replace(/[^A-Za-z0-9_]/g, "")
    .replace(/^[^A-Za-z]+/, "")
    .slice(0, 24);
  const roots = cleanedSeed.length >= 3
    ? [cleanedSeed]
    : ["nova", "racer", "zen", "flame", "fox", "milo", "vortex", "pixel", "luna", "wave"];

  const candidates = new Set();
  let attempts = 0;
  while (candidates.size < limit && attempts < limit * 30) {
    attempts += 1;
    const root = roots[Math.floor(Math.random() * roots.length)];
    const suffix = String(Math.floor(10 + Math.random() * 9900));
    const candidate = `${root}${suffix}`;
    if (isValidUsername(candidate)) candidates.add(candidate);
  }

  return [...candidates];
}
