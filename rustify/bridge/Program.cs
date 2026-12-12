using System.Collections.Concurrent;
using System.Text.Json;
using RustPlusApi;
using RustPlusApi.Fcm;
using RustPlusApi.Fcm.Registration;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:8765");
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(
        "https://rustify-companion.pages.dev",
        "https://rustify-companion.pages.dev/",
        "http://localhost:8765",
        "http://127.0.0.1:8765")
    .AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
app.UseCors();

var dataDir = Path.Combine(
    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
    "RUSTIFY", "Bridge");
Directory.CreateDirectory(dataDir);
var credentialsPath = Path.Combine(dataDir, "rustplus.config.json");
var pairingPath = Path.Combine(dataDir, "server-pairing.json");
var authTokenPath = Path.Combine(dataDir, "companion-auth.txt");

var gate = new SemaphoreSlim(1, 1);
RustPlus? rust = null;
RustPlusFcm? fcm = null;
object? serverInfo = null;
object? serverTime = null;
object? serverMap = null;
object? mapMarkers = null;
object? teamInfo = null;
object? teamChat = null;
string status = "Ожидает подключения";
string lastError = "";
DateTimeOffset? lastUpdate = null;
var devices = new ConcurrentDictionary<ulong, string>();
var deviceStates = new ConcurrentDictionary<ulong, object>();
var events = new ConcurrentQueue<object>();
CancellationTokenSource? pairingCts = null;
Task? pairingTask = null;

void AddEvent(string kind, string message)
{
    events.Enqueue(new { kind, message, at = DateTimeOffset.UtcNow });
    while (events.Count > 100) events.TryDequeue(out _);
}

async Task RefreshAsync(CancellationToken ct = default)
{
    if (rust is null) return;
    var info = await rust.GetInfoAsync(ct);
    if (info.IsSuccess) serverInfo = info.Data;
    var time = await rust.GetTimeAsync(ct);
    if (time.IsSuccess) serverTime = time.Data;
    var markers = await rust.GetMapMarkersAsync(ct);
    if (markers.IsSuccess) mapMarkers = markers.Data;
    var team = await rust.GetTeamInfoAsync(ct);
    if (team.IsSuccess) teamInfo = team.Data;
    var chat = await rust.GetTeamChatAsync(ct);
    if (chat.IsSuccess) teamChat = chat.Data;
    if (serverMap is null)
    {
        var map = await rust.GetMapAsync(ct);
        if (map.IsSuccess) serverMap = map.Data;
    }
    lastUpdate = DateTimeOffset.UtcNow;
}

async Task ConnectPairingAsync(Guid serverId, ulong playerId, ulong playerToken, string authToken, CancellationToken ct)
{
    if (rust is not null) await rust.DisconnectAsync();
    var saved = new PairingRecord(serverId.ToString(), playerId, playerToken);
    await File.WriteAllTextAsync(pairingPath, JsonSerializer.Serialize(saved), ct);
    rust = new RustPlus(new RustPlusConnection(
        pairing.Ip, pairing.Port, pairing.PlayerId, pairing.PlayerToken,
        UseFacepunchProxy: false));
    await rust.ConnectAsync(ct);
    rust.OnTeamChatReceived += (_, _) => AddEvent("team-chat", "Новое сообщение команды");
    rust.OnTeamChanged += (_, _) => AddEvent("team", "Состав команды изменился");
    rust.OnEntityChanged += (_, e) => AddEvent("entity", $"Изменилось устройство #{e.Id}");
    await RefreshAsync(ct);
    status = "Подключено · " + (serverInfo?.GetType().GetProperty("Name")?.GetValue(serverInfo)?.ToString() ?? "Rust сервер");
    AddEvent("connected", "Rust+ сервер подключён");
}

async Task RegisterDeviceAsync(ulong id, string kind)\n{\n    devices[id] = kind;\n    if (rust is null) return;\n    try\n    {\n        if (kind == "Storage Monitor")\n        {\n            var result = await rust.GetStorageMonitorInfoAsync(id);\n            if (result.IsSuccess && result.Data is not null) deviceStates[id] = result.Data;\n        }\n        else\n        {\n            var result = await rust.GetSmartDeviceInfoAsync(id);\n            if (result.IsSuccess && result.Data is not null) deviceStates[id] = result.Data;\n        }\n    }\n    catch (Exception ex) { AddEvent("warning", $"Устройство #{id}: {ex.Message}"); }\n}\n\nasync Task StartFcmAsync(dynamic credentials, CancellationToken ct)
{
    fcm?.Disconnect();
    fcm?.Dispose();
    fcm = new RustPlusFcm(credentials);
    fcm.OnSmartSwitchPairing += (_, e) =>
    {
        if (e.Data is ulong id) { _ = RegisterDeviceAsync(id, "Smart Switch"); AddEvent("device", $"Найден Smart Switch #{id}"); }
    };
    fcm.OnSmartAlarmPairing += (_, e) =>
    {
        if (e.Data is ulong id) { _ = RegisterDeviceAsync(id, "Smart Alarm"); AddEvent("device", $"Найден Smart Alarm #{id}"); }
    };
    fcm.OnStorageMonitorPairing += (_, e) =>
    {
        if (e.Data is ulong id) { _ = RegisterDeviceAsync(id, "Storage Monitor"); AddEvent("device", $"Найден Storage Monitor #{id}"); }
    };
    fcm.OnAlarmTriggered += (_, alarm) =>
        AddEvent("alarm", alarm?.Title ?? "Сработала Smart Alarm");
    fcm.ErrorOccurred += (_, ex) =>
    {
        lastError = ex.Message;
        AddEvent("warning", "FCM: " + ex.Message);
    };
    await fcm.ConnectAsync(ct);
}

app.MapGet("/api/status", () => Results.Json(new
{
    status, connected = rust is not null, pairing = pairingTask is { IsCompleted: false },
    lastError, lastUpdate, server = serverInfo
}));

app.MapPost("/api/pairing/start", async (CancellationToken ct) =>
{
    if (pairingTask is { IsCompleted: false })
        return Results.Conflict(new { error = "Регистрация уже выполняется" });
    pairingCts?.Cancel();
    pairingCts = new CancellationTokenSource();
    var token = pairingCts.Token;
    pairingTask = Task.Run(async () =>
    {
        try
        {
            status = "Регистрация Rust+ · откроется Steam";
            lastError = "";
            var registration = new FcmRegistration();
            var credentials = await registration.AcquireCredentialsAsync();
            await registration.RegisterWithRustPlusAsync(credentials);
            CredentialsStore.Save(credentialsPath, credentials);
            status = "Ожидаю Pair with Server в игре";
            await StartFcmAsync(credentials, token);
            using var listener = new PairingListener(credentials);
            var pairing = await listener.WaitForServerPairingAsync(token);
            await ConnectPairingAsync(pairing.ServerId, pairing.PlayerId, pairing.PlayerToken, steamLogin.Token, token);\n            await StartFcmAsync(credentials, token);
        }
        catch (OperationCanceledException) { status = "Регистрация отменена"; }
        catch (Exception ex) { lastError = ex.Message; status = "Ошибка подключения"; AddEvent("error", ex.Message); }
    }, token);
    return Results.Accepted("/api/status", new { status = "registration_started" });
});

app.MapPost("/api/pairing/cancel", () =>
{
    pairingCts?.Cancel();
    return Results.Ok(new { cancelled = true });
});

app.MapGet("/api/state", () => Results.Json(new
{
    status, connected = rust is not null, server = serverInfo, time = serverTime,
    map = serverMap, markers = mapMarkers, team = teamInfo, chat = teamChat,
    devices = devices.Select(x => new { id = x.Key, type = x.Value, state = deviceStates.TryGetValue(x.Key, out var state) ? state : null }),
    events = events.ToArray(), lastUpdate, lastError
}));

app.MapPost("/api/refresh", async (CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    try { await RefreshAsync(ct); return Results.Ok(new { updated = lastUpdate }); }
    catch (Exception ex) { lastError = ex.Message; return Results.Problem(ex.Message); }
});

app.MapPost("/api/devices/{id:long}/switch", async (long id, SwitchRequest request, CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    var result = await rust.SetSmartSwitchValueAsync((ulong)id, request.Value, ct);
    return result.IsSuccess ? Results.Ok(new { success = true, state = result.Data }) :
        Results.BadRequest(new { error = result.Error?.Message ?? "Команда отклонена" });
});

app.MapPost("/api/team/chat", async (ChatRequest request, CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    if (string.IsNullOrWhiteSpace(request.Message) || request.Message.Length > 200)
        return Results.BadRequest(new { error = "Сообщение должно содержать 1–200 символов" });
    var result = await rust.SendTeamMessageAsync(request.Message, ct);
    return result.IsSuccess ? Results.Ok(new { success = true }) :
        Results.BadRequest(new { error = result.Error?.Message ?? "Не удалось отправить сообщение" });
});

app.MapPost("/api/disconnect", async () =>
{
    if (rust is not null) { await rust.DisconnectAsync(); rust.Dispose(); rust = null; }
    fcm?.Disconnect(); fcm?.Dispose(); fcm = null;
    status = "Отключено";
    return Results.Ok(new { disconnected = true });
});

// Resume an already paired server on startup without asking for tokens again.
if (File.Exists(credentialsPath) && File.Exists(pairingPath) && File.Exists(authTokenPath))
{
    _ = Task.Run(async () =>
    {
        try
        {
            status = "Восстанавливаю Rust+ соединение…";
            var credentials = CredentialsStore.Load(credentialsPath);
            var pairing = JsonSerializer.Deserialize<PairingRecord>(await File.ReadAllTextAsync(pairingPath));
            if (pairing is null) throw new InvalidDataException("Pairing data is empty");
            await StartFcmAsync(credentials, CancellationToken.None);
            await ConnectPairingAsync(new ServerPairing(pairing.Ip, pairing.Port, pairing.PlayerId, pairing.PlayerToken), CancellationToken.None);
        }
        catch (Exception ex) { lastError = ex.Message; status = "Нужно повторное подключение"; AddEvent("warning", ex.Message); }
    });
}

_ = Task.Run(async () =>
{
    while (true)
    {
        await Task.Delay(TimeSpan.FromSeconds(20));
        try { if (rust is not null) await RefreshAsync(); }
        catch (Exception ex) { lastError = ex.Message; status = "Проблема соединения"; }
    }
});

app.Lifetime.ApplicationStopping.Register(() =>
{
    pairingCts?.Cancel();
    fcm?.Disconnect();
    fcm?.Dispose();
    rust?.Dispose();
});

app.Run();

record SwitchRequest(bool Value);
record ChatRequest(string Message);
record PairingRecord(string ServerId, ulong PlayerId, ulong PlayerToken);
