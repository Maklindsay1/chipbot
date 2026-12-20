# ChipBot

Free, open-source AI teammates. Give a bot a name and a job. ChipBot gives it its own
Linux computer with a browser, files and a terminal. Chat with it like a coworker. It
asks for your approval before risky steps.

![The office](shots/office.png)

![A bot at work](shots/bot-desktop.png)

## What is in this build

### The app frame

- Three panes: bot roster, chat, bot details. Same design on desktop and phone.
- Light, dark and follow-the-system themes, stored per browser.
- Command palette on `Cmd/Ctrl+K` (search bots, jump to pages, run commands).
- Shortcuts: new bot `Cmd/Ctrl+N`, bot list `Cmd/Ctrl+B`, shortcuts `Cmd/Ctrl+/`,
  settings `Cmd/Ctrl+,`.
- Pinned bots sit at the top of the roster. Each bot keeps its own avatar colour and shape.
- Per-bot details pane: computer, task board, name, job, avatar, state.
- Live voice: tap the mic, allow the microphone once, then talk. Your words become a message
  and the bot reads its answer aloud. The mic pauses while it speaks.
- Find in a chat with `Ctrl/Cmd+F`. Copy any message. Attach files up to 15 MB.
- Library page: every file a bot made, with one-click download.
- Skills: a saved method you can insert in chat with one tap.
- Installable on a phone as a home-screen app (manifest, icons, service worker, safe areas).

Phase 1 — office, chat, model router, bot computers, live desk view:

- Accounts with email and password, cookie sessions, SQLite data.
- Bots with a name, a job and a status. One `bots` table, one workspace per bot.
- Chat with any bot. The bot plans, uses tools, reports back.
- One model router for Gemini, Groq, OpenRouter `:free`, Cloudflare Workers AI,
  Z.AI GLM Flash, local Ollama and a built-in demo model.
- Per-provider keys from env vars or per-user BYOK (encrypted, never shared).
  Provider uptime, speed and daily quota are tracked. On 429/402/5xx/timeout it
  retries the next provider. Cheap models for small steps, strong models for hard ones.
- Live desk view: browser page, terminal output, files and status, streamed over SSE.
  In Docker mode it also shows real screen frames.

Phase 2 — actions and approvals:

- Tools: write/read/list files, run shell, browse the web, remember/recall, plan a task.
- Risky tools (email, Slack, Notion, calendar, destructive shell) create an approval.
  The task moves to **Needs you** and the bot pauses until you approve or deny.
- Approval cards offer Allow once, Deny and Always allow. Always allow adds a rule in
  Settings → Approvals, where you can remove it again.
- Stop any run from the composer. Copy any message with one tap.
- Task board: To do / Working / Needs you / Done, with drag and drop.

Phase 3 — routines and connectors:

- Routines: save a task once, pick a schedule, the bot repeats it. Run now, pause, delete.
- Gmail connector with real Google sign-in. After you connect, the bot can send mail
  (with your approval) and search your inbox.
- Google Calendar, Slack and Notion stay in mock mode. Mock actions are logged and never
  leave the app, and the UI says “mock” instead of showing a fake live state.
- Memory: the bot saves facts and preferences; you can add and remove them in Settings.

Phase 4 — running it for real:

- Password reset by email, daily routine summary by email, sign out on every device.
- Account export (JSON), approval history (CSV) and real account deletion.
- Answers stream word by word. Older turns are compressed into a summary, so long
  chats keep their context.
- Server speech-to-text for browsers without a voice service (Firefox, some Safari
  builds). It uses a Groq key and the record button in the live voice sheet.
- The bot can look at its own screen with a vision model (`see_screen`, Docker mode).
- Pro plan through Stripe Checkout, with a signed webhook. Free if not configured.
- Inbound API: any tool can send a message to a bot with a bearer token.
- Five protocol checks on `/api/evals` and `npm run evals`. They test plumbing only.
- Daily SQLite backups (last 7 kept) and an error log in Settings, Computer.
- Three starter bots on the empty office page.
- Store pack in `docs/store/README.md`: TWA steps, Data safety answers, listing text.

Not built yet:

- Shared bots for teams: roles, guest access and per-member audit. Today one account
  owns its bots. Approval history is exported per account.
- Slack and Teams chat entrypoints. The inbound API covers custom tools; a Slack app
  needs its own OAuth flow.
- Postgres. All SQL lives in `src/lib` for a later port.
- Store-published builds. The pack in `docs/store` lists the steps; the wrapper and the
  store account are yours to make.

## Voice and store builds

Voice uses the real device microphone. The browser asks for permission the first time,
and the app calls `getUserMedia` and the Web Speech API directly. It works on Chrome for
Android and on desktop Chrome, Edge and Safari over HTTPS.

For a Play Store build (Trusted Web Activity or a Capacitor wrap), declare these in the
Android manifest so the system prompt appears:

```xml
<uses-permission android:name="android.permission.RECORD_AUDIO" />
```

Store review also needs a public privacy page. It is served at `/privacy`.

What works without any third-party account: chat, tools, approvals, tasks, routines,
memory, files, voice, themes, the PWA install. The demo model answers when no provider
key is set. To go live for clients, add one provider key (for example `GEMINI_API_KEY`)
and, for real Gmail, follow the section below. Calendar, Slack and Notion stay mock.

## Gmail connector (real Google sign-in)

1. In Google Cloud Console make a project, enable the **Gmail API**, then open
   **APIs & Services → OAuth consent screen** and add your own address as a test user.
2. Create **Credentials → OAuth client ID → Web application**. Add this redirect URI:
   `http://localhost:3000/api/connectors/gmail/callback`
   (use your real domain in production).
3. Put the client id and secret in `.env`:

```bash
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
# only if the public URL differs from the request host:
# GOOGLE_REDIRECT_URI=https://your-domain/api/connectors/gmail/callback
# set this when a proxy hides the public host from the server:
# CHIPBOT_URL=https://your-domain
```

4. Restart the app. Open **Settings → Apps**, then **Connect Google** on the Gmail row.
   After the consent screen the row turns green with “live” and shows the signed-in address.

ChipBot asks for two Gmail scopes only: `gmail.send` and `gmail.readonly`. Tokens are
encrypted with AES-256-GCM (`CHIPBOT_SECRET`). **Disconnect** revokes the token at Google
and puts the connector back to mock. Every send still needs your approval.

The callback route checks the one-time `state` value (10 minutes, single use) and the
signed-in user, so a link cannot connect Gmail to another account.

Until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set, the Apps tab says so and the
button stays disabled. No connector ever pretends to be live.

## Email, billing, backups and API

| Feature | Needs | Without it |
| --- | --- | --- |
| Password reset, daily summary | `RESEND_API_KEY`, `CHIPBOT_MAIL_FROM` | The reset page says email is not set up. Nothing is sent. |
| Pro plan | `STRIPE_SECRET_KEY`, `STRIPE_PRICE_PRO`, `STRIPE_WEBHOOK_SECRET` | Settings, Account says billing is not set up. |
| Backups | nothing (on by default) | `CHIPBOT_BACKUPS=off` turns them off. |
| Inbound API | a token made in Settings, Developers | No token, no access. |

Email uses Resend (one HTTPS call). Stripe uses hosted Checkout, so ChipBot never
sees a card. The webhook is `/api/billing/webhook` and needs the raw body, which the
route reads itself.

Backups go to `.chipbot/backups/` once a day, and `npm run backup` makes one on
demand. They copy the database only. Copy the whole data folder for bot files.

Inbound API example:

```bash
curl -X POST https://your-domain/api/hooks \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"message":"What needs a reply in my inbox?"}'
```

The token is shown once. The server keeps only a SHA-256 hash of it.

## Protocol checks

These five checks test the plumbing, not the intelligence. They confirm that the
model still replies in the JSON protocol and picks the right tool. They do not
measure whether an answer is correct, useful or well written. Do not use them as
a quality score, and do not use the demo model as evidence of quality: it is a
rule-based stand-in that fails most of them on purpose.

After a model or prompt change, check that the JSON protocol still works:

```bash
CHIPBOT_URL=http://localhost:3000 \
CHIPBOT_EVAL_EMAIL=you@example.com \
CHIPBOT_EVAL_PASSWORD=your-password \
  npm run evals
```

Five checks: a spoken answer, plan a task, save a memory, list files, send mail.
The same checks run from Settings, Developers. The exit code is 1 on a failure.

## Working as a team

A bot can have more than one person on it, so a small team can share one project.
The owner opens **Bot details** and adds a teammate by email. The teammate must
already have a ChipBot account on this deployment.

| Role | Can do |
| --- | --- |
| Owner | Everything: invite, remove, change the bot, delete it |
| Can work (editor) | Chat with the bot, stop a run, move tasks, approve or deny actions, upload files, add, run, pause and delete routines |
| Can view (viewer) | Read the chat, tasks, files, computer screen and routines. Nothing else |

Shared bots appear in the roster with a `shared` tag. User messages show who
wrote them, so two people can talk to the same bot and see each other&apos;s work.
A member can leave the bot from its Details pane; the owner stays.

Routines belong to the bot, so everyone on it sees them. Only the owner and editors
can add, run, pause or delete one. A routine run counts as a message from the
person who started it.

Limits stay per person. A shared bot does not count against the free plan of the
person it was shared with, and message counts are per sender. Invites are a
permission change only: ChipBot sends an email when `RESEND_API_KEY` is set and
silently skips it when it is not.

Routes: `GET /api/bots/{id}/members` (any member), `POST` and `DELETE`
(owner, or a member removing themselves).

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:3000, create an account, create a bot, and give it a task.
No API key is needed: ChipBot falls back to its demo model, so every screen works.

Run the database and workspaces live in `.chipbot/`.

## Free lanes (no key at all)

ChipBot works with no key and no admin cost through three public free lanes:

| Lane | Limit for one server IP | Model |
| --- | --- | --- |
| OVHcloud AI Endpoints | about 2 requests a minute for each model | `gpt-oss-20b`, `gpt-oss-120b` |
| Kilo free gateway | about 200 requests an hour | `kilo-auto/free` |
| Pollinations | 100 replies a day, one at a time | `openai-fast` |

They need no account, so they keep ChipBot free even for the person who runs it.
They are best effort, and their limits are counted for the whole server IP, so a busy
server shares them. Prompts go to those companies with no key. Set
`CHIPBOT_FREE_LANES=off` to stop that traffic. When every lane is out, the router
waits and tries again, and the built-in demo model answers last.

These lanes are free tiers, not free compute. Do not promise unlimited use on them.

## Sponsors (ads that do not interrupt)

A sponsor is one plain text line and one link. It shows in two quiet places:

- A small “Sponsored” line inside the work log while a bot is working.
- One card on the office page.

There is no pop-up, no overlay, no moving banner and no third-party ad script. The text
comes from your server, so nothing is tracked and nothing loads from another company.
A click opens the sponsor site in a new tab. With no sponsor set, no ad slot shows at all.

```bash
CHIPBOT_SPONSORS='[{"name":"Acme","text":"Ship your app on Acme cloud.","url":"https://acme.example"}]'
```

Up to 12 sponsors. Text is cut to 90 characters and the URL must start with http or
https. Settings, General shows how many are set. If you ship to a store, say in the
listing that the app shows sponsor text, and that no ad data is collected.

**Rotation.** Each slot (the office page and each bot) keeps one sponsor for six hours,
so a page never changes under a user. When the window changes, the slot moves one step
on, so every sponsor gets an equal share. A brand-new slot starts on a sponsor that no
other slot shows in the same window. Slot state lives in the `settings` table under the
owner `__sponsor`, and rows from older windows are removed.

Run the fairness check after any change to this logic (needs Node 24):

```bash
npm run check:sponsors
```

It runs the real rotation code across many six-hour windows and fails if a slot skips a
sponsor, if shares are uneven, if two slots repeat in one window, or if a slot keeps the
same sponsor for two windows.

**No layout jump.** The sponsor line is part of the work log, not an overlay. It appears
with the log and stays for the whole turn, so nothing moves when it shows up or when the
bot finishes.

## Models

The router tries providers in this order: your BYOK key, then an env key, then the free
lanes with no key, then local Ollama, then the demo model. Keys are per user and
encrypted with AES-256-GCM (`CHIPBOT_SECRET`).

| Provider | Env vars | Cheap model | Strong model |
| --- | --- | --- | --- |
| Google Gemini | `GEMINI_API_KEY` | `gemini-2.0-flash-lite` | `gemini-2.5-flash` |
| Groq | `GROQ_API_KEY` | `llama-3.1-8b-instant` | `llama-3.3-70b-versatile` |
| OpenRouter | `OPENROUTER_API_KEY` | `meta-llama/llama-3.2-3b-instruct:free` | `meta-llama/llama-3.3-70b-instruct:free` |
| Cloudflare Workers AI | `CLOUDFLARE_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` | `@cf/meta/llama-3.1-8b-instruct` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| Z.AI GLM Flash | `ZAI_API_KEY` | `glm-4.5-flash` | `glm-4.5-flash` |
| Ollama | `OLLAMA_BASE_URL` | `llama3.2` | `llama3.1:8b` |
| OVHcloud (free lane) | none | `gpt-oss-20b` | `gpt-oss-120b` |
| Kilo gateway (free lane) | none | `kilo-auto/free` | `kilo-auto/free` |
| Pollinations (free lane) | none | `openai-fast` | `openai-fast` |
| Built-in demo | none | `chipbot-demo` | `chipbot-demo` |

Set keys in `.env` (copy `.env.example`) or in **Settings → Models** per user.

The bot speaks a tiny JSON protocol (`{"type":"tool",...}` / `{"type":"message",...}`),
so any OpenAI-compatible chat endpoint can drive it.

## Bot computers

Set `CHIPBOT_SANDBOX=docker` and build the bot image:

```bash
docker build -f docker/bot.Dockerfile -t chipbot/desktop:latest docker/
docker compose up --build
```

ChipBot then starts one container per bot (`chipbot-bot-<id>`) with 1 GB RAM,
1 CPU and a pids limit. The container runs Xvfb, Fluxbox, Chromium and Python.
The live desk view shows real screen frames from `scrot`.

Without Docker (`CHIPBOT_SANDBOX=local`, the default when Docker is missing) each bot
gets a private folder under `.chipbot/bots/<id>/workspace` and a guarded shell.

> **Security note:** local mode is a development fallback, not isolation. Commands run
> on the server. Use Docker mode for a real sandbox, and put the app behind auth.

## Limits

Free plan: **1 bot, 3 routines, 50 messages a day**. Enforced on the server.
Change the numbers in `src/lib/limits.ts`.

## Stack

- Next.js 15 + TypeScript + React 19, plain CSS (graphite + amber, no UI kit).
- Node 24 runtime, `node:sqlite` for storage (no native build step).
- SSE for chat streaming and the live desk view.
- Scheduler runs inside the server process (45 s tick).
- Docker for bot computers.

```
src/lib/
  db.ts            schema and plain-object query helpers
  router/          providers, retry/health/quota router, demo model
  agent/           prompt, tools, run loop, approvals
  sandbox.ts       Docker + local bot computers, screen frames
  connectors.ts    Gmail (real) / Calendar / Slack / Notion (mock)
  google.ts        Google sign-in, token refresh, Gmail send and search
  routines.ts      schedule math and the in-process scheduler
  account.ts       export, approval CSV, account deletion
  password-reset.ts  one-time reset tokens
  email.ts         Resend mail (reset link, daily summary)
  digest.ts        daily routine summary
  billing.ts       Stripe checkout, portal, signed webhook
  voice.ts         server speech-to-text fallback
  evals.ts         five answer checks
  backup.ts        daily SQLite backup
  errors.ts        request error log
src/app/           pages (office, bot workspace, routines, settings) and API routes
src/components/    chat workspace, desk view, task board, forms
docker/            bot desktop image
```

## Limits of this MVP

- Gmail is real. Calendar, Slack and Notion are mock until they get the same sign-in flow.
- Google sign-in was tested with a local OAuth client. A production domain must be added
  to the Google consent screen and the redirect URI list.
- Local sandbox mode is not isolated. Docker mode is.
- The demo model is rule-based; it shows the whole product but does not reason.
  Some answer checks can fail on it, because it is not a real model.
- Password reset and the daily summary need an email key; the app says so when it is missing.
- The bot sees its own screen only in Docker mode, and only with a Gemini or
  OpenRouter key. Local mode has no display.
- Postgres is not wired yet; all SQL lives in `src/lib` for a later port.

## License

MIT. See [LICENSE](LICENSE).
