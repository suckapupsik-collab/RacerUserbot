# RUSTIFY

RUSTIFY is a public Rust companion toolkit. Visitors open the website in a browser; no desktop agent, mobile app, extension, account, or installation is required.

## Public features

- Live Rust server catalogue with search, filters, online counts, queues, wipe dates, seven-day population data, and favourites.
- Raid calculator backed by current game data.
- Searchable item database with crafting recipes, blueprint costs, stats, and recycling information.
- Browser-based map image viewer with personal markers saved on the visitor's device.
- Electricity planner for device load, supply headroom, and battery runtime estimates.
- CCTV code directory, including map-specific code formats and personal saved codes.
- Team checklist and notes. A share link contains a snapshot of the plan; it is not a live collaborative workspace.

## Data

Public server, wipe, item, and raid data is read from the free Rustly API:
- API documentation: https://rustly.com/developers/api/
- Website: https://rustly.com/

Rustly's published terms allow free commercial and non-commercial use and require a link to rustly.com where its data is displayed. The API is read-only, browser-accessible, cached at the edge, and limited to 60 cache-miss requests per minute per IP without an API key. RUSTIFY caches repeated requests in the browser to avoid unnecessary calls.

## Privacy and limitations

Local map images, map markers, favourites, team notes, and planner settings stay in that browser/device. The team share link is an encoded snapshot; do not put private information in it.

Anonymous visitors cannot access a player's private Rust+ map, live team positions/chat, smart-device controls, or CCTV video feeds. Those features require Rust+ account authorisation and in-game server/device pairing. RUSTIFY does not ask visitors for Steam passwords or Rust+ tokens and does not pretend those private features are available publicly.

The public site intentionally does not ship or require the optional Windows Bridge, Tailscale, Steam sign-in, or a separate app.

RUSTIFY is an independent fan project and is not affiliated with Facepunch Studios.


## Local checks

Run `npm test` to validate the JavaScript syntax with Node.js before building. Run `npm run build` to create the static site in `dist/`.
