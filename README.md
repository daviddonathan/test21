# OpenChat

A self-contained, unrestricted ChatGPT-style chat UI. No account, no sign-in, no usage limits, no
moderation layer of our own: your prompts go straight to the provider you configure, and model-level
safety stays with that provider.

Next.js (App Router) · TypeScript · Tailwind CSS · OpenAI by default · no database (conversations
live in `localStorage`).

## Quick start (under a minute)

```bash
npm install
cp .env.example .env.local   # set OPENAI_API_KEY=sk-...
npm run dev                  # http://localhost:3000
```

The picker starts on **gpt-4o-mini**; send a message and it streams from OpenAI.

That's it. Everything else is optional.

## OpenAI (default)

`OPENAI_API_KEY` is the only key the app needs. It is read on the server only — the browser calls
`POST /api/chat`, which talks to OpenAI and streams plain-text deltas back. The key never reaches the
client.

The model list is built from your key's own `GET /v1/models` response, narrowed to:

- `gpt-4o-mini` (default)
- `gpt-4o`
- `o3-mini`

Only the ones your account can actually reach appear enabled. If the models endpoint fails or rejects
the key, OpenChat uses that static list and retries the API after 60 seconds (successful lists are
cached for 5 minutes). `o3-mini` is sent without `temperature` and with the system prompt as a
`developer` message, since o-series models require that.

Optional: `OPENAI_BASE_URL` to route through an OpenAI-compatible gateway.

## Optional providers

Anthropic, Groq, OpenRouter and any custom OpenAI-compatible endpoint are still implemented. Their
models are always listed in the picker but dimmed with “(no key)” until you set the matching env var —
add the key, restart, and they light up.

| Provider | Env var | Models |
| --- | --- | --- |
| OpenAI (default) | `OPENAI_API_KEY` | GPT-4o mini, GPT-4o, o3-mini (filtered by your key) |
| Anthropic | `ANTHROPIC_API_KEY` | `claude-sonnet-4-5`, `claude-haiku-4-5` |
| Groq | `GROQ_API_KEY` | `llama-3.3-70b-versatile`, `llama-3.1-8b-instant` |
| OpenRouter | `OPENROUTER_API_KEY` | `openrouter/auto`, Llama 3.3 70B, DeepSeek Chat |
| Any OpenAI-compatible server | `CUSTOM_BASE_URL` (+ optional `CUSTOM_API_KEY`, `CUSTOM_MODEL_NAMES`) | vLLM, Ollama, LM Studio, LiteLLM, ... |

`OPENAI_BASE_URL`, `ANTHROPIC_BASE_URL`, `GROQ_BASE_URL`, `OPENROUTER_BASE_URL` override base URLs;
`OPENCHAT_MAX_TOKENS` sets Anthropic's `max_tokens` (default 4096).

Restart `npm run dev` after changing env vars.

## Errors you will see

- **Missing key** — “No model provider configured” banner, and a send says exactly which env var to
  add (`OPENAI_API_KEY` for OpenAI).
- **Rejected key** — “OpenAI rejected the API key (401)…” with the env var to check.
- **Rate limit** — the provider's own 429 message, prefixed with “Rate limited by OpenAI: …”.
- **Unknown model** — OpenAI's 404 message for that model.
- **No key for a disabled provider** — names that provider's env var.

All of these appear as a normal assistant message in the chat, not a toast or a redirect.

## Features

- Streaming token-by-token replies with auto-scroll and a stop button
- Markdown + GFM, syntax-highlighted code blocks, copy button per block, copy whole message
- Per-message actions: regenerate, edit-and-resend, delete
- Conversation sidebar: new chat, inline rename, delete, search across titles and messages,
  auto-title from the first message
- Model picker in the header, grouped by provider; unavailable providers dimmed rather than hidden
- Settings panel: system prompt, temperature, model, theme — saved locally
- Light/dark theme, mobile-friendly drawer sidebar, `Enter` to send / `Shift+Enter` for a newline
- Conversations and settings persist in `localStorage` across refreshes

## Desktop app (Electron)

The same Next.js app runs inside Electron — there is no forked UI or second copy of any component.
The main process starts `next start` on a free local port (or uses the running `next dev` in
development) and loads that URL in a native window.

```bash
npm run dev:electron   # starts next dev, then opens the desktop window
```

Production window and installers:

```bash
npm run build          # compiles the Next app
npm run dist           # build + electron-builder → release/
```

`npm run dist:mac` (dmg), `npm run dist:win` (NSIS) and `npm run dist:linux` (AppImage) build a single
target. Cross-platform notes: a macOS dmg must be built on macOS; Windows NSIS can be built on Linux
with Wine; AppImage builds on Linux. Nothing is code signed, and there is no auto-updater, telemetry
or licence check.

### Where the key lives

The packaged app reads `.env.local` from its **userData** directory:

| OS | Path |
| --- | --- |
| macOS | `~/Library/Application Support/OpenChat/.env.local` |
| Windows | `%APPDATA%\\OpenChat\\.env.local` |
| Linux | `~/.config/OpenChat/.env.local` |

Use **Set API Key…** (File menu; the OpenChat menu on macOS, `Cmd/Ctrl+Shift+K`) to create the file and
open it in your default editor. Paste `OPENAI_API_KEY=sk-...`, save, then use **Restart Server** (or
quit and reopen). With no key, the app opens a first-run screen with the same flow.

`npm run dev:electron` uses the project's existing `.env.local`, exactly like `npm run dev`; `next dev`
picks up edits to it automatically. No key is ever bundled — the file lives outside the app and
`electron-builder` ships no env files (verified: the packaged app contains none).

### Desktop behaviour

- Window size/position are remembered between launches (`window-state.json` in userData), minimum
  900×600, native title bar.
- Menus: app/File (Set API key…, Restart Server), Edit (undo/redo/cut/copy/paste/select all), View
  (zoom, fullscreen, and reload/DevTools in dev), Window.
- Secure defaults: `contextIsolation` on, `nodeIntegration` off, sandboxed renderer, no remote module,
  permissions denied by default. The preload exposes only `keyFilePath`, `openKeyFile` and
  `restartServer`, and the main process answers those IPC calls only from the app's own window.
  External links open in the system browser; in-window navigation is restricted to the local
  server's origin.
- The bundled server binds to `127.0.0.1` only.
- Conversations use the renderer's localStorage, which Electron stores in the app profile, so chats
  survive quitting and reopening.

Regenerating icons (after replacing `assets/icon.png`): `npm run icons`.

## Deploying for phone access (Render, free tier)

The repo includes a `Dockerfile` (Next.js standalone server) and a `render.yaml` Blueprint.

1. Push this repo to GitHub.
2. In the [Render Dashboard](https://dashboard.render.com): **New → Blueprint**, pick the repo.
   Render reads `render.yaml` and creates a Docker web service on the free plan.
3. When prompted for `OPENAI_API_KEY`, paste your key. It is stored as a Render environment
   secret — it is never in the repo and never reaches the browser.
4. Open the `https://openchat-xxxx.onrender.com` URL it gives you. That URL works on your phone.

Render's free plan sleeps after ~15 minutes idle; the first request afterwards takes ~30–60 s to
wake. Conversations live in each browser's localStorage, so a phone and a laptop keep separate
chats; nothing server-side persists.

### Anywhere else with Docker

```bash
docker build -t openchat .
docker run -p 3000:3000 -e OPENAI_API_KEY=sk-... openchat
# http://localhost:3000
```

The same image works on Fly.io, Railway, a VPS, or Cloud Run — set `OPENAI_API_KEY` as a secret in
the host's dashboard/CLI. The server listens on `$PORT` (default 3000) and `$HOSTNAME=0.0.0.0`,
and `GET /api/health` returns `{"ok":true}` for platform health checks.

## Deploying to Freebuff Sites (optional)

OpenChat also builds for Cloudflare Workers through Freebuff Sites:

```bash
npx @opennextjs/cloudflare build   # uses the freebuff.* configs Sites generates
```

Next.js is pinned to `^16.4.6`: Next 16.5.0+ crashes this adapter at runtime
(`Dynamic require of functions-config-manifest.json`), and 15.x fails the adapter's
support check. After the first deploy, set `OPENAI_API_KEY` under the site's
**Secrets** so the Worker reads it server-side — the file-based flow does not apply
on Workers.

## Project layout

```
app/
  api/chat/route.ts     provider proxy (streaming)
  api/models/route.ts   catalog with availability + default model
  layout.tsx, page.tsx, globals.css
components/             chat shell, sidebar, messages, composer, settings
lib/
  constants.ts          DEFAULT_MODEL_ID (openai:gpt-4o-mini)
  providers.ts          provider catalog + live OpenAI model list (server only)
  upstream.ts           OpenAI-compatible + Anthropic streaming transports
  useOpenChat.ts        conversations, settings, streaming, localStorage
  storage.ts            persistence helpers and defaults
  desktop.ts            preload bridge access (null in a browser)
electron/
  main.cjs              Next server lifecycle, window state, menu, key file
  preload.cjs           contextBridge surface (three methods)
  env-file.cjs          .env.local parser for the local server
scripts/
  dev-electron.mjs      next dev + Electron dev runner
  make-icons.mjs        icon size/ICO generation from assets/icon.png
assets/                 app icons (icon.png, sized PNGs, icon.ico)
electron-builder.yml    dmg / NSIS / AppImage targets
```

## Notes

- There is no auth, billing, rate limiting, analytics, database or content moderation in this app.
- Conversations are local to the browser profile. Clearing site data removes them; there is no sync.
- To add another vendor, add an entry to `lib/providers.ts` (or just use `CUSTOM_BASE_URL` if it speaks
  the OpenAI chat-completions API).
