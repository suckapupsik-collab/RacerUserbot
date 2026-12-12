// RUSTIFY live Rust+ client.
// Credentials remain in memory only; never saved to localStorage or sent to RUSTIFY servers.
let rustSocket = null;
let rustPollTimer = null;
let rustRoot = null;
let rustTypes = null;
let rustSeq = 0;
let rustCfg = null;
let rustInfo = null;
let rustTime = null;
let rustMapUrl = null;
let rustTeam = null;
let rustChat = [];
let rustMarkers = [];
let rustStatus = "Отключено";

function rustToast(message) {
  if (typeof toast === "function") toast(message);
}
async function loadRustProto() {
  if (rustTypes) return;
  if (!window.protobuf) throw new Error("Не загрузилась библиотека protobufjs. Обнови страницу.");
  const response = await fetch("./rustplus.proto", { cache: "no-store" });
  if (!response.ok) throw new Error("Не удалось загрузить rustplus.proto");
  rustRoot = protobuf.parse(await response.text()).root;
  rustTypes = {
    Request: rustRoot.lookupType("rustplus.AppRequest"),
    Message: rustRoot.lookupType("rustplus.AppMessage")
  };
}
function authSubprotocolToken(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function setRustStatus(value) {
  rustStatus = value;
  const side = document.getElementById("serverStatus");
  if (side) side.textContent = value;
  const status = document.getElementById("rustConnectionStatus");
  if (status) status.textContent = value;
  const pill = document.getElementById("rustConnectionPill");
  if (pill) pill.textContent = rustSocket && rustSocket.readyState === WebSocket.OPEN ? "CONNECTED" : "OFFLINE";
}
async function connectRustPlus() {
  try {
    const cfg = {
      serverId: document.getElementById("rustServerId").value.trim(),
      playerId: document.getElementById("rustPlayerId").value.trim(),
      playerToken: Number(document.getElementById("rustPlayerToken").value),
      authToken: document.getElementById("rustAuthToken").value.trim()
    };
    if (!cfg.serverId || !cfg.playerId || !cfg.authToken || !Number.isInteger(cfg.playerToken)) {
      throw new Error("Заполни все четыре поля. Player Token должен быть целым числом.");
    }
    if (!/^\d{15,20}$/.test(cfg.playerId)) throw new Error("Проверь Steam ID / Player ID.");
    if (!/^[0-9a-f-]{36}$/i.test(cfg.serverId)) throw new Error("Server ID должен быть GUID.");
    if (rustSocket) {
      rustSocket.onclose = null;
      rustSocket.close();
    }
    await loadRustProto();
    rustCfg = cfg;
    setRustStatus("Соединение с Facepunch Relay…");
    const address = "wss://companion-rust.facepunch.com/socket/" +
      encodeURIComponent(cfg.serverId) + "?v=" + Date.now();
    // Facepunch relay expects the auth token as an unpadded base64url WebSocket subprotocol.
    rustSocket = new WebSocket(address, ["rustplus.auth.v1", authSubprotocolToken(cfg.authToken)]);
    rustSocket.binaryType = "arraybuffer";
    rustSocket.onopen = function () {
      setRustStatus("Подключено к Rust+ Relay");
      rustToast("Rust+ соединение установлено");
      requestRustSnapshot();
      if (rustPollTimer) clearInterval(rustPollTimer);
      rustPollTimer = setInterval(function () {
        if (rustSocket && rustSocket.readyState === WebSocket.OPEN) requestRustLiveRefresh();
      }, 30000);
    };
    rustSocket.onerror = function () {
      setRustStatus("Ошибка WebSocket — проверь токен и Server ID");
      rustToast("Не удалось подключиться к Rust+ Relay");
    };
    rustSocket.onclose = function (event) {
      if (rustPollTimer) clearInterval(rustPollTimer);
      rustPollTimer = null;
      setRustStatus(event.code === 1000 ? "Отключено" : "Соединение закрыто (" + event.code + ")");
      if (event.code === 1008) rustToast("Facepunch отклонил авторизацию. Проверь auth token.");
    };
    rustSocket.onmessage = function (event) { handleRustMessage(event.data); };
    if (typeof render === "function") render();
  } catch (error) {
    setRustStatus("Ошибка подключения");
    rustToast(error.message || "Ошибка подключения");
  }
}
function disconnectRustPlus() {
  if (rustPollTimer) clearInterval(rustPollTimer);
  rustPollTimer = null;
  if (rustSocket) {
    rustSocket.onclose = null;
    rustSocket.close(1000, "User disconnected");
    rustSocket = null;
  }
  rustCfg = null;
  setRustStatus("Отключено пользователем");
  rustToast("Rust+ отключён");
  if (typeof render === "function") render();
}
function sendRustRequest(payload) {
  if (!rustSocket || rustSocket.readyState !== WebSocket.OPEN || !rustCfg) {
    throw new Error("Rust+ не подключён");
  }
  const request = rustTypes.Request.create({
    seq: ++rustSeq,
    playerId: rustCfg.playerId,
    playerToken: rustCfg.playerToken,
    ...payload
  });
  rustSocket.send(rustTypes.Request.encode(request).finish());
}
function requestRustSnapshot() {
  if (!rustSocket || rustSocket.readyState !== WebSocket.OPEN) return;
  const requests = [
    { getInfo: {} }, { getTime: {} }, { getMap: {} },
    { getMapMarkers: {} }, { getTeamInfo: {} }, { getTeamChat: {} }
  ];
  requests.forEach(function (request, index) {
    setTimeout(function () {
      if (rustSocket && rustSocket.readyState === WebSocket.OPEN) {
        try { sendRustRequest(request); } catch (error) { rustToast(error.message); }
      }
    }, index * 450);
  });
}
function requestRustLiveRefresh() {
  const requests = [{ getInfo: {} }, { getTime: {} }, { getMapMarkers: {} }, { getTeamInfo: {} }];
  requests.forEach(function (request, index) {
    setTimeout(function () {
      if (rustSocket && rustSocket.readyState === WebSocket.OPEN) {
        try { sendRustRequest(request); } catch (error) { console.warn(error); }
      }
    }, index * 450);
  });
}
function handleRustMessage(data) {
  try {
    const decoded = rustTypes.Message.decode(new Uint8Array(data));
    const message = rustTypes.Message.toObject(decoded, {
      longs: String, bytes: Uint8Array, enums: String
    });
    if (message.response) {
      const response = message.response;
      if (response.error) rustToast("Rust+ ответ: " + response.error.error);
      if (response.info) rustInfo = response.info;
      if (response.time) rustTime = response.time;
      if (response.map && response.map.jpgImage) {
        if (rustMapUrl) URL.revokeObjectURL(rustMapUrl);
        rustMapUrl = URL.createObjectURL(new Blob([response.map.jpgImage], { type: "image/jpeg" }));
      }
      if (response.teamInfo) rustTeam = response.teamInfo;
      if (response.teamChat) rustChat = response.teamChat.messages || [];
      if (response.mapMarkers) rustMarkers = response.mapMarkers.markers || [];
    }
    if (message.broadcast) {
      const broadcast = message.broadcast;
      if (broadcast.teamChanged) rustTeam = broadcast.teamChanged.teamInfo;
      if (broadcast.teamMessage && broadcast.teamMessage.message) rustChat.push(broadcast.teamMessage.message);
      if (broadcast.entityChanged) {
        window.dispatchEvent(new CustomEvent("rustify-entity", { detail: broadcast.entityChanged }));
      }
    }
    if (rustInfo) setRustStatus("Подключено · " + rustInfo.name);
    if (typeof render === "function" && active !== "settings") render();
    else updateRustPill();
  } catch (error) {
    console.error("RUSTIFY Rust+ protobuf decode failed", error);
  }
}
function updateRustPill() {
  const pill = document.getElementById("rustConnectionPill");
  if (pill) pill.textContent = rustSocket && rustSocket.readyState === WebSocket.OPEN ? "CONNECTED" : "OFFLINE";
}
function afterRenderRust() {
  if (active === "settings") {
    if (!document.getElementById("rustConnectionPanel")) {
      const panel = document.createElement("div");
      panel.className = "panel";
      panel.id = "rustConnectionPanel";
      panel.style.marginTop = "13px";
      panel.innerHTML = '<h3>Подключение Rust+ через Facepunch Relay</h3>' +
        '<div class="listrow"><div>Состояние соединения<small id="rustConnectionStatus">Отключено</small></div><span class="pill" id="rustConnectionPill">OFFLINE</span></div>' +
        '<label class="field">Server ID (из pairing notification)<input id="rustServerId" autocomplete="off" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></label>' +
        '<label class="field">Steam ID / Player ID<input id="rustPlayerId" autocomplete="off" inputmode="numeric" placeholder="7656119..."></label>' +
        '<label class="field">Player Token<input id="rustPlayerToken" autocomplete="off" inputmode="numeric" placeholder="Числовой playerToken"></label>' +
        '<label class="field">Rust+ Auth Token<input id="rustAuthToken" type="password" autocomplete="off" placeholder="Rust+ auth token (примерно 14 дней)"></label>' +
        '<div class="row"><button class="btn" onclick="connectRustPlus()">Подключить сервер</button><button class="action" onclick="disconnectRustPlus()">Отключить</button></div>' +
        '<p style="font-size:10px;color:var(--muted)">Данные остаются в памяти вкладки и не сохраняются на сервере или в localStorage. Не вводи пароль Steam. Подключение работает, пока вкладка открыта.</p>' +
        '<p style="font-size:10px"><a href="https://wiki.facepunch.com/rust/rust-companion-server" target="_blank" rel="noopener" style="color:var(--a2)">Официальная справка Facepunch</a></p>';
      document.getElementById("content").appendChild(panel);
    }
    if (rustCfg) {
      document.getElementById("rustServerId").value = rustCfg.serverId;
      document.getElementById("rustPlayerId").value = rustCfg.playerId;
      document.getElementById("rustPlayerToken").value = String(rustCfg.playerToken);
      document.getElementById("rustAuthToken").value = rustCfg.authToken;
    }
    setRustStatus(rustStatus);
    updateRustPill();
  }
  if (active === "home" && rustInfo) {
    const values = document.querySelectorAll(".stats .card .statvalue");
    if (values[0]) values[0].textContent = rustInfo.players + "/" + rustInfo.maxPlayers;
    if (values[1]) values[1].textContent = "ONLINE";
    if (values[2]) values[2].textContent = rustTeam ? String((rustTeam.members || []).length) : "—";
    if (values[3]) values[3].textContent = "LIVE";
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.style.marginTop = "14px";
    panel.innerHTML = "<h3>" + escapeRustHtml(rustInfo.name) + "</h3><p>Карта: " +
      escapeRustHtml(rustInfo.map || "—") + " · Размер: " + (rustInfo.mapSize || "—") +
      " · В очереди: " + (rustInfo.queuedPlayers || 0) + "</p>" +
      (rustTime ? "<p>Игровое время: " + Number(rustTime.time).toFixed(2) + "</p>" : "");
    document.getElementById("content").appendChild(panel);
  }
  if (active === "map" && rustMapUrl) {
    const map = document.querySelector("#content .map");
    if (map) {
      map.style.background = "none";
      map.style.height = "auto";
      map.innerHTML = '<img src="' + rustMapUrl + '" alt="Rust server map" style="display:block;width:100%;height:auto">';
    }
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.style.marginTop = "12px";
    panel.innerHTML = "<h3>Маркеры сервера</h3><p>Получено маркеров: " + rustMarkers.length + "</p>" +
      (rustMarkers.length ? rustMarkers.slice(0, 30).map(function (marker) {
        return '<div class="listrow"><div>' + escapeRustHtml(marker.name || markerTypeName(marker.type)) +
          "<small>Координаты карты: " + Number(marker.x).toFixed(3) + ", " +
          Number(marker.y).toFixed(3) + "</small></div><span class=\"pill\">" +
          markerTypeName(marker.type) + "</span></div>";
      }).join("") : "<p>Сервер не вернул маркеры.</p>");
    document.getElementById("content").appendChild(panel);
  }
  if (active === "monitor" && rustInfo) {
    const values = document.querySelectorAll(".stats .card .statvalue");
    if (values[0]) values[0].textContent = rustInfo.players + "/" + rustInfo.maxPlayers;
    if (values[1]) values[1].textContent = rustInfo.queuedPlayers;
    if (values[2]) values[2].textContent = rustTime ? Number(rustTime.time).toFixed(2) : "—";
    if (values[3]) values[3].textContent = rustInfo.wipeTime ?
      new Date(rustInfo.wipeTime * 1000).toLocaleDateString("ru-RU") : "—";
    if (rustTeam) {
      const panel = document.createElement("div");
      panel.className = "panel";
      panel.style.marginTop = "13px";
      panel.innerHTML = "<h3>Команда Rust</h3>" + (rustTeam.members || []).map(function (member) {
        return '<div class="listrow"><div>' + escapeRustHtml(member.name) +
          "<small>SteamID: " + escapeRustHtml(member.steamId) + "</small></div><span class=\"pill\">" +
          (member.isOnline ? "ONLINE" : "OFFLINE") + "</span></div>";
      }).join("");
      document.getElementById("content").appendChild(panel);
    }
  }
  if (active === "devices" && rustSocket && rustSocket.readyState === WebSocket.OPEN) {
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.style.marginTop = "13px";
    panel.innerHTML = '<h3>Управление Smart Switch</h3><p>Введи Entity ID устройства из Rust. Команды отправляются через твой Rust+ аккаунт.</p>' +
      '<div class="row"><input id="rustEntityId" type="number" min="1" placeholder="Entity ID">' +
      '<button class="btn" onclick="setRustSwitch(true)">Включить</button>' +
      '<button class="action" onclick="setRustSwitch(false)">Выключить</button></div>';
    document.getElementById("content").appendChild(panel);
  }
  if (active === "team" && rustTeam) {
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.style.marginTop = "13px";
    panel.innerHTML = "<h3>Живая команда Rust</h3>" + (rustTeam.members || []).map(function (member) {
      return '<div class="listrow"><div>' + escapeRustHtml(member.name) +
        "<small>SteamID: " + escapeRustHtml(member.steamId) + " · " +
        (member.isAlive ? "Жив" : "Мёртв") + "</small></div><span class=\"pill\">" +
        (member.isOnline ? "ONLINE" : "OFFLINE") + "</span></div>";
    }).join("") + '<h3 style="margin-top:16px">Командный чат</h3><div>' +
      rustChat.slice(-15).map(function (message) {
        return '<div class="listrow"><div><b>' + escapeRustHtml(message.name) +
          "</b><small>" + escapeRustHtml(message.message) + "</small></div></div>";
      }).join("") + '</div><div class="row"><input id="rustChatInput" placeholder="Сообщение команде">' +
      '<button class="btn" onclick="sendRustChat()">Отправить</button></div>';
    document.getElementById("content").appendChild(panel);
  }
}
function escapeRustHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char];
  });
}
function markerTypeName(type) {
  return ({ Player: "Игрок", Explosion: "Взрыв", VendingMachine: "Торговый автомат",
    CH47: "CH47", CargoShip: "Грузовой корабль", Crate: "Ящик",
    GenericRadius: "Зона", PatrolHelicopter: "Вертолёт" })[type] || String(type || "Маркер");
}
function setRustSwitch(value) {
  try {
    const id = Number(document.getElementById("rustEntityId").value);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error("Введи корректный Entity ID");
    sendRustRequest({ entityId: id, setEntityValue: { value: value } });
    rustToast(value ? "Команда включения отправлена" : "Команда выключения отправлена");
  } catch (error) { rustToast(error.message); }
}
function sendRustChat() {
  try {
    const input = document.getElementById("rustChatInput");
    const message = input.value.trim();
    if (!message) return;
    sendRustRequest({ sendTeamMessage: { message: message } });
    input.value = "";
    rustToast("Сообщение отправлено");
  } catch (error) { rustToast(error.message); }
}
