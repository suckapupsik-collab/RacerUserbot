# RUSTIFY

Independent Rust companion dashboard hosted on Cloudflare Pages.

## Automatic Rust+ integration

The website uses the local **RUSTIFY Bridge** in `rustify/bridge/` for the live Rust+ connection. The Bridge is a .NET 10 app running on the player's PC; it performs native FCM registration, receives pairing notifications and maintains the companion connection.

### Automatically collected after first authorization
- Steam/Rust+ registration through the native flow.
- Server pairing notification after **Rust+ → Pair with Server** is selected in game.
- Automatic server reconnection on later Bridge launches.
- Server name, online count, queue, map, in-game time and wipe metadata.
- Full server map and map markers.
- Team roster and team chat.
- Smart Switch, Smart Alarm and Storage Monitor discovery from FCM pairing notifications.
- Device state snapshots, Smart Switch control and alarm notifications.
- Live CCTV ray-stream rendering after entering the camera's configured code.

The site polls the Bridge every 5 seconds; the Bridge refreshes server data every 20 seconds.

## Start the Bridge

1. Download the Windows Bridge artifact from the [GitHub Actions workflow](https://github.com/suckapupsik-collab/RacerUserbot/actions/workflows/rustify-bridge.yml).
2. Extract the ZIP and run `start.bat`.
3. Open https://rustify-companion.pages.dev and go to Settings.
4. Click **Начать подключение**, complete Steam sign-in in the Chrome window.
5. In Rust, open Rust+ and select **Pair with Server** once.

The Bridge stores FCM credentials and the companion auth token only under the current Windows user's `%LOCALAPPDATA%\RUSTIFY\Bridge` folder. No Steam password, FCM token, player token or companion auth token is uploaded to Cloudflare Pages, GitHub or RUSTIFY servers.

## Architecture and limitations

- Cloudflare Pages serves the static dashboard.
- The Bridge listens only on `127.0.0.1:8765`; it is not exposed to the LAN.
- The PC and Bridge must remain running for live monitoring.
- The companion auth token expires after about 14 days; repeat Steam sign-in if Facepunch rejects it.
- Pairing a server and each smart device still require the corresponding in-game Rust+ confirmation.
- CCTV codes are user-configured in the Computer Station; Rust+ does not expose a complete list of those codes, so the exact code must be entered once.
- Rust+ protocol is unofficial/reverse-engineered and can change.

Protocol implementation uses the MIT-licensed RustPlusApi project. RUSTIFY is independent and is not affiliated with Facepunch Studios.
