(() => {
  const supabaseUrl = "https://sbmjexbqvxaxnlwgivnn.supabase.co";
  const supabaseKey = "sb_publishable_14jWngiP_uCXHZBt50bfqA_ymwXPf-z";
  const sb = window.supabase?.createClient(supabaseUrl, supabaseKey) || null;
  let user = null;
  let profile = null;
  let lastResults = [];
  let activeMode = "check";

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);

  if (window.Telegram?.WebApp) {
    try {
      window.Telegram.WebApp.ready();
      window.Telegram.WebApp.expand();
    } catch { /* Mini App API is optional in a browser preview. */ }
  }

  function toast(message, error = false) {
    const node = $("toast");
    if (!node) return;
    node.textContent = message;
    node.className = "toast show" + (error ? " error" : "");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { node.className = "toast"; }, 4500);
  }

  function setButton(button, busy, busyText, idleText) {
    if (!button) return;
    button.disabled = busy;
    button.textContent = busy ? busyText : idleText;
  }

  function normalizeName(value) {
    return String(value || "")
      .trim()
      .replace(/^https?:\/\/(?:www\.)?(?:t\.me|telegram\.me)\//i, "")
      .replace(/^@+/, "")
      .replace(/\/$/, "");
  }

  function parseNames(value) {
    const seen = new Set();
    return String(value || "")
      .split(/[\s,;]+/)
      .map(normalizeName)
      .filter((name) => {
        if (!name) return false;
        const key = name.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  function randomInt(max) {
    return Math.floor(Math.random() * max);
  }

  function randomString(chars, length) {
    let value = "";
    for (let i = 0; i < length; i += 1) value += chars[randomInt(chars.length)];
    return value;
  }

  function generateNames(seed, count, mode, minLength, maxLength) {
    const cleanedSeed = normalizeName(seed)
      .replace(/[^A-Za-z0-9_]/g, "")
      .replace(/^[^A-Za-z]+/, "")
      .replace(/_+$/g, "")
      .slice(0, 24)
      .toLowerCase();
    const stems = cleanedSeed.length >= 3
      ? [cleanedSeed]
      : ["nova", "racer", "zen", "flame", "fox", "milo", "vortex", "pixel", "luna", "wave", "astro", "nex"];
    const letters = "abcdefghijklmnopqrstuvwxyz";
    const alphaNumeric = letters + "0123456789";
    const output = new Set();
    let attempts = 0;

    while (output.size < count && attempts < count * 100) {
      attempts += 1;
      const root = stems[randomInt(stems.length)];
      const room = Math.max(1, maxLength - root.length);
      let candidate = "";

      if (mode === "short") {
        const low = Math.max(5, Math.min(minLength, maxLength));
        const high = Math.max(low, Math.min(7, maxLength));
        const length = low + randomInt(Math.max(1, high - low + 1));
        candidate = randomString(letters, 1) + randomString(alphaNumeric, length - 1);
      } else if (mode === "numbers") {
        const suffixLength = Math.max(2, Math.min(room, 2 + randomInt(Math.max(1, room - 1))));
        candidate = root.slice(0, maxLength - suffixLength) + randomString("0123456789", suffixLength);
      } else if (mode === "letters") {
        const suffixLength = Math.max(1, randomInt(room) + 1);
        candidate = root.slice(0, maxLength - suffixLength) + randomString(letters, suffixLength);
      } else {
        const suffixLength = Math.max(2, Math.min(room, 2 + randomInt(Math.max(1, room - 1))));
        const suffix = randomString(mode === "words" ? letters : alphaNumeric, suffixLength);
        candidate = root.slice(0, maxLength - suffixLength) + suffix;
      }

      if (
        candidate.length >= minLength &&
        candidate.length <= maxLength &&
        /^[A-Za-z][A-Za-z0-9_]{3,30}[A-Za-z0-9]$/.test(candidate)
      ) output.add(candidate);
    }
    return [...output];
  }

  async function login() {
    if (!sb) return toast("Авторизация пока недоступна.", true);
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: location.origin + location.pathname },
    });
    if (error) toast("Google OAuth: " + error.message, true);
  }

  function render() {
    const signedIn = !!user;
    $("login-top").hidden = signedIn;
    $("login-google").hidden = signedIn;
    $("logout").hidden = !signedIn;
    $("account-actions").hidden = !signedIn;

    if (!signedIn) {
      $("auth-state").innerHTML = '<span class="avatar">?</span><div><b>Ты не вошёл</b><p>Войди, чтобы открыть кабинет.</p></div>';
      $("admin-nav").hidden = true;
      $("admin").hidden = true;
      return;
    }

    const displayName = profile?.display_name || user.user_metadata?.full_name || user.email || "Пользователь";
    $("auth-state").innerHTML =
      '<span class="avatar">' + esc(displayName[0].toUpperCase()) + '</span>' +
      '<div><b>' + esc(displayName) + '</b><p>' + esc(user.email) + '</p><small>' +
      esc(profile?.role || "member") + '</small></div>';
    $("telegram-state").textContent = profile?.telegram_linked_at
      ? "Telegram привязан" + (profile.telegram_username ? " — @" + profile.telegram_username : "")
      : "Telegram не привязан.";

    const isAdmin = ["founder", "admin"].includes(profile?.role);
    $("admin-nav").hidden = !isAdmin;
    $("admin").hidden = !isAdmin;
  }

  async function refresh() {
    if (!sb) {
      render();
      return;
    }
    const { data: { session } } = await sb.auth.getSession();
    user = session?.user || null;
    profile = null;

    if (user) {
      const result = await sb.from("profiles")
        .select("id,email,display_name,avatar_url,role,telegram_username,telegram_linked_at")
        .eq("id", user.id)
        .maybeSingle();
      profile = result.data;
      if (result.error) toast("Ошибка профиля: " + result.error.message, true);
    }

    render();
    if (user) {
      historyLoad();
      if (["founder", "admin"].includes(profile?.role)) adminLoad();
    }
  }

  function updateSummary(results) {
    const counts = { available: 0, occupied: 0, collectible: 0, unknown: 0, invalid: 0 };
    for (const result of results) counts[result.status] = (counts[result.status] || 0) + 1;
    $("summary-available").textContent = counts.available;
    $("summary-occupied").textContent = counts.occupied;
    $("summary-collectible").textContent = counts.collectible;
    $("summary-unknown").textContent = counts.unknown + counts.invalid;
    $("result-summary").hidden = false;
  }

  const statusLabels = {
    available: "Возможно свободен",
    occupied: "Занят",
    collectible: "Fragment / коллекционный",
    unknown: "Нужно перепроверить",
    invalid: "Некорректный",
  };

  function resultCard(result) {
    const username = normalizeName(result.username);
    const telegramUrl = "https://t.me/" + encodeURIComponent(username);
    const fragmentUrl = "https://fragment.com/username/" + encodeURIComponent(username);
    const confidence = result.confidence === "high" ? "Высокая" : result.confidence === "medium" ? "Средняя" : "Низкая";
    const checks = result.checks ? Object.entries(result.checks)
      .map(([source, state]) => source + ": " + state)
      .join(" · ") : "";

    return '<article class="result-row">' +
      '<div class="result-main">' +
        '<div class="result-name"><span class="at">@</span><b>' + esc(username) + '</b>' +
          '<button class="copy-name" type="button" data-copy="' + esc(username) + '" title="Скопировать username">⧉</button></div>' +
        '<div class="result-detail">' + esc(result.message || "Результат проверки") + '</div>' +
        (checks ? '<div class="result-checks">' + esc(checks) + '</div>' : '') +
      '</div>' +
      '<span class="status ' + esc(result.status || "unknown") + '">' + esc(statusLabels[result.status] || statusLabels.unknown) + '</span>' +
      '<div class="result-actions"><a href="' + esc(telegramUrl) + '" target="_blank" rel="noopener noreferrer">Telegram ↗</a>' +
        '<a href="' + esc(fragmentUrl) + '" target="_blank" rel="noopener noreferrer">Fragment ↗</a></div>' +
      '<div class="result-confidence">Уверенность: ' + confidence + '</div>' +
    '</article>';
  }

  function showResults(results, truncated = false) {
    lastResults = results;
    $("result-count").textContent = results.length + " результат(ов)" + (truncated ? " · показаны первые 10" : "");
    $("results").classList.remove("empty");
    $("results").innerHTML = results.map(resultCard).join("") || '<div class="loading">Нет результатов.</div>';
    updateSummary(results);

    $("results").querySelectorAll("[data-copy]").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText("@" + button.dataset.copy);
          toast("@" + button.dataset.copy + " скопирован.");
        } catch {
          toast("Не удалось скопировать. Выдели username вручную.", true);
        }
      });
    });
  }

  async function checkBatch(names) {
    const response = await fetch("/api/check", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ usernames: names }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Сервис проверки недоступен.");
    return data;
  }

  async function saveHistory(names) {
    if (!sb || !user || !names.length) return;
    const rows = names.map((query) => ({ user_id: user.id, query }));
    const result = await sb.from("search_history").insert(rows);
    if (result.error) toast("Не удалось сохранить историю: " + result.error.message, true);
    historyLoad();
  }

  async function runCheck(names, button, idleText) {
    const list = [...new Set(names.map(normalizeName).filter(Boolean))].slice(0, 10);
    if (!list.length) return toast("Введи хотя бы один username.", true);

    setButton(button, true, "Проверяем источники…", idleText);
    $("results").classList.remove("empty");
    $("results").innerHTML = '<div class="loading">Проверяем Telegram, Fragment и доступные публичные источники…</div>';
    $("result-summary").hidden = true;

    try {
      const data = await checkBatch(list);
      showResults(data.results || [], data.truncated);
      await saveHistory(list);
      if ((data.summary?.available || 0) > 0) {
        toast("Найдено вероятно свободных кандидатов: " + data.summary.available);
      } else {
        toast("Проверка завершена. Смотри статусы и источники.");
      }
    } catch (error) {
      $("results").innerHTML = '<div class="loading">' + esc(error.message || "Ошибка проверки") + '</div>';
      toast(error.message || "Ошибка проверки.", true);
    } finally {
      setButton(button, false, "Проверяем…", idleText);
    }
  }

  function switchMode(mode) {
    activeMode = mode;
    document.querySelectorAll(".mode-tab").forEach((tab) => {
      const selected = tab.dataset.mode === mode;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", selected ? "true" : "false");
    });
    $("search-form").hidden = mode !== "check";
    $("find-form").hidden = mode !== "find";
  }

  $("search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const names = parseNames($("username").value);
    if (names.length > 10) toast("В одном запросе проверяются первые 10 имён.");
    runCheck(names, $("search-button"), "Проверить список →");
  });

  $("find-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const minLength = Number($("search-min").value);
    const maxLength = Number($("search-max").value);
    if (maxLength < minLength) {
      toast("Максимальная длина должна быть не меньше минимальной.", true);
      return;
    }
    const generated = generateNames(
      $("search-seed").value,
      10,
      $("search-mode").value,
      minLength,
      maxLength,
    );
    if (!generated.length) {
      toast("Не получилось сгенерировать имена. Измени слово или длину.", true);
      return;
    }
    toast("Сгенерировано " + generated.length + " вариантов. Запускаю проверку…");
    runCheck(generated, $("find-button"), "Найти варианты ✦");
  });

  document.querySelectorAll(".mode-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchMode(tab.dataset.mode));
  });

  async function historyLoad() {
    if (!sb || !user || !$("history")) return;
    const result = await sb.from("search_history")
      .select("query,created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10);

    $("history").innerHTML = "<h3>Последние поиски</h3>" + (
      result.error
        ? '<p class="hint">Не удалось загрузить историю.</p>'
        : (result.data || []).map((item) =>
            '<button class="history-item" data-q="' + esc(item.query) + '">@' + esc(item.query) + ' <span>↗</span></button>'
          ).join("") || '<p class="hint">История пока пуста.</p>'
    );

    $("history").querySelectorAll("[data-q]").forEach((button) => {
      button.addEventListener("click", () => {
        switchMode("check");
        $("username").value = button.dataset.q;
        $("search-form").requestSubmit();
      });
    });
  }

  async function adminLoad() {
    if (!sb || !user) return;
    const [users, searches, telegramLinks] = await Promise.all([
      sb.from("profiles").select("id,email,role,telegram_username,created_at").order("created_at", { ascending: false }).limit(100),
      sb.from("search_history").select("*", { count: "exact", head: true }),
      sb.from("profiles").select("*", { count: "exact", head: true }).not("telegram_linked_at", "is", null),
    ]);

    if (users.error) {
      $("admin-users").innerHTML = '<tr><td colspan="4">' + esc(users.error.message) + '</td></tr>';
      return;
    }
    $("stat-users").textContent = users.data.length;
    $("stat-searches").textContent = searches.count ?? "—";
    $("stat-telegram").textContent = telegramLinks.count ?? "—";
    $("admin-users").innerHTML = users.data.map((item) =>
      '<tr><td>' + esc(item.email) + '</td><td>' + esc(item.role) + '</td><td>' +
      (item.telegram_username ? "@" + esc(item.telegram_username) : "—") + '</td><td>' +
      new Date(item.created_at).toLocaleDateString("ru-RU") + '</td></tr>'
    ).join("") || '<tr><td colspan="4">Нет пользователей.</td></tr>';
  }

  async function linkTelegram() {
    if (!user || !sb) return toast("Сначала войди через Google.", true);
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const result = await sb.from("telegram_link_challenges").insert({
      user_id: user.id,
      token_hash: hash,
      expires_at: new Date(Date.now() + 600000).toISOString(),
    });
    if (result.error) return toast("Не удалось создать подтверждение: " + result.error.message, true);

    const command = "/start link_" + token;
    try { await navigator.clipboard.writeText(command); } catch { /* Clipboard may be blocked in a browser. */ }
    $("telegram-state").textContent = "Команда скопирована: " + command + ". Отправь её боту в течение 10 минут.";
    toast("Команда скопирована. Отправь её боту для привязки аккаунта.");
  }

  $("login-top").addEventListener("click", login);
  $("login-google").addEventListener("click", login);
  $("logout").addEventListener("click", async () => {
    if (!sb) return;
    const result = await sb.auth.signOut();
    if (result.error) toast(result.error.message, true);
    else toast("Вы вышли.");
  });
  $("link-telegram").addEventListener("click", linkTelegram);
  $("year").textContent = new Date().getFullYear();

  if (sb) sb.auth.onAuthStateChange(() => setTimeout(refresh, 0));
  switchMode(activeMode);
  refresh();
})();
