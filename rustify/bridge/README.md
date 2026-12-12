# RUSTIFY Bridge

Local Rust+ companion service for the Cloudflare Pages dashboard. It performs native Steam/Rust+ registration, listens for pairing notifications, maintains the Rust+ connection, and exposes a loopback-only API to the website.

## Requirements

- Windows 10/11 x64
- .NET 10 SDK for source mode; the standalone Windows build does not require the SDK
- Google Chrome or Chromium
- Rust+ enabled on the Rust server

## Start

Run `start.bat`. The bridge listens only on `http://127.0.0.1:8765`. The standalone artifact includes a self-contained executable.

Open RUSTIFY, go to Settings and click **Начать подключение**. The registration flow opens Steam sign-in in Chrome. Complete sign-in there. Then open Rust in-game, open the Rust+ menu and choose **Pair with Server**. RUSTIFY receives the pairing notification automatically.

After the first successful pairing, credentials and pairing values are stored under:

`%LOCALAPPDATA%\RUSTIFY\Bridge\`

They are not stored in the website, browser localStorage, source control, or a remote RUSTIFY server. The Bridge attempts to reconnect on later launches.

## Automatic discovery

- Server name, online count, queue, map, in-game time and wipe metadata
- Server map and map markers
- Team roster and team chat
- Smart Switch, Smart Alarm and Storage Monitor pairing notifications
- Smart Alarm triggers and Smart Switch control
- Live CCTV ray-stream rendering using RustPlusApi.Camera

## CCTV codes

CCTV codes are configured by the player in the in-game Computer Station. The Rust+ API does not provide a complete list of those user-defined codes. Enter the exact, case-sensitive code in the RUSTIFY Cameras section; after that, the Bridge manages the live camera subscription and rendering.

## Security

- HTTP listener binds to loopback only; it is not exposed to the LAN.
- CORS is restricted to the RUSTIFY production origin and localhost.
- Do not expose port 8765 through port forwarding or a tunnel.
- Steam password and Steam Guard codes are entered only in the Chrome/Steam flow.
- The local config contains long-lived FCM credentials and the companion auth token. Keep your Windows account private; never commit these files to GitHub.
- The companion auth token expires after about 14 days. Repeat Steam sign-in if Facepunch rejects it.

## Limitations

- The PC and Bridge must remain running for live monitoring.
- Server pairing and pairing each smart device still require in-game confirmation.
- RustPlusApi is an unofficial reverse-engineered implementation and can need updates when Facepunch changes the protocol.
