// RUSTIFY Bridge client — all Rust+ discovery is handled by the local bridge.
const RUSTIFY_BRIDGE_LOCAL = "http://127.0.0.1:8765";
let RUSTIFY_BRIDGE_REMOTE = "";
try { RUSTIFY_BRIDGE_REMOTE = localStorage.getItem("rustifyBridgeRemote") || ""; } catch {}
let RUSTIFY_BRIDGE = RUSTIFY_BRIDGE_REMOTE || RUSTIFY_BRIDGE_LOCAL;
function bridgeSetRemoteLocal() {
  const input = document.getElementById("bridgeRemoteUrl");
  if (input) input.value = "";
  bridgeSetRemote();
}
function bridgeSetRemote() {
  const input = document.getElementById("bridgeRemoteUrl");
  const value = (input?.value || "").trim().replace(/\/$/, "");
  if (value && !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net$/i.test(value)) {
    toast("Нужен HTTPS адрес Tailscale вида https://pc.tailnet.ts.net");
    return;
  }
  RUSTIFY_BRIDGE_REMOTE = value;
  RUSTIFY_BRIDGE = value || RUSTIFY_BRIDGE_LOCAL;
  try {
    if (value) localStorage.setItem("rustifyBridgeRemote", value);
    else localStorage.removeItem("rustifyBridgeRemote");
  } catch {}
  bridgeLoad().then(() => { if (typeof render === "function") render(); });
  toast(value ? "Приватный Tailscale адрес сохранён" : "Локальный режим включён");
}
let bridgeStatus = null;
let bridgeState = null;
let bridgeBusy = false;
let bridgePoll = null;
let bridgeCameraTimer = null;

async function bridgeApi(path, options = {}) {
  const response = await fetch(RUSTIFY_BRIDGE + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(RUSTIFY_BRIDGE_REMOTE ? { "X-Rustify-Remote": "1" } : {}),
      ...(options.headers || {})
    }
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
async function bridgeStartCamera() {
  const input = document.getElementById("bridgeCameraId");
  const cameraId = input?.value.trim();
  if (!cameraId) { toast("Введи код камеры из Computer Station"); return; }
  try {
    await bridgeApi("/api/camera/start", { method: "POST", body: JSON.stringify({ cameraId }) });
    await bridgeLoad(); render(); toast("Подписка на CCTV запущена");
  } catch (e) { toast(e.message); }
}
async function bridgeStopCamera() {
  try {
    await bridgeApi("/api/camera/stop", { method: "POST" });
    if (bridgeCameraTimer) clearInterval(bridgeCameraTimer);
    bridgeCameraTimer = null;
    await bridgeLoad(); render();
  } catch (e) { toast(e.message); }
}
function bridgeStartCameraFrames() {
  if (bridgeCameraTimer) clearInterval(bridgeCameraTimer);
  const update = () => {
    const img = document.getElementById("bridgeCameraFrame");
    if (!img) return;
    fetch(RUSTIFY_BRIDGE + "/api/camera/frame?t=" + Date.now(), {
      headers: RUSTIFY_BRIDGE_REMOTE ? { "X-Rustify-Remote": "1" } : {}
    }).then(r => r.ok ? r.blob() : null).then(blob => {
      if (!blob || !document.getElementById("bridgeCameraFrame")) return;
      const next = URL.createObjectURL(blob);
      const old = img.dataset.objectUrl;
      img.src = next;
      img.dataset.objectUrl = next;
      if (old) URL.revokeObjectURL(old);
    }).catch(() => {});
  };
  update();
  bridgeCameraTimer = setInterval(update, 900);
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
      '<div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px"><b>Защищённый доступ с телефона / другого ПК</b><p>Установи Tailscale на ПК и телефон и войди в одну учётную запись. Включи приватный Serve командой из start.bat. Скопируй адрес вида https://pc.tailnet.ts.net и вставь сюда.</p>' +
      '<input id="bridgeRemoteUrl" placeholder="https://pc.tailnet.ts.net" value="' + bridgeEsc(RUSTIFY_BRIDGE_REMOTE) + '" style="width:100%;margin:7px 0">' +
      '<div class="row"><button class="btn" onclick="bridgeSetRemote()">Сохранить адрес</button><button class="action" onclick="bridgeSetRemoteLocal()">Локальный режим</button></div>' +
      '<small>Режим: ' + (RUSTIFY_BRIDGE_REMOTE ? "PRIVATE TAILSCALE" : "LOCAL ONLY") + ' · публичный Funnel не используется.</small>' +
      (bridgeStatus?.remoteAccess?.lastIdentity ? '<small>Последний подтверждённый вход: ' + bridgeEsc(bridgeStatus.remoteAccess.lastIdentity) + '</small>' : '') + '</div>' +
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
    const camera = bridgeState.camera || {};
    const cameraPanel = bridgePanel("Живая CCTV камера",
      '<p>Введи код, который задан для камеры в Computer Station. Rust+ не публикует список пользовательских CCTV-кодов, поэтому сам сервер не может выдать их автоматически.</p>' +
      '<div class="row"><input id="bridgeCameraId" placeholder="Например: CAM01" value="' + bridgeEsc(camera.cameraId || "") + '">' +
      '<button class="btn" onclick="bridgeStartCamera()">Открыть</button><button class="action" onclick="bridgeStopCamera()">Закрыть</button></div>' +
      (camera.active ? '<p>Камера: ' + bridgeEsc(camera.cameraId) + ' · поток подключён</p><img id="bridgeCameraFrame" alt="Rust CCTV stream" style="width:100%;max-height:520px;object-fit:contain;background:#090d10;border-radius:8px">' : '<div class="empty">Выбери код CCTV камеры для запуска потока</div>'));
    content.appendChild(cameraPanel);
    if (camera.active) bridgeStartCameraFrames();
    else if (bridgeCameraTimer) { clearInterval(bridgeCameraTimer); bridgeCameraTimer = null; }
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
document.addEventListener("DOMContentLoaded", startBridgePolling, { once: true });
