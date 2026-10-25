# Changelog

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
