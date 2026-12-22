import express from 'express';
import { log } from '../lib/logger.js';
import {
  getAssistants,
  getAssistant,
  getDefaultAssistant,
  addAssistant,
  updateAssistant,
  deleteAssistant
} from '../lib/database.js';
import { requireVerifiedSession } from './helpers.js';

const router = express.Router();

// API 路由 - 获取助手列表
router.get('/api/assistants', requireVerifiedSession, (req, res) => {
  const assistants = getAssistants();
  return res.json({ success: true, assistants });
});

// API 路由 - 获取默认助手
router.get('/api/assistants/default', requireVerifiedSession, (req, res) => {
  const assistant = getDefaultAssistant();
  return res.json({ success: true, assistant });
});

// API 路由 - 创建助手
router.post('/api/assistants', requireVerifiedSession, (req, res) => {
  const { name, avatar, systemPrompt, color, triggers } = req.body;
  if (!name || !systemPrompt) {
    return res.status(400).json({ success: false, error: '名称和提示词不能为空' });
  }

  const assistant = {
    id: `ast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    name,
    avatar: avatar || '🤖',
    systemPrompt,
    color: color || '#6fb1ff',
    triggers: Array.isArray(triggers) ? triggers : [],
    isDefault: false
  };

  addAssistant(assistant);

  log('info', `助手已创建: ${assistant.id}`);
  return res.json({ success: true, assistant });
});

// API 路由 - 更新助手
router.put('/api/assistants/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  const updates = req.body;

  const existing = getAssistant(id);
  if (!existing) {
    return res.status(404).json({ success: false, error: '助手不存在' });
  }

  // 前端已校验，这里兜底，避免绕过界面把名称或提示词写空
  if (updates.name !== undefined && !String(updates.name).trim()) {
    return res.status(400).json({ success: false, error: '助手名称不能为空' });
  }
  if (updates.systemPrompt !== undefined && !String(updates.systemPrompt).trim()) {
    return res.status(400).json({ success: false, error: '提示词不能为空' });
  }

  delete updates.isDefault;
  delete updates.id;

  updateAssistant(id, updates);

  const updated = getAssistant(id);
  log('info', `助手已更新: ${id}`);
  return res.json({ success: true, assistant: updated });
});

// API 路由 - 删除助手
router.delete('/api/assistants/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;

  const assistant = getAssistant(id);
  if (!assistant) {
    return res.status(404).json({ success: false, error: '助手不存在' });
  }

  if (assistant.isDefault) {
    return res.status(400).json({ success: false, error: '不能删除默认助手' });
  }

  deleteAssistant(id);

  log('info', `助手已删除: ${id}`);
  return res.json({ success: true, id });
});

export { router };
