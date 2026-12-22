# Changelog

## v2.3.5

### Changed

- Removed the legacy memory backend: `/api/memories` endpoints, `memories` table creation and read/write helpers, and the `MEMORY_ENABLED` setting (managed by picoclaw in the gateway).
- Split `routes/api.js` into per-domain routers under `routes/` (system, settings, chat, group, sessions, assistants, stickers, console, documents, stream, helpers) and kept `api.js` as wiring only.
- Extracted the Markdown renderer into `public/js/markdown.js` and split `public/css/style.css` into `base.css`, `panels.css`, and `features.css`.
- Merged `CLAUDE.md` into `AGENTS.md` and deleted `CLAUDE.md`.
- Cleaned up dead code: unused exports/imports, unused frontend fields and methods (`appendConsoleEvent`, `typewriter`, `showThinking`), unused CSS variables and rules, and Service Worker push listeners.

### Fixed

- Favorite toggle endpoints now return the real `favorite` state so the star updates without a refresh.
- `manualDisconnect` resets after login, so automatic WebSocket reconnect works again.
- Settings save validates the API response and shows an error toast on failure instead of always reporting success.
- Removed a duplicate `themeSelect` change listener.
- `limit` query parameters reject negative/NaN/non-integer values and are clamped to each endpoint's max.
- Logout now closes the SSE connection.

### Performance

- `/api/sessions/forge` replaces a session in one database rewrite via `replaceChatSessionMessages()` instead of rewriting per deleted/inserted row.
- `PUT /api/settings` batches writes via `setSettings()` and only rewrites once.
- Shared `getSettingsSnapshot()` helper; picoclaw flush timer only starts when `AI_BACKEND=picoclaw`.

## v2.3.0

### Changed

- Removed the built-in memory UI: memory tab, pinned-memory injection, auto-extraction, and the confirmation cards.
- Chat requests are sent with the user's original content only; no memory prompt is prepended.
- Reference documents moved to a dedicated **Documents** tab.
- PicoClaw 0.4 long-term memory is managed by the gateway; this UI no longer displays, injects, or links to it.

### Fixed

- `GET /api/config` no longer exposes the gateway token.
- `sql.js` in the lockfile resolves through the current npm registry instead of a third-party mirror.

### Notes

- Existing memories in `data/chat.db` are retained but are no longer shown or injected.
- The backend `/api/memories` endpoints and `memories` table remain for API compatibility; the frontend no longer calls them.
- ZeroClaw and PicoClaw WebSocket proxying, sessions, group chat, authentication, image upload, and documents are unchanged.
