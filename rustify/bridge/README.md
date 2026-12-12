# RUSTIFY Bridge

Local companion service for the Cloudflare Pages website. It is intentionally local-first: Steam/Rust+ credentials remain in the current Windows user profile and are never uploaded to RUSTIFY or GitHub.

## Requirements

- Windows 10/11 (x64)
- .NET 10 SDK
- Google Chrome or Chromium
- Rust+ enabled on the Rust server

## Start

Run `start.bat`. The bridge listens only on `127.0.0.1:8765`.

Open RUSTIFY, go to Settings and start automatic pairing. The bridge opens the Steam sign-in flow in Chrome. Complete Steam sign-in in that browser window, then open Rust in-game, open the Rust+ menu and choose **Pair with Server**. RUSTIFY receives the pairing notification automatically.

After the first successful pairing, credentials and pairing values are stored under:

`%LOCALAPPDATA%\RUSTIFY\Bridge\`

They are not stored in the website, browser localStorage, source control, or a remote RUSTIFY server. The bridge attempts to reconnect on later launches.

## Automatic discovery

- Server name, online count, queue, map, in-game time and wipe metadata
- Server map and map markers
- Team roster and team chat
- Smart Switch, Smart Alarm and Storage Monitor pairing notifications
- Smart Alarm triggers
- Switch controls and team chat messages

## Security

- The HTTP listener binds to loopback only; it is not exposed to the LAN.
- CORS is restricted to the RUSTIFY production origin and localhost.
- Do not expose port 8765 through port forwarding or a tunnel.
- Steam password and Steam Guard codes are entered only in the Chrome/Steam flow.
- The Rust+ config file contains long-lived FCM credentials. Keep your Windows account private.

## Limitations

- The PC and bridge must remain running for live monitoring.
- Server pairing still requires the player to choose Pair with Server in Rust once.
- Camera rendering and advanced CCTV controls are the next integration stage.
- RustPlusApi is an unofficial reverse-engineered implementation and can need updates when Facepunch changes the protocol.
