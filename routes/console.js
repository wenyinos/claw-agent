import express from 'express';
import { getConfig, parseLimit, requireVerifiedSession } from './helpers.js';

const router = express.Router();

// 控制台事件存储（内存中）
const consoleEvents = [];
const MAX_CONSOLE_EVENTS = 1000;

function addConsoleEvent(type, title, body) {
  const event = {
    id: `evt-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    type,
    title,
    body,
    timestamp: new Date().toISOString()
  };

  consoleEvents.push(event);

  if (consoleEvents.length > MAX_CONSOLE_EVENTS) {
    consoleEvents.splice(0, consoleEvents.length - MAX_CONSOLE_EVENTS);
  }

  return event;
}

// API 路由 - 获取控制台事件
router.get('/api/console/events', requireVerifiedSession, (req, res) => {
  const limit = parseLimit(req.query.limit, 100, MAX_CONSOLE_EVENTS);
  const events = consoleEvents.slice(-limit);
  return res.json({ success: true, events });
});

// API 路由 - 添加控制台事件
router.post('/api/console/events', requireVerifiedSession, (req, res) => {
  const { type, title, body } = req.body;
  if (!type || !title) {
    return res.status(400).json({ success: false, error: '缺少必要参数' });
  }

  const event = addConsoleEvent(type, title, body || '');
  return res.json({ success: true, event });
});

// 初始化控制台事件
addConsoleEvent('system', '系统启动', '服务器已启动');
// 后端配置依赖 .env，本模块被 import 时 dotenv 尚未加载，须由 server.js 在 dotenv 之后调用
export function initConsoleEvents() {
  const initConfig = getConfig();
  addConsoleEvent('system', '后端配置', `当前后端: ${initConfig.USE_PICOCLAW ? 'PicoClaw' : 'ZeroClaw'}`);
}

export { router };
