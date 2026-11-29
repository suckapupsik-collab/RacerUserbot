import { searchUsernames } from "../_shared/username-search.js";

const MINI_APP_URL = "https://raceruserbot.pages.dev/";
const START_KEYBOARD = {
  inline_keyboard: [
    [{ text: "🔎 Автопоиск username", callback_data: "find|balanced" }],
    [
      { text: "⚡ Короткие", callback_data: "find|short" },
      { text: "🔢 С цифрами", callback_data: "find|numbers" },
    ],
    [{ text: "📱 Открыть Mini App", web_app: { url: MINI_APP_URL } }],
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
      return "🟢 <b>Возможно свободен:</b> " + username;
    case "occupied":
      return "🔴 <b>Занят:</b> " + username;
    case "collectible":
      return "🟣 <b>Коллекционный:</b> " + username;
    default:
      return "⚪ <b>Нужно перепроверить:</b> " + username;
  }
}

async function runSearch(env, chatId, seed = "", mode = "balanced") {
  await sendMessage(
    env,
    chatId,
    "🔎 <b>Запускаю автопоиск</b>\nСам подбираю варианты и сверяю их с Telegram и Fragment. Это может занять несколько секунд…",
  );

  const data = await searchUsernames(env, {
    seed,
    mode,
    minLength: 5,
    maxLength: mode === "short" ? 7 : 12,
    maxCandidates: 15,
  });

  const available = data.results.filter((item) => item.status === "available");
  const display = available.length
    ? available
    : data.results.filter((item) => item.status !== "occupied").slice(0, 7);
  const lines = display.length
    ? display.map(resultLine).join("\n")
    : data.results.slice(0, 7).map(resultLine).join("\n");

  let message = "🎯 <b>Автопоиск завершён</b>\n" +
    "Проверено кандидатов: <b>" + data.candidatesScanned + "</b>\n" +
    "Возможно свободны: <b>" + data.summary.available + "</b> · заняты: <b>" +
    data.summary.occupied + "</b> · неизвестно: <b>" + data.summary.unknown + "</b>";

  if (available.length) {
    message += "\n\n" + lines;
  } else {
    message += "\n\nПока не найдено кандидатов со статусом «возможно свободен». Вот варианты, которые стоит перепроверить:\n" + lines;
  }

  message += "\n\n<i>Это автоматический поиск по сгенерированным вариантам. «Возможно свободен» не является гарантией регистрации: Telegram может резервировать имена.</i>";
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
      "Привет! Я <b>RacerUserbot</b>. Я сам подбираю Telegram username и проверяю кандидатов — готовый список имён вводить не нужно.\n\nНажми «Автопоиск username» для случайного поиска. Можно также отправить слово-основу, например <code>racer</code>, или использовать <code>/search racer</code>.",
      START_KEYBOARD,
    );
    return;
  }

  if (normalizedCommand === "/help") {
    await sendMessage(
      env,
      chatId,
      "<b>Автоматический поиск username</b>\n" +
        "/search — найти случайные варианты\n" +
        "/search racer — подобрать имена на основе слова racer\n" +
        "/short — искать короткие 5–7 символьные варианты\n" +
        "/help — помощь\n\n" +
        "Можно отправить обычное слово — я использую его как основу для генерации, а не проверяю его как готовый username. Mini App открывается кнопкой ниже.",
      START_KEYBOARD,
    );
    return;
  }

  if (normalizedCommand === "/short") {
    await runSearch(env, chatId, args.join(" "), "short");
    return;
  }

  if (normalizedCommand === "/search" || normalizedCommand === "/find" || normalizedCommand === "/generate") {
    await runSearch(env, chatId, args.join(" "), "balanced");
    return;
  }

  if (text.startsWith("/")) {
    await sendMessage(env, chatId, "Неизвестная команда. Используй /search [слово], /short или кнопку автопоиска.", START_KEYBOARD);
    return;
  }

  // Plain text is an optional generation seed, never a list of usernames to check.
  await runSearch(env, chatId, text.slice(0, 80), "balanced");
}

async function processCallback(env, callback) {
  const chatId = callback?.message?.chat?.id;
  if (!chatId) return;

  await botApi(env, "answerCallbackQuery", { callback_query_id: callback.id });
  if (callback.data === "help") {
    await sendMessage(env, chatId, "Нажми «Автопоиск username». Бот сам сгенерирует имена и проверит их. Чтобы задать основу, отправь слово или команду /search racer.", START_KEYBOARD);
    return;
  }

  if (callback.data?.startsWith("find|")) {
    const mode = callback.data.split("|")[1];
    await runSearch(env, chatId, "", mode);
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
    service: "RacerUserbot automatic Telegram username search bot",
    configured: isConfigured(env),
    checker: ["t.me", "telegram.me", "t.me/s", "Fragment", "Bot API getChat (when bot token exists)"],
    requiresMtproto: false,
    miniApp: MINI_APP_URL,
    mode: "automatic_candidate_generation_and_check",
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
