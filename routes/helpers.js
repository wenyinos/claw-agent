import { cleanupExpiredSessions, isSessionValid } from '../lib/sessions.js';
import { getHeaderValue } from '../lib/utils.js';
import { getSetting } from '../lib/database.js';

// 配置（延迟读取，确保 dotenv 已加载）
function getConfig() {
  return {
    GATEWAY_URL: process.env.ZEROCLOW_GATEWAY_URL || 'http://localhost:8190',
    TOKEN: process.env.ZEROCLOW_TOKEN,
    ACCESS_KEY: process.env.ACCESS_KEY || 'zeroclaw2026',
    USE_PICOCLAW: (process.env.AI_BACKEND || 'zeroclaw').toLowerCase() === 'picoclaw',
    PICOCLAW_URL: process.env.PICOCLAW_GATEWAY_URL || 'http://localhost:18790',
    PICOCLAW_TOKEN: process.env.PICOCLAW_TOKEN || '',
    IMAGE_UPLOAD_ENABLED: process.env.IMAGE_UPLOAD_ENABLED !== 'false',
    SESSION_TTL_MS: Number(process.env.SESSION_TTL_MS || 12 * 60 * 60 * 1000)
  };
}

// limit 查询参数：负数、0、NaN、小数和超大值都要安全收敛
function parseLimit(raw, fallback, max) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

// 设置快照，供读取、更新与 SSE 共用
function getSettingsSnapshot() {
  return {
    userName: getSetting('userName') || 'Wenyin',
    assistantName: getSetting('assistantName') || 'Claw Agent',
    theme: getSetting('theme') || 'light',
    notifications: getSetting('notifications') === 'true'
  };
}

// 前端会先用本地 id 渲染消息，之后靠同一个 id 去删除/收藏/更新。
// 若后端另生成 id，前端持有的 id 在库中不存在，那些操作会静默失效。
// 所以采用前端传来的 id，仅做格式校验；缺失或非法时才回退到自生成。
function adoptClientId(rawId, prefix) {
  if (typeof rawId === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(rawId)) {
    return rawId;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

// 中间件：验证会话
function requireVerifiedSession(req, res, next) {
  cleanupExpiredSessions();
  const sessionId = getHeaderValue(req.headers['x-session-id']) || req.query.session_id;
  if (!isSessionValid(sessionId)) {
    return res.status(401).json({ success: false, error: '未授权或会话已过期' });
  }
  req.sessionId = sessionId;
  next();
}

export {
  getConfig,
  parseLimit,
  getSettingsSnapshot,
  adoptClientId,
  requireVerifiedSession
};
