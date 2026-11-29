import { isValidUsername, normalizeUsername } from "./username-utils.js";

const USER_AGENT = "RacerUserbot/2.0 username availability checker";
const TIMEOUT_MS = 5500;

function decodeHtml(value) {
  return String(value || "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

function stripTags(value) {
  return decodeHtml(String(value || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function matchText(html, regex) {
  const match = regex.exec(html);
  return match ? stripTags(match[1]) : "";
}

async function fetchPage(url, extraHeaders = {}) {
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": USER_AGENT,
        ...extraHeaders,
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const html = await response.text();
    return { ok: response.ok, status: response.status, url: response.url || url, html };
  } catch (error) {
    return { error: String(error?.message || error).slice(0, 120), status: 0, url };
  }
}

function inspectTelegramPage(page, username) {
  if (!page || page.error) return { state: "unknown", reason: "network_error" };

  const html = page.html || "";
  const docTitle = matchText(html, /<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const titleElement = matchText(
    html,
    /<div\b[^>]*class=["'][^"']*\btgme_page_title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
  );

  if (page.status === 404 || page.status === 410 || /Sorry, this page is unavailable/i.test(html)) {
    return { state: "no_profile", reason: "page_unavailable" };
  }

  if (titleElement) {
    return { state: "occupied", reason: "public_profile_or_channel", title: titleElement.slice(0, 100) };
  }

  if (docTitle.toLowerCase() === ("telegram: contact @" + username).toLowerCase()) {
    return { state: "no_profile", reason: "generic_contact_page" };
  }

  if (/Telegram:\s*Contact\s+@/i.test(docTitle) && !/tgme_page_title/.test(html)) {
    return { state: "no_profile", reason: "generic_contact_page" };
  }

  return { state: "unknown", reason: page.status ? "unrecognized_page" : "no_response" };
}

function inspectFragmentPage(page) {
  if (!page || page.error) return { state: "unknown", reason: "network_error" };

  const html = page.html || "";
  const finalUrl = page.url || "";
  const statusText = matchText(
    html,
    /<span\b[^>]*class=["'][^"']*tm-section-header-status[^"']*["'][^>]*>([\s\S]*?)<\/span>/i,
  );

  if (/Someone already claimed this username on Telegram/i.test(html) || /^Taken$/i.test(statusText)) {
    return { state: "claimed", reason: "fragment_says_taken" };
  }

  if (/On auction|For sale|Sold/i.test(statusText)) {
    return { state: "marketplace", reason: statusText.toLowerCase() };
  }

  const returnedToSearch = /fragment\.com\/(?:\?query=|$)/i.test(finalUrl);
  const searchResults = /js-search-results|tm-search-results|Search Results/i.test(html);
  if (page.ok && (returnedToSearch || searchResults)) {
    return { state: "no_listing", reason: "no_fragment_listing" };
  }

  if (page.status === 404) {
    return { state: "no_listing", reason: "no_fragment_detail" };
  }

  return { state: "unknown", reason: "unrecognized_fragment_page" };
}

async function inspectBotApi(env, username) {
  if (!env?.TG_BOT_TOKEN) return { state: "skipped", reason: "bot_token_not_configured" };

  try {
    const url = "https://api.telegram.org/bot" + env.TG_BOT_TOKEN +
      "/getChat?chat_id=" + encodeURIComponent("@" + username);
    const response = await fetch(url, {
      method: "GET",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
    const body = await response.json().catch(() => ({}));

    if (response.ok && body.ok && body.result) {
      return {
        state: "occupied",
        reason: "bot_api_resolved_public_chat",
        chatType: body.result.type || "chat",
      };
    }

    return { state: "inconclusive", reason: "getChat_did_not_resolve" };
  } catch {
    return { state: "unknown", reason: "bot_api_network_error" };
  }
}

export async function checkUsername(input, env = {}) {
  const username = normalizeUsername(input);
  if (!isValidUsername(username)) {
    return {
      username,
      status: "invalid",
      confidence: "none",
      message: "Неверный формат: 5–32 символа, имя начинается с буквы и заканчивается буквой или цифрой.",
      checks: {},
    };
  }

  const encoded = encodeURIComponent(username);
  const [telegramPage, telegramMirror, channelPreview, fragmentPage, botApi] = await Promise.all([
    fetchPage("https://t.me/" + encoded),
    fetchPage("https://telegram.me/" + encoded),
    fetchPage("https://t.me/s/" + encoded),
    fetchPage("https://fragment.com/username/" + encoded, {
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
      referer: "https://fragment.com/",
    }),
    inspectBotApi(env, username),
  ]);

  const telegram = inspectTelegramPage(telegramPage, username);
  const mirror = inspectTelegramPage(telegramMirror, username);
  const preview = inspectTelegramPage(channelPreview, username);
  const fragment = inspectFragmentPage(fragmentPage);

  const checks = {
    telegram: telegram.state,
    telegramMirror: mirror.state,
    channelPreview: preview.state,
    fragment: fragment.state,
    fragmentReason: fragment.reason,
    botApi: botApi.state,
  };

  if (telegram.state === "occupied" || mirror.state === "occupied" ||
      preview.state === "occupied" || botApi.state === "occupied") {
    return {
      username,
      status: "occupied",
      confidence: "high",
      message: "Telegram вернул публичный профиль, канал, группу или бота с этим именем.",
      checks,
    };
  }

  if (fragment.state === "claimed") {
    return {
      username,
      status: "occupied",
      confidence: "high",
      message: "Fragment подтверждает, что имя уже занято в Telegram.",
      checks,
    };
  }

  if (fragment.state === "marketplace") {
    return {
      username,
      status: "collectible",
      confidence: "high",
      message: "Имя обнаружено на Fragment: оно продаётся, выставлено на аукцион или уже продано.",
      checks,
    };
  }

  const bothTelegramPagesUnresolved =
    telegram.state === "no_profile" && mirror.state === "no_profile";
  const fragmentChecked = fragment.state === "no_listing";
  const channelNotFound = preview.state === "no_profile" || preview.state === "unknown";

  if (bothTelegramPagesUnresolved && fragmentChecked && channelNotFound &&
      botApi.state !== "occupied") {
    if (username.length <= 6) {
      return {
        username,
        status: "unknown",
        confidence: "low",
        message: "Публичная страница не найдена, но короткие имена могут быть зарезервированы или относиться к коллекционным. Свободу подтвердить нельзя.",
        checks,
      };
    }

    return {
      username,
      status: "available",
      confidence: "medium",
      message: "В двух адресах Telegram не найден публичный профиль, Fragment не показывает лот. Это вероятный свободный кандидат, но окончательно проверить можно только в настройках Telegram.",
      checks,
    };
  }

  return {
    username,
    status: "unknown",
    confidence: "low",
    message: "Источники не дали однозначного результата. Имя не помечено свободным — попробуй проверить позже.",
    checks,
  };
}
