import express from 'express';
import { log } from '../lib/logger.js';
import {
  addChatMessage,
  getChatMessages,
  deleteChatMessage,
  toggleChatMessageFavorite,
  updateChatMessageContent
} from '../lib/database.js';
import { parseLimit, adoptClientId, requireVerifiedSession } from './helpers.js';

const router = express.Router();

// API 路由 - 获取私聊消息
router.get('/api/chat/messages', requireVerifiedSession, (req, res) => {
  const limit = parseLimit(req.query.limit, 80, 500);
  const sessionId = req.query.session_id || req.sessionId;
  const messages = getChatMessages(sessionId, limit);
  return res.json({ success: true, messages });
});

// API 路由 - 发送私聊消息
router.post('/api/chat/send', requireVerifiedSession, (req, res) => {
  const { sessionId, content, role, thinking, images, parentMsgId, id } = req.body;
  if (!content && (!images || images.length === 0)) {
    return res.status(400).json({ success: false, error: '消息内容不能为空' });
  }

  const message = {
    id: adoptClientId(id, 'msg'),
    role: role || 'user',
    content: content || '',
    thinking: thinking || '',
    images: Array.isArray(images) ? images : [],
    favorite: false,
    parentMsgId: parentMsgId || null
  };

  // 使用前端传来的 sessionId，如果没有则使用验证后的 sessionId
  const chatSessionId = sessionId || req.sessionId;
  addChatMessage(chatSessionId, message);

  log('info', `私聊消息已发送: ${message.id}, session: ${chatSessionId}`);
  return res.json({ success: true, message: { ...message, timestamp: new Date().toISOString() } });
});

// API 路由 - 删除私聊消息
router.delete('/api/chat/messages/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  if (!deleteChatMessage(id)) {
    log('warn', `待删除的私聊消息不存在: ${id}`);
    return res.status(404).json({ success: false, error: '消息不存在' });
  }
  log('info', `私聊消息已删除: ${id}`);
  return res.json({ success: true, id });
});

// API 路由 - 私聊消息收藏
router.post('/api/chat/messages/:id/favorite', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  const favorite = toggleChatMessageFavorite(id);
  if (favorite === null) {
    return res.status(404).json({ success: false, error: '消息不存在' });
  }
  log('info', `私聊消息收藏状态已切换: ${id}`);
  return res.json({ success: true, id, favorite });
});

// API 路由 - 更新私聊消息内容（流式分段后以完整版本原地替换）
router.put('/api/chat/messages/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  const { content, thinking } = req.body;

  if (!updateChatMessageContent(id, content, thinking)) {
    log('warn', `待更新的私聊消息不存在: ${id}`);
    return res.status(404).json({ success: false, error: '消息不存在' });
  }

  log('info', `私聊消息已更新: ${id}`);
  return res.json({ success: true, id });
});

export { router };
