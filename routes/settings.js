import express from 'express';
import { log } from '../lib/logger.js';
import { setSettings } from '../lib/database.js';
import { getSettingsSnapshot, requireVerifiedSession } from './helpers.js';
import { broadcastSettings } from './stream.js';

const router = express.Router();

// API 路由 - 获取设置
router.get('/api/settings', requireVerifiedSession, (req, res) => {
  const settings = getSettingsSnapshot();
  return res.json({ success: true, settings });
});

// API 路由 - 更新设置
router.put('/api/settings', requireVerifiedSession, (req, res) => {
  const updates = req.body;
  if (!updates || typeof updates !== 'object') {
    return res.status(400).json({ success: false, error: '无效的设置数据' });
  }

  setSettings(updates);

  log('info', '设置已更新');
  const settings = getSettingsSnapshot();
  // 推给其他标签页，前端 SSE 已监听 settings 事件
  broadcastSettings(settings);
  return res.json({ success: true, settings });
});

export { router };
