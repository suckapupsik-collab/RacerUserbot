import { TelegramClient } from "teleproto";
import { StringSession } from "teleproto/sessions";
import {
  MAX_USERNAMES_PER_REQUEST,
  classifyTelegramError,
  generateCandidates,
  isValidUsername,
  parseUsernames,
} from "../_shared/username-utils.js";

const START_KEYBOARD = {
  inline_keyboard: [
    [{ text: "🔎 Проверить username", callback_data: "check_prompt" }],
    [{ text: "🎲 Найти свободные", callback_data: "generate" }],
    [{ text: "ℹ️ Помощь", callback_data: "help" }],
  ],
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

async function botApi(env, method, payload) {
  const response = await fetch(`https://api.telegram.org/bot${env.TG_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.ok) {
    throw new Error(`Telegram Bot API ${method} failed (${response.status})`);
  }
  return body.result;
}

async function sendMessage(env, chatId, text, replyMarkup) {
  return botApi(env, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

function isConfigured(env) {
  return Boolean(
    env.TG_BOT_TOKEN &&
    Number.isInteger(Number(env.TG_API_ID)) && Number(env.TG_API_ID) > 0 &&
    env.TG_API_HASH &&
    env.TG_WEBHOOK_SECRET
  );
}

function resultLine(item) {
  const username = `@${escapeHtml(item.username)}`;
  switch (item.status) {
    case "free":
      return `🟢 <b>Возможно свободен:</b> ${username}`;
    case "occupied":
      return `🔴 <b>Занят:</b> ${username}`;
    case "collectible":
      return `🟣 <b>Коллекционный / Fragment:</b> ${username}`;
    case "invalid":
      return `⚠️ <b>Некорректный:</b> ${username}`;
    case "rate_limited":
      return `⏳ <b>Лимит Telegram:</b> ${username}`;
    default:
      return `⚪ <b>Не удалось подтвердить:</b> ${username}`;
  }
}

async function checkBatch(env, usernames) {
  const results = [];
  let client;
  let stoppedByLimit = false;

  try {
    client = new TelegramClient(
      new StringSession(""),
      Number(env.TG_API_ID),
      env.TG_API_HASH,
      { connectionRetries: 1 },
    );
    await client.start({ botAuthToken: env.TG_BOT_TOKEN });

    for (const username of usernames) {
      if (!isValidUsername(username)) {
        results.push({ username, status: "invalid" });
        continue;
      }

      try {
        await client.api.contacts.resolveUsername({ username });
        results.push({ username, status: "occupied" });
      } catch (error) {
        const classified = classifyTelegramError(error);
        results.push({ username, ...classified });
        if (classified.status === "rate_limited") {
          stoppedByLimit = true;
          break;
        }
      }
    }
  } catch (error) {
    console.error("Username check connection failed:", String(error?.message || error).slice(0, 180));
    return usernames.map((username) => ({ username, status: "unknown" }));
  } finally {
    if (client) {
      try { await client.disconnect(); } catch { /* socket may already be closed */ }
    }
  }

  if (stoppedByLimit) {
    const completed = new Set(results.map((item) => item.username.toLowerCase()));
    for (const username of usernames) {
      if (!completed.has(username.toLowerCase())) results.push({ username, status: "unknown" });
    }
  }
  return results;
}

async function sendCheckResults(env, chatId, usernames, wasTruncated = false) {
  const results = await checkBatch(env, usernames);
  const freeCount = results.filter((item) => item.status === "free").length;
  const occupiedCount = results.filter((item) => item.status === "occupied").length;
  const lines = results.map(resultLine);
  let message = `🔍 <b>Результаты проверки</b>\nСвободных: ${freeCount} · занятых: ${occupiedCount}\n\n${lines.join("\n")}`;

  if (wasTruncated) message += `\n\n⚠️ Проверены только первые ${MAX_USERNAMES_PER_REQUEST} имён.`;
  if (results.some((item) => item.status === "rate_limited")) {
    const wait = results.find((item) => item.retryAfter)?.retryAfter;
    message += `\n\nTelegram включил ограничение запросов${wait ? ` — повтори через ${wait} сек.` : ". Попробуй позже."}`;
  }

  message += "\n\n<i>«Возможно свободен» означает, что Telegram не нашёл владельца при этой проверке. Это не гарантия регистрации: статус может измениться, а отдельные имена могут иметь ограничения.</i>";
  await sendMessage(env, chatId, message, START_KEYBOARD);
}

async function processMessage(env, message) {
  const chatId = message?.chat?.id;
  const text = String(message?.text || "").trim();
  if (!chatId || !text) return;

  const [command, ...args] = text.split(/\s+/);
  const normalizedCommand = command.split("@")[0].toLowerCase();

  if (normalizedCommand === "/start") {
    await sendMessage(
      env,
      chatId,
      "Привет! Я <b>RacerUserbot</b> — ищу свободные Telegram username.\n\n" +
      "Отправь список имён, используй /check или нажми «Найти свободные», чтобы сгенерировать варианты.",
      START_KEYBOARD,
    );
    return;
  }

  if (normalizedCommand === "/help") {
    await sendMessage(
      env,
      chatId,
      "<b>Команды</b>\n/check name1 name2 — проверить список\n/generate [слово] — сгенерировать и проверить варианты\n\n" +
      `За один запрос проверяется до ${MAX_USERNAMES_PER_REQUEST} имён. Можно также отправить имена через пробел или с новой строки.`,
      START_KEYBOARD,
    );
    return;
  }

  if (normalizedCommand === "/generate" || normalizedCommand === "/search") {
    const seed = args[0] || "";
    const generated = generateCandidates(seed, 6);
    await sendMessage(env, chatId, `🎲 Сгенерировал ${generated.length} вариантов. Проверяю…`);
    await sendCheckResults(env, chatId, generated);
    return;
  }

  if (normalizedCommand === "/check") {
    const parsed = parseUsernames(args.join(" "));
    if (!parsed.usernames.length) {
      await sendMessage(env, chatId, "Отправь /check @username или список имён через пробел / с новой строки.", START_KEYBOARD);
      return;
    }
    await sendMessage(env, chatId, `Проверяю ${parsed.usernames.length} имён…`);
    await sendCheckResults(env, chatId, parsed.usernames, parsed.truncated);
    return;
  }

  const parsed = parseUsernames(text);
  if (!parsed.usernames.length) {
    await sendMessage(env, chatId, "Не нашёл username. Отправь /help, чтобы посмотреть команды.", START_KEYBOARD);
    return;
  }
  await sendMessage(env, chatId, `Проверяю ${parsed.usernames.length} имён…`);
  await sendCheckResults(env, chatId, parsed.usernames, parsed.truncated);
}

async function processCallback(env, callback) {
  const chatId = callback?.message?.chat?.id;
  if (!chatId) return;
  await botApi(env, "answerCallbackQuery", { callback_query_id: callback.id });

  if (callback.data === "check_prompt") {
    await sendMessage(env, chatId, "Отправь один username или список (каждый с новой строки). Максимум 10 за запрос.");
    return;
  }
  if (callback.data === "generate") {
    const generated = generateCandidates("", 6);
    await sendMessage(env, chatId, `🎲 Сгенерировал ${generated.length} вариантов. Проверяю…`);
    await sendCheckResults(env, chatId, generated);
    return;
  }
  if (callback.data === "help") {
    await sendMessage(env, chatId, "Команды: /check username1 username2 · /generate [слово]. Можно прислать список username обычным сообщением.", START_KEYBOARD);
  }
}

async function handleUpdate(update, env) {
  if (update?.callback_query) {
    await processCallback(env, update.callback_query);
  } else if (update?.message) {
    await processMessage(env, update.message);
  }
}

export async function onRequestGet({ env }) {
  return Response.json({
    ok: true,
    service: "RacerUserbot Telegram username bot",
    configured: isConfigured(env),
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!isConfigured(env)) {
    return new Response("Bot secrets are not configured", { status: 503 });
  }
  const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (!suppliedSecret || suppliedSecret !== env.TG_WEBHOOK_SECRET) {
    return new Response("Forbidden", { status: 403 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("Bad Request", { status: 400 });
  }

  const task = handleUpdate(update, env).catch((error) => {
    console.error("Telegram update processing failed:", String(error?.message || error).slice(0, 180));
  });

  if (typeof context.waitUntil === "function") {
    context.waitUntil(task);
  } else {
    await task;
  }
  return new Response("OK");
}
