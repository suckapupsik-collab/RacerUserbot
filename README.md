# RacerUserbot

RacerUserbot is a Telegram username search website, Supabase-backed account system, and optional Telegram linking bot.

## Website

Cloudflare Pages site: https://raceruserbot.pages.dev
Repository: https://github.com/suckapupsik-collab/RacerUserbot

The website is deployed from `web/`. Its main mode automatically generates candidate usernames, checks them through several public sources, and sorts likely available candidates first. A secondary mode can check a user-supplied list. The result is heuristic, not an official Telegram availability guarantee.

## Supabase

Project ref: `sbmjexbqvxaxnlwgivnn`
URL: https://sbmjexbqvxaxnlwgivnn.supabase.co

Initial schema includes profiles, search history, Telegram link challenges, and site settings. Row Level Security is enabled. The profile trigger grants the `founder` role to a verified Supabase Auth user whose email is `suckapupsik@gmail.com`.

### Enable Google OAuth

1. In Supabase Dashboard → Authentication → Sign In / Providers, enable Google and enter the Google OAuth Client ID and Client Secret.
2. In Google Cloud Console, create a Web OAuth client and set this authorized redirect URI:
   `https://sbmjexbqvxaxnlwgivnn.supabase.co/auth/v1/callback`
3. In Supabase Authentication → URL Configuration, set Site URL to `https://raceruserbot.pages.dev` and add redirect URLs `https://raceruserbot.pages.dev/**` and `https://*.raceruserbot.pages.dev/**`.
4. Never put the Google client secret or Supabase service-role key in browser code or commit them to Git.

## Telegram account linking bot

The bot validates the one-time challenge created by the signed-in website user and writes the Telegram user ID to that user's profile.

1. Create a Telegram bot using BotFather and obtain its token.
2. Run `python -m pip install -r bot/requirements.txt`.
3. Set `BOT_TOKEN`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` as private environment variables on the host. Get the service-role key from Supabase Dashboard → Project Settings → API Keys; never expose it to the browser or commit it.
4. Start the bot with `python bot/main.py`.
5. In the website, sign in with Google, press "Привязать Telegram", then send the copied `/start link_...` command to this bot.

Do not deploy the bot with secrets inside source files. Keep the service-role key private.



## Telegram username search bot

The username finder works **without MTProto, API_ID, or API_HASH**. The Mini App and Telegram chat bot use the same server-side candidate generator and multi-source checker. The chat bot uses the official Telegram Bot API only.

### What gets checked

- Telegram public page: `t.me/<username>`
- Telegram mirror: `telegram.me/<username>`
- Public channel preview: `t.me/s/<username>`
- Fragment public username detail/search page (taken, on auction, for sale, sold, or no visible listing)
- Bot API `getChat` as an extra positive signal for public channels/groups when the bot token is configured

The result distinguishes `available` (probable candidate), `occupied`, `collectible`, `unknown`, and `invalid`. Public pages cannot prove registration eligibility. Reserved names and short/collectible handles may not be claimable even when no public profile is visible. The interface therefore labels positive checks as **“Возможно свободен”**, not as a guarantee.

### Deploy the Telegram chat bot

1. Create a separate bot using [@BotFather](https://t.me/BotFather) and copy its bot token.
2. In Cloudflare → Pages → `raceruserbot` → Settings → Variables and Secrets, add one Production Secret:
   - `TG_BOT_TOKEN`
3. Register its webhook. The webhook verification secret is derived automatically as the SHA-256 hex digest of the bot token; no separate secret is needed:

   ```powershell
   $token = 'YOUR_BOT_TOKEN'
   $sha = [System.Security.Cryptography.SHA256]::Create()
   $secret = ([System.BitConverter]::ToString($sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($token)))).Replace('-', '').ToLowerInvariant()
   $body = @{
     url = 'https://raceruserbot.pages.dev/api/username-bot'
     secret_token = $secret
     allowed_updates = @('message', 'callback_query')
     drop_pending_updates = $true
   } | ConvertTo-Json
   Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$token/setWebhook" -ContentType 'application/json' -Body $body
   ```

4. Open `https://raceruserbot.pages.dev/api/username-bot`. The endpoint reports `configured: true` once `TG_BOT_TOKEN` is set.

### Commands

- `/start` — open the menu with automatic search buttons and the Mini App launcher.
- `/search` — generate and check candidates automatically.
- `/search racer` — use `racer` as an optional word stem and generate related candidates.
- `/short` — search short 5–7 character candidates.
- `/help` — show instructions.
- Any ordinary message is treated as an optional generation seed, not as a username to check.

The Mini App opens on automatic search by default: choose a style, length range, and up to 8 candidates per run; the server generates and checks candidates. Manual list checking remains available as a secondary tab. Google sign-in, Telegram account linking, search history, and the admin panel are retained.

Never commit the bot token or Supabase service-role credentials to Git. The existing account-linking bot in `bot/main.py` is a separate process and remains unchanged.
