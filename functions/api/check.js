import { checkUsername } from "../_shared/username-checker.js";
import { MAX_USERNAMES_PER_REQUEST, parseUsernames } from "../_shared/username-utils.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

async function runChecks(usernames, env) {
  const results = [];
  for (let index = 0; index < usernames.length; index += 5) {
    const batch = usernames.slice(index, index + 5);
    results.push(...await Promise.all(batch.map((username) => checkUsername(username, env))));
  }
  return results;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const raw = url.searchParams.get("usernames") || url.searchParams.get("username") || "";
  const parsed = parseUsernames(raw, MAX_USERNAMES_PER_REQUEST);
  if (!parsed.usernames.length) {
    return json({
      ok: true,
      service: "RacerUserbot multi-source username checker",
      message: "Pass username=NAME or usernames=NAME1,NAME2.",
      maxPerRequest: MAX_USERNAMES_PER_REQUEST,
    });
  }

  const results = await runChecks(parsed.usernames, env);
  if (results.length === 1) {
    return json({ ...results[0], truncated: parsed.truncated });
  }

  return json({
    results,
    truncated: parsed.truncated,
    summary: summarize(results),
  });
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Expected JSON body with a usernames array." }, 400);
  }

  const raw = Array.isArray(body?.usernames) ? body.usernames.join("\n") : String(body?.usernames || "");
  const parsed = parseUsernames(raw, MAX_USERNAMES_PER_REQUEST);
  if (!parsed.usernames.length) {
    return json({ error: "Enter at least one valid username." }, 400);
  }

  const results = await runChecks(parsed.usernames, env);
  return json({
    results,
    truncated: parsed.truncated,
    summary: summarize(results),
  });
}

function summarize(results) {
  return results.reduce((summary, item) => {
    summary[item.status] = (summary[item.status] || 0) + 1;
    return summary;
  }, { available: 0, occupied: 0, collectible: 0, unknown: 0, invalid: 0 });
}
