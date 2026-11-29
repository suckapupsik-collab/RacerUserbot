import { checkUsername } from "../_shared/username-checker.js";
import {
  MAX_USERNAMES_PER_REQUEST,
  generateCandidates,
  parseUsernames,
} from "../_shared/username-utils.js";

const START_KEYBOARD = {
  inline_keyboard: [
    [{ text: "🔎 Проверить username", callback_data: "check_prompt" }],
    [{ text: "🎯 Найти свободные", callback_data: "generate" }],
    [{ text: "ℹ️ Помощь", callback_data: "help" }],
  ],
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

async function botApi(env, method, payload) {
  const response = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/" + method, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.ok) {
    throw new Error("Telegram Bot API " + method + " failed (" + response.status + ")");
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
  return Boolean(env?.TG_BOT_TOKEN);
}

function resultLine(item) {
  const username = "@" + escapeHtml(item.username);
  switch (item.status) {
    case "available":
      return "🟢 <b>Вероятно свободен:</b> " + username;
    case "occupied":
      return "🔴 <b>Занят:</b> " + username;
    case "collectible":
      return "🟣 <b>Fragment / коллекционный:</b> " + username;
    case "invalid":
      return "⚠️ <b>Некорректный:</b> " + username;
    default:
      return "⚪ <b>Нужно перепроверить:</b> " + username;
  }
}

async function checkBatch(env, usernames) {
  const results = [];
  for (let index = 0; index < usernames.length; index += 5) {
    const batch = usernames.slice(index, index + 5);
    results.push(...await Promise.all(batch.map((username) => checkUsername(username, env))));
  }
  return results;
}

async function sendCheckResults(env, chatId, usernames, wasTruncated = false) {
  const results = await checkBatch(env, usernames);
  const availableCount = results.filter((item) => item.status === "available").length;
  const occupiedCount = results.filter((item) => item.status === "occupied" || item.status === "collectible").length;
  const lines = results.map(resultLine);
  let message = "🔍 <b>Результаты проверки</b>\n" +
    "Вероятно свободных: " + availableCount + " · занятых: " + occupiedCount +
    "\n\n" + lines.join("\n");

  if (wasTruncated) {
    message += "\n\n⚠️ Проверены только первые " + MAX_USERNAMES_PER_REQUEST + " имён.";
  }

  message += "\n\n<i>Проверяются публичные страницы Telegram, зеркало telegram.me, предпросмотр каналов и Fragment. " +
    "Если настроен токен бота, добавляется getChat для публичных групп/каналов. Это предварительная проверка, а не гарантия регистрации.</i>";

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
      "Привет! Я <b>RacerUserbot</b> — поиск редких Telegram username.\n\n" +
        "Отправь список имён, используй /check или нажми «Найти свободные», чтобы сгенерировать и проверить варианты.",
      START_KEYBOARD,
    );
    return;
  }

  if (normalizedCommand === "/help") {
    await sendMessage(
      env,
      chatId,
      "<b>Команды</b>\n" +
        "/check name1 name2 — проверить список\n" +
        "/generate [слово] — сгенерировать и проверить варианты\n\n" +
        "Можно отправить имена обычным сообщением, разделяя пробелами, запятыми или новыми строками. " +
        "За один запрос проверяется до " + MAX_USERNAMES_PER_REQUEST + " имён.",
      START_KEYBOARD,
    );
    return;
  }

  if (normalizedCommand === "/generate" || normalizedCommand === "/search" || normalizedCommand === "/find") {
    const seed = args[0] || "";
    const generated = generateCandidates(seed, MAX_USERNAMES_PER_REQUEST);
    if (!generated.length) {
      await sendMessage(env, chatId, "Не получилось создать подходящие варианты. Попробуй другое слово.", START_KEYBOARD);
      return;
    }
    await sendMessage(env, chatId, "🎯 Создал " + generated.length + " вариантов. Проверяю несколько источников…");
    await sendCheckResults(env, chatId, generated);
    return;
  }

  if (normalizedCommand === "/check") {
    const parsed = parseUsernames(args.join(" "));
    if (!parsed.usernames.length) {
      await sendMessage(env, chatId, "Отправь /check @username или список имён через пробел / с новой строки.", START_KEYBOARD);
      return;
    }
    await sendMessage(env, chatId, "Проверяю " + parsed.usernames.length + " имён…");
    await sendCheckResults(env, chatId, parsed.usernames, parsed.truncated);
    return;
  }

  const parsed = parseUsernames(text);
  if (!parsed.usernames.length) {
    await sendMessage(env, chatId, "Не нашёл username. Отправь /help, чтобы посмотреть команды.", START_KEYBOARD);
    return;
  }
  await sendMessage(env, chatId, "Проверяю " + parsed.usernames.length + " имён…");
  await sendCheckResults(env, chatId, parsed.usernames, parsed.truncated);
}

async function processCallback(env, callback) {
  const chatId = callback?.message?.chat?.id;
  if (!chatId) return;
  await botApi(env, "answerCallbackQuery", { callback_query_id: callback.id });

  if (callback.data === "check_prompt") {
    await sendMessage(env, chatId, "Отправь один username или список (каждый с новой строки). Максимум " + MAX_USERNAMES_PER_REQUEST + " за запрос.");
    return;
  }
  if (callback.data === "generate") {
    const generated = generateCandidates("", MAX_USERNAMES_PER_REQUEST);
    await sendMessage(env, chatId, "🎯 Создал варианты. Проверяю…");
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

async function expectedWebhookSecret(env) {
  const bytes = new TextEncoder().encode(env.TG_BOT_TOKEN);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function onRequestGet({ env }) {
  return Response.json({
    ok: true,
    service: "RacerUserbot Telegram username search bot",
    configured: isConfigured(env),
    checker: ["t.me", "telegram.me", "t.me/s", "Fragment", "Bot API getChat (when bot token exists)"],
    requiresMtproto: false,
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!isConfigured(env)) {
    return new Response("Set only TG_BOT_TOKEN in Cloudflare Secrets to activate the Telegram bot.", { status: 503 });
  }

  const suppliedSecret = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  const expectedSecret = await expectedWebhookSecret(env);
  if (!safeEqual(suppliedSecret, expectedSecret)) {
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
