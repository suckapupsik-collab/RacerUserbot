# RUSTIFY

Independent Rust companion dashboard.

## Current implementation
- Responsive RustInfo-inspired dashboard.
- Browser-side Rust+ Companion Relay connection.
- Reads server info, in-game time, map image, map markers, team roster and team chat.
- Smart Switch on/off requests by entity ID.
- Local map markers, player watchlist and team notes.
- Pairing credentials are kept in page memory only and are not written to localStorage or sent to a RUSTIFY backend.

## Rust+ connection requirements
The browser client needs:
- Server ID from the in-game pairing notification.
- Player ID (Steam64).
- Player Token from the pairing notification.
- Rust+ Auth Token obtained by signing into Rust+ with Steam.

The auth token is a secret and typically expires after about 14 days. Never share it in chat or commit it to source control. The WebSocket connection is opened directly to Facepunch's companion relay from the user's browser; it remains active only while the page is open.

## Current limitations
- Pairing/auth-token acquisition is not automated yet.
- CCTV live video is not implemented.
- Long-running background monitoring is not available while the browser is closed.
- Credentials are intentionally not persisted; reconnect after reloading the page.
- Rust+ is an unofficial, undocumented protocol and may change.

Protocol schema adapted from liamcottle/rustplus.js (MIT). RUSTIFY is independent and not affiliated with Facepunch Studios.
