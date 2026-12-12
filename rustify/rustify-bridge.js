// RUSTIFY Bridge client — all Rust+ discovery is handled by the local bridge.
const RUSTIFY_BRIDGE = "http://127.0.0.1:8765";
let bridgeStatus = null;
let bridgeState = null;
let bridgeBusy = false;
let bridgePoll = null;

async function bridgeApi(path, options = {}) {
  const response = await fetch(RUSTIFY_BRIDGE + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || body.title || "Bridge недоступен");
  return body;
}
async function bridgeLoad() {
  try {
    bridgeStatus = await bridgeApi("/api/status");
    if (bridgeStatus.connected) bridgeState = await bridgeApi("/api/state");
    else bridgeState = null;
  } catch (error) {
    bridgeStatus = { connected: false, status: "Bridge не запущен", lastError: error.message };
    bridgeState = null;
  }
}
function bridgeEsc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function bridgePanel(title, html) {
  const node = document.createElement("div");
  node.className = "panel";
  node.style.marginTop = "13px";
  node.innerHTML = "<h3>" + title + "</h3>" + html;
  return node;
}
function bridgeServerName() {
  return bridgeState?.server?.name || bridgeState?.server?.Name || "Rust сервер";
}
function bridgeDeviceRows() {
  const list = bridgeState?.devices || [];
  if (!list.length) return '<div class="empty">Устройства появятся автоматически после сопряжения в Rust+</div>';
  return list.map(d => '<div class="listrow"><div><b>' + bridgeEsc(d.type) + '</b><small>Entity ID: ' +
    bridgeEsc(d.id) + '</small></div>' +
    (d.type === "Smart Switch" ? '<span><button class="action" onclick="bridgeSwitch(' + Number(d.id) + ',true)">Вкл.</button> <button class="action" onclick="bridgeSwitch(' + Number(d.id) + ',false)">Выкл.</button></span>' : '<span class="pill">AUTO</span>') +
    '</div>').join("");
}
async function bridgeSwitch(id, value) {
  try {
    await bridgeApi("/api/devices/" + id + "/switch", { method: "POST", body: JSON.stringify({ value }) });
    toast(value ? "Команда включения отправлена" : "Команда выключения отправлена");
    await bridgeLoad(); render();
  } catch (e) { toast(e.message); }
}
async function bridgeSendChat() {
  const input = document.getElementById("bridgeChatInput");
  if (!input || !input.value.trim()) return;
  try {
    await bridgeApi("/api/team/chat", { method: "POST", body: JSON.stringify({ message: input.value.trim() }) });
    input.value = ""; toast("Сообщение отправлено");
    await bridgeLoad(); render();
  } catch (e) { toast(e.message); }
}
async function bridgeStartPairing() {
  if (bridgeBusy) return;
  bridgeBusy = true;
  try {
    await bridgeApi("/api/pairing/start", { method: "POST" });
    toast("Открой Steam в окне Chrome, затем выбери Pair with Server в игре");
    await bridgeLoad(); render();
  } catch (e) { toast(e.message); }
  finally { bridgeBusy = false; }
}
async function bridgeStop() {
  try { await bridgeApi("/api/disconnect", { method: "POST" }); await bridgeLoad(); render(); }
  catch (e) { toast(e.message); }
}
async function bridgeRefresh() {
  try { await bridgeApi("/api/refresh", { method: "POST" }); await bridgeLoad(); render(); }
  catch (e) { toast(e.message); }
}
function bridgeMapImage(map) {
  if (!map || typeof map !== "object") return "";
  const queue = [map];
  while (queue.length) {
    const obj = queue.shift();
    if (!obj || typeof obj !== "object") continue;
    for (const [key, value] of Object.entries(obj)) {
      if (typeof value === "string" && /image|jpg|jpeg|png/i.test(key) && value.length > 500) {
        return "data:image/jpeg;base64," + value;
      }
      if (value && typeof value === "object") queue.push(value);
    }
  }
  return "";
}
function afterRenderBridge() {
  const content = document.getElementById("content");
  if (!content) return;
  const legacy = document.getElementById("rustConnectionPanel");
  if (legacy) legacy.style.display = "none";

  const connected = !!bridgeStatus?.connected;
  const sideStatus = document.getElementById("serverStatus");
  if (sideStatus) sideStatus.textContent = bridgeStatus?.status || "Bridge не запущен";
  const topTag = document.querySelector(".tag");
  if (topTag) topTag.textContent = connected ? "● LIVE RUST+" : "● BRIDGE OFFLINE";
  const statusText = bridgeStatus?.status || "Проверяю локальный Bridge…";
  const error = bridgeStatus?.lastError ? '<p style="color:#ff9b80">' + bridgeEsc(bridgeStatus.lastError) + '</p>' : "";

  if (active === "settings") {
    const panel = bridgePanel("Автоматическое подключение Rust+", 
      '<div class="listrow"><div>Локальный RUSTIFY Bridge<small>' + bridgeEsc(statusText) + '</small></div><span class="pill">' + (connected ? "CONNECTED" : "OFFLINE") + '</span></div>' +
      error +
      '<p>1. Нажми «Начать подключение». 2. Войди в Steam в открывшемся Chrome. 3. В Rust открой Rust+ → Pair with Server. Дальше сервер и сопряжённые устройства будут обнаруживаться автоматически.</p>' +
      '<div class="row"><button class="btn" onclick="bridgeStartPairing()">Начать подключение</button><button class="action" onclick="bridgeRefresh()">Обновить данные</button><button class="action" onclick="bridgeStop()">Отключить</button></div>' +
      '<p style="font-size:10px;color:var(--muted)">Bridge работает на твоём ПК. Пароль Steam вводится только в окне Steam/Chrome. Секреты остаются в %LOCALAPPDATA%\\RUSTIFY\\Bridge.</p>' +
      '<p><a href="https://github.com/suckapupsik-collab/RacerUserbot/tree/rustify/rustify/bridge" target="_blank" rel="noopener" style="color:var(--a2)">Инструкция и файлы Bridge</a></p>');
    content.prepend(panel);
  }

  if (!connected || !bridgeState) return;

  if (active === "home") {
    content.appendChild(bridgePanel("Живые данные сервера",
      '<div class="grid stats">' +
      '<div class="card"><div class="statlabel">СЕРВЕР</div><div class="statvalue" style="font-size:17px">' + bridgeEsc(bridgeServerName()) + '</div></div>' +
      '<div class="card"><div class="statlabel">ОНЛАЙН</div><div class="statvalue">' + bridgeEsc(bridgeState.server?.players ?? bridgeState.server?.PlayerCount ?? "—") + '/' + bridgeEsc(bridgeState.server?.maxPlayers ?? bridgeState.server?.MaxPlayerCount ?? "—") + '</div></div>' +
      '<div class="card"><div class="statlabel">УСТРОЙСТВА</div><div class="statvalue">' + (bridgeState.devices?.length || 0) + '</div></div>' +
      '<div class="card"><div class="statlabel">ОБНОВЛЕНО</div><div class="statvalue" style="font-size:14px">' + bridgeEsc(bridgeState.lastUpdate ? new Date(bridgeState.lastUpdate).toLocaleTimeString("ru-RU") : "—") + '</div></div></div>' +
      '<p>Карта: ' + bridgeEsc(bridgeState.server?.map || bridgeState.server?.Map || "—") + ' · Очередь: ' + bridgeEsc(bridgeState.server?.queuedPlayers ?? bridgeState.server?.QueuedPlayers ?? "—") + '</p>'));
  }
  if (active === "map") {
    const img = bridgeMapImage(bridgeState.map);
    if (img) {
      const map = content.querySelector(".map");
      if (map) { map.style.background = "none"; map.style.height = "auto"; map.innerHTML = '<img src="' + img + '" alt="Rust map" style="width:100%;display:block;border-radius:8px">'; }
    }
    content.appendChild(bridgePanel("Автоматически полученные маркеры",
      '<pre style="white-space:pre-wrap;overflow:auto;max-height:300px;font-size:10px;color:#c5d0d9">' +
      bridgeEsc(JSON.stringify(bridgeState.markers || [], null, 2)) + '</pre>'));
  }
  if (active === "monitor") {
    content.appendChild(bridgePanel("Реальные данные Rust+",
      '<pre style="white-space:pre-wrap;overflow:auto;max-height:340px;font-size:10px;color:#c5d0d9">' +
      bridgeEsc(JSON.stringify({ server: bridgeState.server, time: bridgeState.time, team: bridgeState.team }, null, 2)) + '</pre>'));
  }
  if (active === "devices") {
    content.appendChild(bridgePanel("Автоматически найденные устройства", bridgeDeviceRows()));
  }
  if (active === "team") {
    const members = bridgeState.team?.members || bridgeState.team?.Members || [];
    const chats = bridgeState.chat?.messages || bridgeState.chat?.Messages || [];
    content.appendChild(bridgePanel("Команда Rust+",
      (members.length ? members.map(m => '<div class="listrow"><div><b>' + bridgeEsc(m.name || m.Name) + '</b><small>SteamID: ' + bridgeEsc(m.steamId || m.SteamId) + '</small></div><span class="pill">' + ((m.isOnline ?? m.IsOnline) ? "ONLINE" : "OFFLINE") + '</span></div>').join("") : '<p>Нет участников в ответе сервера.</p>') +
      '<h3 style="margin-top:15px">Командный чат</h3>' +
      (chats.slice(-15).map(m => '<div class="listrow"><div><b>' + bridgeEsc(m.name || m.Name) + '</b><small>' + bridgeEsc(m.message || m.Message) + '</small></div></div>').join("") || '<p>История пока пуста.</p>') +
      '<div class="row"><input id="bridgeChatInput" placeholder="Сообщение команде"><button class="btn" onclick="bridgeSendChat()">Отправить</button></div>'));
  }
  if (active === "cameras") {
    content.appendChild(bridgePanel("CCTV", '<p>Сервер подключён. Следующий этап — автоматическое обнаружение и вывод CCTV потоков через RustPlusApi.Camera.</p>'));
  }
}
let bridgeLastStatusText = "";
let bridgeLastConnected = false;
async function bridgePollOnce() {
  await bridgeLoad();
  const statusText = bridgeStatus?.status || "Bridge не запущен";
  const connected = !!bridgeStatus?.connected;
  const sideStatus = document.getElementById("serverStatus");
  if (sideStatus) sideStatus.textContent = statusText;
  const topTag = document.querySelector(".tag");
  if (topTag) topTag.textContent = connected ? "● LIVE RUST+" : "● BRIDGE OFFLINE";

  const typing = document.activeElement &&
    ["INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
  const stateChanged = statusText !== bridgeLastStatusText || connected !== bridgeLastConnected;
  const livePage = ["home", "map", "monitor", "devices", "team", "cameras"].includes(active);
  if (!typing && typeof render === "function" &&
      ((connected && livePage) || (active === "settings" && stateChanged))) {
    render();
  }
  bridgeLastStatusText = statusText;
  bridgeLastConnected = connected;
}
function startBridgePolling() {
  if (bridgePoll) clearInterval(bridgePoll);
  bridgePollOnce();
  bridgePoll = setInterval(() => {
    if (!document.hidden) bridgePollOnce();
  }, 5000);
}
startBridgePolling();
