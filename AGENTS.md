# Repository Guidelines

Claw Agent — lightweight web UI that does access-key auth + WebSocket proxying + message persistence. No AI logic lives here; real inference happens in an external Gateway selected by `AI_BACKEND` (`zeroclaw` | `picoclaw`). No bundler, no framework, no tests, no linter. Frontend is vanilla ES modules; backend is Express + ws.

This file is the single source of truth for both architecture gotchas and contribution/operational rules. Read it before any non-trivial change.

## Commands
- `npm install` — install dependencies.
- `npm start` — production mode; default `PORT=3332`, binds `0.0.0.0`.
- `npm run dev` — `node --watch server.js` (auto-reload on change).
- No test / lint / typecheck / build scripts exist. Manual smoke after changes: `POST /api/verify` with body `{ "key": "<ACCESS_KEY>" }` → load `/` → WebSocket `/ws/chat?auth_session=<sessionId>` round-trips → refresh keeps history.
- Server log is also written to `server.log` (gitignored).

## Entry points
- `server.js` — wiring only: dotenv, CORS, static serving, API router mount, WS proxy setup, cleanup intervals, signal handlers. Real logic lives in:
  - `routes/api.js` — assembles the domain routers in `routes/*.js` and initializes the database
  - `routes/helpers.js` — shared config getter, `limit` parsing, settings snapshot, session middleware
  - `routes/system.js`, `settings.js`, `chat.js`, `group.js`, `sessions.js`, `assistants.js`, `stickers.js`, `console.js`, `documents.js`, `stream.js` — one domain of REST endpoints / SSE per file
  - `lib/ws-proxy.js` — `/ws/chat` upgrade handling + Gateway dialect translation + keepalive/reconnect
  - `lib/database.js` — sql.js (WASM, in-memory) layer; every write re-exports the whole `data/chat.db`
  - `lib/sessions.js`, `lib/rateLimiter.js`, `lib/logger.js`, `lib/utils.js`
- Frontend (vanilla ES modules, no build step): `public/index.html`, `public/js/chat.js` (`ClawAgent` class on `window.app`, called via inline `onclick` — renaming methods breaks links silently), `public/js/markdown.js` (pure Markdown renderer), `public/css/base.css` + `panels.css` + `features.css`, `public/sw.js`, `public/manifest.json`.

## Architecture gotchas

### 1. Two sessionIds are not the same thing (most common trap)

| Variable | Source | Purpose | Transport |
|---|---|---|---|
| `verifiedSessionId` | `/api/verify`, `crypto.randomBytes(16)` | **Auth credential**, in `lib/sessions.js` in-memory Map, TTL 12h | HTTP `X-Session-Id` header / WS `?auth_session=` |
| `sessionId` | Frontend-generated `session-<ts>-<rand>` | **Private chat session key** = `chat_messages.session_id` | URL `?session=xxx`, uploaded in request body |
| `groupSessionId` | Frontend-generated `group-<ts>-<rand>` | **Group chat session key** = `group_messages.session_id` | URL `?group=xxx`, uploaded in request body |

Both frontend session ids live in the URL (the share link is the session); `verifiedSessionId` lives in sessionStorage. Mixing them up leads to "auth passed but history is empty" or 401.

Group sessions mirror private sessions (new/switch/resume/download/delete); legacy rows were migrated into `group-legacy`. "Clear chat" only clears the current session — the old `DELETE /api/group/messages` endpoint clears **all** sessions, never wire it to the UI.

### 2. WebSocket dialect translation lives only in the proxy (`lib/ws-proxy.js`)

The browser **always speaks the zeroclaw dialect**; all picoclaw differences are absorbed by the proxy:

```
Browser → { type:'message', content, images?, context?, systemPrompt? }
       ↓ sendToGateway() when USE_PICOCLAW
Gateway ← { type:'message.send', id:'msg-N', payload:{ content, media?, context?, systemPrompt? } }

Gateway → { type:'message.create', payload:{ content, thought? } }
       ↓ gatewayWs.on('message') translation
Browser ← { type:'message', content } or { type:'thinking', content }
```

When changing the frontend message shape, **update both `sendToGateway()` and `gatewayWs.on('message')`**, otherwise picoclaw mode silently breaks while zeroclaw mode keeps working.

**⚠️ `payload.systemPrompt` is ignored by picoclaw** (verified in practice). Picoclaw takes its system prompt from its own `~/.picoclaw/config.json` and does not accept channel overrides. Consequences:

- To get extra background (assistant persona, etc.) into the model, **concatenate it into `content`** — the only field guaranteed to reach the model
- Group chat assistant personas are currently prepended in `generateGroupReply()` as `[你现在扮演「X」…]`. **Do not "optimize" them back into `systemPrompt`** — that reverts every assistant to the Gateway's shared persona

Other: when the Gateway is not ready, messages go into `pendingMessages` and flush on `open`; bidirectional ping/pong keepalive (`WS_KEEPALIVE_INTERVAL_MS`, default 25s, disconnect after 6 consecutive misses).

### 3. Private and group chat share one WebSocket

There is no second connection. Routing depends on two frontend states:

- `this.messageContext` (`'chat'` | `'group'`) — `handleMessage()` routes incoming messages to private vs. group
- `this.pendingGroupReplies` (`Map<thinkingMsgId, assistant>`) — pending group replies

**Group replies must be serial, never concurrent.** One WS = one picoclaw agent session; in practice sending 3 requests at once yields only one `message`, the rest return only `thought` (routed through `updateGroupThinking()`, never consumed by the wait queue), leaving those assistants stuck on "正在思考..." forever. So `generateGroupReply()` must resolve only after its reply lands, and callers `await` one by one. **Do not "optimize" into `Promise.all`**.

The 90s timeout fallback must stay too: when the Gateway only returns thought, nothing else signals completion and the wait would hang forever.

**Replies match in FIFO order** (`updateGroupReply()` takes `entries[0]`), not by message ID. With serial sends there is only one entry at a time, so matching is exact — reverting to concurrency both hangs and attributes replies to the wrong assistant. `messageContext` resets to `'chat'` after all replies finish.

Group messages persist in two phases: first a `正在思考...` placeholder via `POST /api/group/reply`, then the real content overwrites it via `PUT /api/group/messages/:id`.

### 4. Binary content never goes into the database

Stickers are files under `data/stickers/`, served by `server.js`'s `/stickers` static route; `routes/stickers.js` only scans/writes files. **Do not move them into the database** — base64 images would turn gotcha #5's full-file rewrite into a disaster.

Both directory definitions must match (both relative to `__dirname`, never `process.cwd()`, or starting the server from another cwd splits read/write paths). The delete endpoint's `id` must pass filename allowlist + directory containment checks.

`express.json` limit is **5MB**, not the 100KB default — stickers/image messages/documents depend on it; lowering it makes those features fail with 500 before business validation.

**Images inside chat messages also skip the database**: `lib/database.js`'s `sanitizeImages()` replaces inline base64 data URLs with the placeholder `IMAGE_PLACEHOLDER` (`__image_omitted__`, frontend `public/js/chat.js` has the same constant — keep them in sync) and only allows short static refs (sticker URLs). This prevents base64 from blowing up the `images` column — sql.js rewrites the whole DB on every write, so one image makes every later message rewrite megabytes. Images are still sent to the Gateway over WebSocket unchanged (the model must see them); only persistence is omitted, so history displays the "图片未保存" placeholder after refresh while the live session still shows the image.

**Legacy images are purged automatically on every process start** (`initDatabase()` → `purgeStoredImages()`, idempotent, only scans rows that actually carry images, row-by-row to avoid doubling startup memory on huge DBs). Deployment restart completes migration with no manual step, as long as `data/chat.db` stays the same writable file. Purge and `compactIfWasteful()` are fully guarded: `VACUUM` needs temporary space roughly equal to the DB size; failure only logs a warning and startup continues, and remaining holes are retried next start based on freelist ratio. Logs print `库体积 X → Y` so production can confirm it took effect.

### 5. sql.js database: every write rewrites the whole file

`lib/database.js` uses **sql.js (WASM in-memory DB)**, not better-sqlite3 (before 9f2ac6e). Key consequences:

- Every insert/update/delete calls `saveDatabase()` → `db.export()` + `writeFileSync` the **entire `data/chat.db`**
- No WAL, no transactions. `data/chat.db-shm` and `chat.db-wal` are stale artifacts of the old driver, not used
- Batch writes follow "loop with `db.run`, call `saveDatabase()` once at the end": `/api/sessions/forge` uses `replaceChatSessionMessages()`, `PUT /api/settings` uses `setSettings()`, `DELETE /api/sessions/:id` deletes a whole session in one SQL statement
- `initDatabase()` is async and triggered as a **module side effect of `routes/api.js`** (before child routers mount). There is no `dbReady` check — requests arriving right at startup can hit `db === null`

Tables: `chat_messages` / `group_messages` / `assistants` / `settings` / `documents`. Three default assistants (default / coder / writer) are `INSERT OR IGNORE`d at init. Memory was removed (picoclaw manages its own); do not re-add a `memories` table or `/api/memories` routes.

All message queries use `ORDER BY created_at DESC, rowid DESC`: `created_at` is second-precision, and without `rowid` as tiebreaker same-second ordering is unstable (exported logs can show replies before the question).

Adding a column requires `PRAGMA table_info` detection + `ALTER TABLE` migration — `CREATE TABLE IF NOT EXISTS` does not alter existing tables, so editing only the CREATE statement has no effect on old DBs.

### 6. Environment variables must be read lazily

`dotenv.config()` in `server.js` runs after imports, so module-top-level `process.env` reads get undefined. Existing code avoids this two ways:

- `routes/helpers.js`'s `getConfig()` — reads on every call
- `lib/ws-proxy.js` — reads inside `setupWsProxy()`

**Never hoist env reads to module top level.**

### 7. Frontend: `ClawAgent` class + standalone Markdown renderer

`public/js/chat.js` is one class holding all interactive logic, instance on `window.app` — inline `onclick="app.xxx()"` in templates means renaming methods silently breaks links. Markdown rendering was extracted to pure module `public/js/markdown.js` (exports `renderContent` / `escapeHtml`, no instance dependency).

`public/css/` is split in load order: `base.css` (tokens/layout/chat) → `panels.css` (console/documents/settings/modals/responsive) → `features.css` (preview/stickers/assistants/animations). All three load in that order in `index.html`; the cascade order must not change.

4 tabs (chat / group / console / documents / settings); `switchTab()` lazy-loads: only the active tab's data is fetched. Mobile bottom tabs and desktop sidebar share the `data-tab` attribute.

Server-pushed feature switches (`GET /api/config`) gate UI visibility: `imageUploadEnabled` (`IMAGE_UPLOAD_ENABLED`).

**No memory feature in the UI.** PicoClaw 0.4 manages long-term memory via its gateway `/memory`; this UI does not display, inject, or link to it. Backend `/api/memories` and the `memories` table are both removed; do not re-add memory entry points unless the user explicitly asks.

Documents page scrolling is owned by `.documents-container` (`overflow-y: auto`). **Do not give the document list a fixed height or internal scroll** — once it fills up, the outer container has nothing to scroll and the page gets stuck at the top.

### 8. Service Worker must stay network-first

`public/sw.js` used to be cache-first, leaving users stuck on old HTML/CSS/JS after updates (background write-back lacked `waitUntil` protection, so the SW could be terminated mid-write). It is now **network-first with offline cache fallback**.

If changed back to cache-first, no frontend update ever reaches users, and local dev shows the "code changed but page didn't" illusion.

### 9. Known runtime state

- Console events live in an in-memory array (max 1000); lost on restart
- SSE now pushes only `snapshot` and `settings` (cross-tab settings sync); `message`/`console`/`stickers` listeners and broadcasts were removed — add both ends together if new live events are needed
- `handleMessage()` skips messages with empty `content`, so no empty bubbles
- History cleanup: `sessionRecords`, `dbReady`, migration-era `utils.js` exports, unused frontend `typewriter`/`showThinking`/SSE listeners and dead CSS have all been removed; do not bring them back

> Historical trap: `sseClients` once stored `req` (a readable stream with no `write`), making every broadcast throw and drop clients. It now stores `res`.

## Code style
- ES Modules (`"type": "module"`), semicolons kept.
- Indentation: **backend JS 2 spaces, frontend JS/CSS 4 spaces** — do not normalize.
- camelCase for JS; DB columns are snake_case, mapped in `lib/database.js`.
- Comments and log strings are in Chinese; match the surrounding file.
- No ESLint/Prettier committed — follow the file you are in and keep diffs minimal.

## Commits & PRs
- Conventional Commits, e.g. `feat(chat): add reconnect logic`, `fix(api): validate token`.
- Atomic; never mix backend and frontend in one commit.
- PRs should include purpose, key changes, validation steps, and screenshots/GIFs for UI updates; call out any `.env` or deployment-impacting changes.

## Security & configuration
- Never commit real secrets; `.env.example` holds placeholders only.
- `.env`, `data/` (incl. `chat.db`), `*.log`, `chat_records/` are gitignored. Config edits touch `.env.example` placeholders, never real values.
- `ACCESS_KEY` default `zeroclaw2026` is dev-only; `routes/system.js` enforces ≥12 chars (letters + digits) under `NODE_ENV=production` at startup.
- `/api/execute` is high-risk: the allowlist is `Map<binary, allowedArgArrays>` with exact-match + a char blacklist (`[;&|\`$(){}!<>]`) + `execFile(..., { shell: false })`. Only ever tighten, never loosen.
- `/api/verify` has IP rate limiting (default 10 attempts / 10 min, 15 min block on excess) + `crypto.timingSafeEqual` constant-time compare.
- `ALLOWED_ORIGINS` empty = deny all cross-origin requests (not allow all).
- Every API except `GET /api/config` and `POST /api/verify` goes through the `requireVerifiedSession` middleware.
- WS upgrade validates `auth_session` on `/ws/chat`; all other paths return 404.
