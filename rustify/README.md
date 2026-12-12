# RUSTIFY

Independent Rust companion dashboard hosted on Cloudflare Pages.

## Automatic Rust+ integration

The website uses the local **RUSTIFY Bridge** in `rustify/bridge/` for the live Rust+ connection. The bridge is a .NET 10 app running on the player's PC; it is required because the browser-only version cannot perform native FCM registration, keep push notifications alive reliably, or acquire the complete Rust+ credentials flow.

### What is automated after first authorization
- Steam sign-in through the native Rust+ registration flow.
- Server pairing notification capture after the player selects **Rust+ → Pair with Server** in game.
- Automatic server reconnection on later Bridge launches.
- Server info, online count, queue, in-game time and map.
- Full map image and map markers.
- Team roster and team chat.
- Automatic discovery of Smart Switch, Smart Alarm and Storage Monitor IDs from FCM pairing notifications.
- Smart-device state registration, Smart Switch control and alarm notifications.
- Automatic refresh every 20 seconds; website polls the local Bridge every 5 seconds.

## Start the Bridge

1. Install .NET 10 SDK and Google Chrome/Chromium.
2. Run `rustify/bridge/start.bat`.
3. Open https://rustify-companion.pages.dev and go to Settings.
4. Click **Начать подключение**, complete Steam sign-in in the Chrome window.
5. In Rust, open Rust+ and select **Pair with Server** once.

The Bridge stores FCM credentials and the companion auth token only under the current Windows user's `%LOCALAPPDATA%\RUSTIFY\Bridge` folder. No Steam password, FCM token, player token or companion auth token is uploaded to Cloudflare Pages, GitHub or RUSTIFY servers.

## Architecture and limitations

- Cloudflare Pages serves the static dashboard.
- The Bridge listens only on `127.0.0.1:8765`; it is not exposed to the LAN.
- The PC and Bridge must remain running for live monitoring.
- The companion auth token expires after about 14 days; if Facepunch rejects it, repeat Steam sign-in.
- Pairing a server and pairing each smart device still require the corresponding in-game Rust+ confirmation.
- CCTV rendering and camera control are the next integration stage.
- Rust+ protocol is unofficial/reverse-engineered and can change.

Protocol implementation uses the MIT-licensed RustPlusApi project. RUSTIFY is independent and is not affiliated with Facepunch Studios.
