# RUSTIFY

Rust companion dashboard hosted on Cloudflare Pages, connected to the Rust+ Companion API through the local RUSTIFY Bridge.

## Rust+ API integration

The Windows Bridge uses the community-maintained `RustPlusApi` .NET packages — the same reverse-engineered Rust+ Companion protocol used by the official companion app. It supports server info, time, map, map markers, team and clan chat, Smart Switch/Alarm/Storage Monitor, FCM notifications and CCTV camera streaming.

There is no official public REST API that exposes all live Rust server data. RUSTIFY uses the Rust+ companion protocol and requires the player's normal Steam/Rust+ authorization and in-game pairing.

## Secure remote access (private, not public)

RUSTIFY uses **Tailscale Serve** to expose the Bridge only to devices in the same private Tailscale network.

1. Install Tailscale on the Windows PC running Rust and on the phone/other client.
2. Sign in to the same Tailscale account on both devices.
3. Start the Bridge with `start.bat`. It runs `tailscale serve --bg 8765` when Tailscale is installed.
4. Copy the HTTPS `*.ts.net` address shown by `tailscale serve status`.
5. On each remote device, open RUSTIFY → Settings and paste that address into **Protected access from phone / another PC**.
6. Save. The site sends a remote-access marker; the Bridge requires the authenticated `Tailscale-User-Login` identity header added by Tailscale Serve.

**Private access only:** the script uses Tailscale Serve, never Funnel. Do not enable Funnel, port-forward 8765, or publish the Bridge directly to the Internet. Keep your Tailscale tailnet limited to devices and people you trust. Tailscale identity headers are added by Serve and caller-supplied identity headers are stripped by the proxy.

If Tailscale is not installed, the Bridge still works locally at `http://127.0.0.1:8765`.

## Automatic Rust+ integration

After first Steam/Rust+ authorization and in-game server pairing, the Bridge automatically reconnects and collects:
- Server name, online count, queue, map, in-game time and wipe metadata
- Full server map and map markers
- Team roster and team chat
- Smart Switch, Smart Alarm and Storage Monitor pairing notifications
- Device state snapshots, Smart Switch control and alarm notifications
- Live CCTV ray-stream rendering after entering the camera's configured code

The site polls the Bridge every 5 seconds; the Bridge refreshes server data every 20 seconds.

## Start the Bridge

1. Download the Windows Bridge artifact from the [GitHub Actions workflow](https://github.com/suckapupsik-collab/RacerUserbot/actions/workflows/rustify-bridge.yml).
2. Extract the ZIP and run `start.bat`.
3. Open https://rustify-companion.pages.dev and go to Settings.
4. Click **Начать подключение**, complete Steam sign-in in the Chrome window.
5. In Rust, open Rust+ and select **Pair with Server** once.

The Bridge stores FCM credentials and the companion auth token only under the current Windows user's `%LOCALAPPDATA%\RUSTIFY\Bridge` folder. No Steam password, FCM token, player token or companion auth token is uploaded to Cloudflare Pages, GitHub or RUSTIFY servers.

## Limitations

- The PC and Bridge must remain running for live monitoring.
- Server pairing and pairing each smart device still require the corresponding in-game confirmation.
- CCTV codes are user-configured in the Computer Station; Rust+ does not expose a complete list of those codes, so the exact code must be entered once.
- The companion auth token expires after about 14 days; repeat Steam sign-in if Facepunch rejects it.
- Rust+ protocol is unofficial/reverse-engineered and can change.

RUSTIFY is independent and is not affiliated with Facepunch Studios.
