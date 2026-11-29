# RacerUserbot

RacerUserbot is a Telegram username search website, Supabase-backed account system, and optional Telegram linking bot.

## Website

Cloudflare Pages site: https://raceruserbot.pages.dev
Repository: https://github.com/suckapupsik-collab/RacerUserbot

The website is deployed from `web/`. It accepts usernames to check rather than generating usernames. The Pages Function in `functions/api/check.js` inspects Telegram's public page and deliberately returns `unknown` when it cannot determine a result. Its "possibly available" status is heuristic, not an official Telegram availability guarantee.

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

The Telegram bot checker is a separate webhook endpoint at:

`https://raceruserbot.pages.dev/api/username-bot`

It uses the Telegram MTProto method `contacts.resolveUsername` through the pinned `teleproto` package. The existing account-linking bot in `bot/main.py` remains unchanged. Use a **separate bot token** for the username checker so its webhook does not conflict with the existing polling bot.

### Configure the checker

1. Create a new bot with [@BotFather](https://t.me/BotFather) and copy its token.
2. Get `api_id` and `api_hash` from [my.telegram.org](https://my.telegram.org).
3. In Cloudflare Dashboard → Workers & Pages → `raceruserbot` → Settings → Variables and Secrets, add these as **Secrets** for Production:
   - `TG_BOT_TOKEN`
   - `TG_API_ID`
   - `TG_API_HASH`
   - `TG_WEBHOOK_SECRET` (random 32+ character value using only letters, digits, underscore or hyphen)
4. Register the webhook using the Bot API (keep the token and secret private):
   `https://api.telegram.org/bot<TG_BOT_TOKEN>/setWebhook`
   Send JSON body:
   ```json
   {
     "url": "https://raceruserbot.pages.dev/api/username-bot",
     "secret_token": "<TG_WEBHOOK_SECRET>",
     "allowed_updates": ["message", "callback_query"],
     "drop_pending_updates": true
   }
   ```
5. Open `https://raceruserbot.pages.dev/api/username-bot`. The JSON health result should report `"configured": true`.

### Bot commands

- `/start` — show the menu.
- `/check name1 name2` — check up to 10 usernames.
- `/generate [prefix]` — generate and check candidate names.
- Send a list of usernames separated by spaces, commas, or new lines.

A positive result means Telegram returned `USERNAME_NOT_OCCUPIED` at the time of the check. It is a snapshot, not a guarantee that the name can be registered: availability can change, and collectible/reserved names or other restrictions may apply. FloodWait and ambiguous errors are never reported as free.

Never commit bot tokens, API hashes, webhook secrets, or Supabase service-role credentials to Git.
