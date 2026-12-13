using System.Collections.Concurrent;
using System.Text.Json;
using RustPlusApi;
using RustPlusApi.Fcm;
using RustPlusApi.Fcm.Data;
using RustPlusApi.Fcm.Registration;
using RustPlusApi.Camera;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls("http://127.0.0.1:8765");
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins("https://rustify-companion.pages.dev", "http://localhost:8765", "http://127.0.0.1:8765")
        .AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();
var events = new ConcurrentQueue<object>();

string lastRemoteIdentity = "";
app.Use(async (context, next) =>
{
    var origin = context.Request.Headers["Origin"].ToString();
    var allowedOrigin = string.IsNullOrEmpty(origin) ||
        origin == "https://rustify-companion.pages.dev" ||
        origin == "http://localhost:8765" ||
        origin == "http://127.0.0.1:8765";

    if (!allowedOrigin)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new { error = "Origin запрещён политикой безопасности RUSTIFY" });
        return;
    }

    var remoteRequested = context.Request.Headers["X-Rustify-Remote"] == "1";
    var identity = context.Request.Headers["Tailscale-User-Login"].ToString();

    if (remoteRequested && !HttpMethods.IsOptions(context.Request.Method) &&
        string.IsNullOrWhiteSpace(identity))
    {
        context.Response.StatusCode = StatusCodes.Status401Unauthorized;
        await context.Response.WriteAsJsonAsync(new { error = "Нет подтверждённой Tailscale identity. Открой RUSTIFY через приватный Tailscale Serve." });
        return;
    }

    // Serve strips caller-supplied identity headers and injects the authenticated
    // tailnet identity. Record every request that arrived through the private proxy.
    if (!string.IsNullOrWhiteSpace(identity) && identity != lastRemoteIdentity)
    {
        lastRemoteIdentity = identity;
        AddEvent("remote-access", "Доступ по Tailscale: " + identity);
    }

    if (context.Request.Headers.ContainsKey("Access-Control-Request-Private-Network"))
        context.Response.Headers["Access-Control-Allow-Private-Network"] = "true";
    await next();
});
app.UseCors();

var dataDir = Path.Combine(
    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
    "RUSTIFY", "Bridge");
Directory.CreateDirectory(dataDir);
var credentialsPath = Path.Combine(dataDir, "rustplus.config.json");
var pairingPath = Path.Combine(dataDir, "server-pairing.json");
var authTokenPath = Path.Combine(dataDir, "companion-auth.txt");

RustPlus? rust = null;
RustPlusFcm? fcm = null;
CameraController? cameraController = null;
CameraRenderer? cameraRenderer = null;
byte[]? cameraPng = null;
string activeCameraId = "";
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
CancellationTokenSource? pairingCts = null;
Task? pairingTask = null;
PairingRecord? currentPairing = null;
string? currentAuthToken = null;
var reconnectGate = new SemaphoreSlim(1, 1);
var refreshGate = new SemaphoreSlim(1, 1);

void AddEvent(string kind, string message)
{
    events.Enqueue(new { kind, message, at = DateTimeOffset.UtcNow });
    while (events.Count > 100) events.TryDequeue(out _);
}

async Task RefreshAsync(CancellationToken ct = default)
{
    await refreshGate.WaitAsync(ct);
    try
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

    }
    finally { refreshGate.Release(); }
    lastUpdate = DateTimeOffset.UtcNow;
}

async Task ConnectPairingAsync(Guid serverId, ulong playerId, int playerToken, string authToken, CancellationToken ct)
{
    if (cameraController is not null)
    {
        await cameraController.DisposeAsync();
        cameraController = null;
        cameraRenderer = null;
        cameraPng = null;
        activeCameraId = "";
    }

    if (rust is not null)
    {
        await rust.DisconnectAsync();
        rust.Dispose();
    }

    var saved = new PairingRecord(serverId.ToString(), playerId, playerToken);
    currentPairing = saved;
    currentAuthToken = authToken;
    await File.WriteAllTextAsync(pairingPath, JsonSerializer.Serialize(saved), ct);
    await File.WriteAllTextAsync(authTokenPath, authToken, ct);

    rust = new RustPlus(new CompanionConnection(serverId, authToken, playerId, playerToken));
    await rust.ConnectAsync(ct);

    rust.OnTeamChatReceived += (_, _) => AddEvent("team-chat", "Новое сообщение команды");
    rust.OnTeamChanged += (_, _) => AddEvent("team", "Состав команды изменился");
    rust.OnEntityChanged += (_, e) => AddEvent("entity", $"Изменилось устройство #{e.Id}");

    await RefreshAsync(ct);
    var name = serverInfo?.GetType().GetProperty("Name")?.GetValue(serverInfo)?.ToString() ?? "Rust сервер";
    status = "Подключено · " + name;
    lastError = "";
    AddEvent("connected", "Rust+ сервер подключён");
}

async Task RegisterDeviceAsync(ulong id, string kind)
{
    devices[id] = kind;
    if (rust is null) return;

    try
    {
        if (kind == "Storage Monitor")
        {
            var result = await rust.GetStorageMonitorInfoAsync(id);
            if (result.IsSuccess && result.Data is not null) deviceStates[id] = result.Data;
        }
        else
        {
            var result = await rust.GetSmartDeviceInfoAsync(id);
            if (result.IsSuccess && result.Data is not null) deviceStates[id] = result.Data;
        }
    }
    catch (Exception ex)
    {
        AddEvent("warning", $"Устройство #{id}: {ex.Message}");
    }
}

async Task StartFcmAsync(Credentials credentials, CancellationToken ct)
{
    fcm?.Disconnect();
    fcm?.Dispose();

    fcm = new RustPlusFcm(credentials);
    fcm.OnSmartSwitchPairing += (_, e) =>
    {
        if (e.Data is ulong id)
        {
            _ = RegisterDeviceAsync(id, "Smart Switch");
            AddEvent("device", $"Найден Smart Switch #{id}");
        }
    };
    fcm.OnSmartAlarmPairing += (_, e) =>
    {
        if (e.Data is ulong id)
        {
            _ = RegisterDeviceAsync(id, "Smart Alarm");
            AddEvent("device", $"Найден Smart Alarm #{id}");
        }
    };
    fcm.OnStorageMonitorPairing += (_, e) =>
    {
        if (e.Data is ulong id)
        {
            _ = RegisterDeviceAsync(id, "Storage Monitor");
            AddEvent("device", $"Найден Storage Monitor #{id}");
        }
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

app.MapGet("/api/health", () => Results.Json(new
{
    app = "RUSTIFY Bridge",
    version = "0.4.0",
    api = "RustPlusApi",
    secureRemote = "Tailscale Serve",
    localOnlyOrigin = true,
    connected = rust is not null,
    now = DateTimeOffset.UtcNow
}));

app.MapGet("/api/status", () => Results.Json(new
{
    status,
    connected = rust is not null,
    pairing = pairingTask is { IsCompleted: false },
    remoteAccess = new { enabled = true, lastIdentity = lastRemoteIdentity, mode = "Tailscale Serve · private tailnet" },
    lastError,
    lastUpdate,
    server = serverInfo
}));

app.MapPost("/api/pairing/start", (CancellationToken _) =>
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
            var credentials = await registration.AcquireCredentialsAsync(token);
            var steamLogin = await registration.RegisterWithRustPlusAsync(credentials, cancellationToken: token);
            CredentialsStore.Save(credentialsPath, credentials);

            status = "Ожидаю Pair with Server в игре";
            using var listener = new PairingListener(credentials);
            var pairing = await listener.WaitForServerPairingAsync(token);

            await ConnectPairingAsync(
                pairing.ServerId, pairing.PlayerId, pairing.PlayerToken, steamLogin.Token, token);
            await StartFcmAsync(credentials, token);
        }
        catch (OperationCanceledException)
        {
            status = "Регистрация отменена";
        }
        catch (Exception ex)
        {
            lastError = ex.Message;
            status = "Ошибка подключения";
            AddEvent("error", ex.Message);
        }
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
    status,
    connected = rust is not null,
    server = serverInfo,
    time = serverTime,
    map = serverMap,
    markers = mapMarkers,
    team = teamInfo,
    chat = teamChat,
    camera = new { active = cameraController is not null, cameraId = activeCameraId, ready = cameraPng is not null },
    devices = devices.Select(x => new
    {
        id = x.Key,
        type = x.Value,
        state = deviceStates.TryGetValue(x.Key, out var state) ? state : null
    }),
    events = events.ToArray(),
    lastUpdate,
    lastError
}));

app.MapPost("/api/refresh", async (CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    try
    {
        await RefreshAsync(ct);
        return Results.Ok(new { updated = lastUpdate });
    }
    catch (Exception ex)
    {
        lastError = ex.Message;
        return Results.Problem(ex.Message);
    }
});

app.MapPost("/api/devices/{id:long}/switch", async (long id, SwitchRequest request, CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    if (!devices.TryGetValue((ulong)id, out var kind) || kind != "Smart Switch")
        return Results.BadRequest(new { error = "Этот ID не зарегистрирован как Smart Switch" });

    var result = await rust.SetSmartSwitchValueAsync((ulong)id, request.Value, ct);
    return result.IsSuccess
        ? Results.Ok(new { success = true, state = result.Data })
        : Results.BadRequest(new { error = result.Error?.Message ?? "Команда отклонена" });
});

app.MapPost("/api/team/chat", async (ChatRequest request, CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    if (string.IsNullOrWhiteSpace(request.Message) || request.Message.Length > 200)
        return Results.BadRequest(new { error = "Сообщение должно содержать 1–200 символов" });

    var result = await rust.SendTeamMessageAsync(request.Message, ct);
    return result.IsSuccess
        ? Results.Ok(new { success = true })
        : Results.BadRequest(new { error = result.Error?.Message ?? "Не удалось отправить сообщение" });
});

app.MapPost("/api/camera/start", async (CameraStartRequest request, CancellationToken ct) =>
{
    if (rust is null) return Results.Conflict(new { error = "Rust+ не подключён" });
    if (string.IsNullOrWhiteSpace(request.CameraId) || request.CameraId.Length > 64)
        return Results.BadRequest(new { error = "Укажи код CCTV камеры из Computer Station" });

    if (cameraController is not null) await cameraController.DisposeAsync();
    cameraPng = null;
    var response = await CameraController.SubscribeAsync(rust, request.CameraId.Trim(), cancellationToken: ct);
    if (!response.IsSuccess || response.Data is null)
        return Results.BadRequest(new { error = response.Error?.Message ?? "Не удалось подключиться к камере" });

    cameraController = response.Data;
    activeCameraId = request.CameraId.Trim();
    var renderer = new CameraRenderer(cameraController.Info.Width, cameraController.Info.Height);
    cameraRenderer = renderer;
    cameraController.OnFrameReceived += (_, frame) =>
    {
        try
        {
            renderer.AddRays(frame);
            cameraPng = renderer.Render();
        }
        catch (Exception ex) { AddEvent("camera-warning", ex.Message); }
    };

    return Results.Ok(new
    {
        cameraId = activeCameraId,
        width = cameraController.Info.Width,
        height = cameraController.Info.Height,
        isPtz = cameraController.IsPtzCamera,
        isTurret = cameraController.IsAutoTurret,
        isDrone = cameraController.IsDrone
    });
});

app.MapGet("/api/camera/status", () => Results.Json(new
{
    active = cameraController is not null,
    cameraId = activeCameraId,
    ready = cameraPng is not null
}));

app.MapGet("/api/camera/frame", () =>
    cameraPng is null ? Results.NoContent() : Results.File(cameraPng, "image/png"));

app.MapPost("/api/camera/stop", async () =>
{
    if (cameraController is not null) await cameraController.DisposeAsync();
    cameraController = null;
    cameraRenderer = null;
    cameraPng = null;
    activeCameraId = "";
    return Results.Ok(new { stopped = true });
});

app.MapPost("/api/disconnect", async () =>
{
    if (cameraController is not null) await cameraController.DisposeAsync();
    cameraController = null;
    cameraRenderer = null;
    cameraPng = null;
    activeCameraId = "";

    if (rust is not null)
    {
        await rust.DisconnectAsync();
        rust.Dispose();
        rust = null;
    }

    fcm?.Disconnect();
    fcm?.Dispose();
    fcm = null;
    status = "Отключено";
    return Results.Ok(new { disconnected = true });
});

// Restore the last paired server automatically on later launches.
if (File.Exists(credentialsPath) && File.Exists(pairingPath) && File.Exists(authTokenPath))
{
    _ = Task.Run(async () =>
    {
        try
        {
            status = "Восстанавливаю Rust+ соединение…";
            var credentials = CredentialsStore.Load(credentialsPath);
            var pairing = JsonSerializer.Deserialize<PairingRecord>(await File.ReadAllTextAsync(pairingPath))
                ?? throw new InvalidDataException("Pairing data is empty");
            var authToken = await File.ReadAllTextAsync(authTokenPath);

            await ConnectPairingAsync(
                Guid.Parse(pairing.ServerId), pairing.PlayerId, pairing.PlayerToken, authToken, CancellationToken.None);
            await StartFcmAsync(credentials, CancellationToken.None);
        }
        catch (Exception ex)
        {
            lastError = ex.Message;
            status = "Нужно повторное подключение";
            AddEvent("warning", ex.Message);
        }
    });
}

_ = Task.Run(async () =>
{
    while (true)
    {
        await Task.Delay(TimeSpan.FromSeconds(20));
        try
        {
            if (rust is not null) await RefreshAsync();
        }
        catch (Exception ex)
        {
            lastError = ex.Message;
            status = "Проблема соединения · пробую переподключиться";
            AddEvent("reconnect", "Потеряно соединение Rust+: " + ex.Message);

            if (currentPairing is not null && !string.IsNullOrWhiteSpace(currentAuthToken))
            {
                try
                {
                    await reconnectGate.WaitAsync();
                    try
                    {
                        if (rust is null || status.StartsWith("Проблема соединения", StringComparison.Ordinal))
                        {
                            status = "Переподключение к Rust+…";
                            await ConnectPairingAsync(
                                Guid.Parse(currentPairing.ServerId),
                                currentPairing.PlayerId,
                                currentPairing.PlayerToken,
                                currentAuthToken!,
                                CancellationToken.None);
                        }
                    }
                    finally { reconnectGate.Release(); }
                }
                catch (Exception reconnectError)
                {
                    lastError = reconnectError.Message;
                    status = "Не удалось переподключиться · повтор через 20 секунд";
                    AddEvent("reconnect-error", reconnectError.Message);
                }
            }
        }
    }
});

app.Lifetime.ApplicationStopping.Register(() =>
{
    pairingCts?.Cancel();
    fcm?.Disconnect();
    fcm?.Dispose();
    rust?.Dispose();
    if (cameraController is not null) _ = cameraController.DisposeAsync();
});

app.Run();

record CameraStartRequest(string CameraId);
record SwitchRequest(bool Value);
record ChatRequest(string Message);
record PairingRecord(string ServerId, ulong PlayerId, int PlayerToken);
