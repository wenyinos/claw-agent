import express from 'express';
import { log } from '../lib/logger.js';
import { buildSessionMarkdown } from '../lib/utils.js';
import {
  addGroupMessage,
  getGroupMessages,
  deleteGroupMessage,
  updateGroupMessageContent,
  toggleGroupMessageFavorite,
  getGroupSessions,
  deleteGroupSession,
  getAssistant,
  getDefaultAssistant
} from '../lib/database.js';
import { parseLimit, adoptClientId, requireVerifiedSession } from './helpers.js';

const router = express.Router();

// API 路由 - 获取群聊消息
router.get('/api/group/messages', requireVerifiedSession, (req, res) => {
  const limit = parseLimit(req.query.limit, 80, 500);
  const assistantId = req.query.assistant_id || null;
  const groupSessionId = req.query.session_id || null;
  const messages = getGroupMessages(assistantId, limit, groupSessionId);
  return res.json({ success: true, messages });
});

// API 路由 - 发送群聊消息
router.post('/api/group/send', requireVerifiedSession, (req, res) => {
  const { content, sender, assistantId, parentMsgId, images, id, sessionId } = req.body;
  if (!content && (!images || images.length === 0)) {
    return res.status(400).json({ success: false, error: '消息内容不能为空' });
  }

  const message = {
    id: adoptClientId(id, 'grp'),
    sessionId: sessionId || 'group-legacy',
    assistantId: assistantId || 'default',
    sender: sender || '用户',
    role: 'user',
    content: content || '',
    images: Array.isArray(images) ? images : [],
    avatar: '👤',
    color: 'var(--text)',
    favorite: false,
    parentMsgId: parentMsgId || null
  };

  addGroupMessage(message);

  log('info', `群聊消息已发送: ${message.id}`);
  // 带上 timestamp：前端直接渲染这个对象，缺字段会显示 Invalid Date
  return res.json({ success: true, message: { ...message, timestamp: new Date().toISOString() } });
});

// API 路由 - 助手回复群聊消息
router.post('/api/group/reply', requireVerifiedSession, (req, res) => {
  const { content, assistantId, parentMsgId, thinking, id, sessionId } = req.body;
  if (!content) {
    return res.status(400).json({ success: false, error: '回复内容不能为空' });
  }

  const assistant = getAssistant(assistantId) || getDefaultAssistant();

  const message = {
    id: adoptClientId(id, 'grp'),
    sessionId: sessionId || 'group-legacy',
    assistantId: assistant.id,
    sender: assistant.name,
    role: 'assistant',
    content,
    thinking: thinking || '',
    images: [],
    avatar: assistant.avatar,
    color: assistant.color,
    favorite: false,
    parentMsgId: parentMsgId || null
  };

  addGroupMessage(message);

  log('info', `助手回复已发送: ${message.id}, 助手: ${assistant.name}`);
  return res.json({ success: true, message: { ...message, timestamp: new Date().toISOString() } });
});

// API 路由 - 删除群聊消息
router.delete('/api/group/messages/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  if (!deleteGroupMessage(id)) {
    log('warn', `待删除的群聊消息不存在: ${id}`);
    return res.status(404).json({ success: false, error: '消息不存在' });
  }
  log('info', `群聊消息已删除: ${id}`);
  return res.json({ success: true, id });
});

// API 路由 - 群聊消息收藏
router.post('/api/group/messages/:id/favorite', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  const favorite = toggleGroupMessageFavorite(id);
  if (favorite === null) {
    return res.status(404).json({ success: false, error: '消息不存在' });
  }
  log('info', `群聊消息收藏状态已切换: ${id}`);
  return res.json({ success: true, id, favorite });
});

// API 路由 - 更新群聊消息
router.put('/api/group/messages/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  const { content, thinking } = req.body;

  // 走 database.js：直接 db.run 会漏掉 saveDatabase()，改动只留在内存里
  if (!updateGroupMessageContent(id, content, thinking)) {
    log('warn', `待更新的群聊消息不存在: ${id}`);
    return res.status(404).json({ success: false, error: '消息不存在' });
  }

  log('info', `群聊消息已更新: ${id}`);
  return res.json({ success: true, id });
});

// API 路由 - 群聊会话列表
router.get('/api/group/sessions', requireVerifiedSession, (req, res) => {
  const sessions = getGroupSessions();
  return res.json({
    success: true,
    sessions: sessions.map(s => ({
      sessionId: s.sessionId,
      fileName: `${s.sessionId}.md`,
      updatedAt: s.updatedAt,
      messageCount: s.messageCount
    }))
  });
});

// API 路由 - 群聊会话详情（含可下载的 Markdown）
router.get('/api/group/sessions/:sessionId', requireVerifiedSession, (req, res) => {
  const { sessionId } = req.params;
  const messages = getGroupMessages(null, 500, sessionId);

  return res.json({
    success: true,
    sessionId,
    fileName: `${sessionId}.md`,
    updatedAt: messages.length > 0 ? messages[messages.length - 1].timestamp : new Date().toISOString(),
    content: buildSessionMarkdown(sessionId, messages),
    messages
  });
});

// API 路由 - 删除群聊会话
router.delete('/api/group/sessions/:sessionId', requireVerifiedSession, (req, res) => {
  const { sessionId } = req.params;
  const removed = deleteGroupSession(sessionId);
  if (removed === 0) {
    return res.status(404).json({ success: false, error: '会话不存在' });
  }
  log('info', `群聊会话已删除: ${sessionId}, 消息数: ${removed}`);
  return res.json({ success: true, sessionId, removed });
});

export { router };
