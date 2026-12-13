# RUSTIFY Bridge 0.4.0

Local Rust+ companion service for the Cloudflare Pages dashboard. It performs native Steam/Rust+ registration, listens for pairing notifications, maintains the Rust+ connection, and exposes a loopback-only API to the website.

## Requirements

- Windows 10/11 x64
- .NET 10 SDK for source mode; the standalone Windows build does not require the SDK
- Google Chrome or Chromium
- Rust+ enabled on the Rust server
- Tailscale on both PC and remote phone/PC (only if remote access is wanted)

## Start

Run `start.bat`. It attempts to configure **Tailscale Serve** on port 8765 if Tailscale is installed, then starts the Bridge. The API itself listens only on `127.0.0.1:8765`.

Tailscale Serve is private to your tailnet. The launcher does not use Funnel. Every device/user with access to this Tailscale tailnet can reach the Bridge, so keep the tailnet limited to your own trusted devices and people; remove unknown devices in the Tailscale admin console. Never expose port 8765 with router port forwarding or a public tunnel.

## Connect from a phone or another PC

1. Install Tailscale on the Rust PC and the remote device.
2. Sign in to the same Tailscale account on both.
3. Start `start.bat` on the Rust PC.
4. On the Rust PC, run `tailscale serve status` and copy the HTTPS address ending in `.ts.net`.
5. Open RUSTIFY on the remote device → Settings.
6. Paste the address into **Protected access from phone / another PC**, then save.
7. Keep Tailscale connected on both devices.

The dashboard sends `X-Rustify-Remote: 1` for remote requests. The Bridge requires a `Tailscale-User-Login` identity header for those requests. Tailscale Serve adds the authenticated identity and removes caller-supplied versions of these identity headers. The Bridge also restricts browser Origin to the RUSTIFY production site.

If the endpoint is not set, the dashboard uses local `127.0.0.1` mode.

## Rust+ registration

Open RUSTIFY, go to Settings and click **Начать подключение**. The registration flow opens Steam sign-in in Chrome. Complete sign-in there. Then open Rust in-game, open the Rust+ menu and choose **Pair with Server**. RUSTIFY receives the pairing notification automatically.

Credentials and pairing values are stored under:

`%LOCALAPPDATA%\RUSTIFY\Bridge\`

They are not stored in the website, browser localStorage, source control, or a remote RUSTIFY server. The Bridge attempts to reconnect on later launches.

## API surface

- `GET /api/health` — Bridge/API version and health
- `GET /api/status` — connection and remote access status
- `GET /api/state` — server, map, markers, team, chat, devices and events
- `POST /api/refresh` — refresh server snapshot
- `POST /api/devices/{id}/switch` — control a paired Smart Switch
- `POST /api/team/chat` — send team chat
- `POST /api/camera/start`, `/api/camera/frame`, `/api/camera/stop` — CCTV stream

## Security

- The API binds to loopback only.
- Browser Origin is restricted to the production RUSTIFY site and local loopback origins.
- Remote requests marked by the dashboard require a Tailscale identity header.
- Tailscale Serve only exposes the service inside your private tailnet; no public Funnel.
- Do not expose port 8765 through port forwarding or another public tunnel.
- Steam password and Steam Guard codes are entered only in the Chrome/Steam flow.
- The local config contains long-lived FCM credentials and the companion auth token. Keep your Windows account private; never commit these files to GitHub.

## Limitations

- The PC and Bridge must remain running for live monitoring.
- Server pairing and pairing each smart device still require in-game confirmation.
- CCTV codes are configured by the player in the in-game Computer Station; enter the exact code once in RUSTIFY.
- Rust+ protocol is reverse-engineered and may change.
