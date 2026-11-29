import { searchUsernames } from "../_shared/username-search.js";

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

export async function onRequestGet() {
  return json({
    ok: true,
    service: "RacerUserbot automatic Telegram username finder",
    method: "POST",
    example: {
      seed: "racer",
      mode: "balanced",
      minLength: 5,
      maxLength: 12,
      maxCandidates: 15,
    },
  });
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Expected a JSON body with search options." }, 400);
  }

  try {
    const result = await searchUsernames(env, body || {});
    return json({ ok: true, ...result });
  } catch (error) {
    return json({ error: String(error?.message || "Search failed.") }, 400);
  }
}
