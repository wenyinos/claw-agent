import express from 'express';
import { log } from '../lib/logger.js';
import { buildSessionMarkdown } from '../lib/utils.js';
import {
  getChatMessages,
  replaceChatSessionMessages,
  deleteChatSession,
  getChatSessions,
  getDatabasePath
} from '../lib/database.js';
import { requireVerifiedSession } from './helpers.js';

const router = express.Router();

// API 路由 - 获取会话列表
router.get('/api/sessions', requireVerifiedSession, (req, res) => {
  const sessions = getChatSessions();
  return res.json({
    success: true,
    sessions: sessions.map(s => ({
      sessionId: s.sessionId,
      fileName: `${s.sessionId}.json`,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      messageCount: s.messageCount,
      // 摘要压缩空白并截断，避免把整段首条消息全量传给列表
      preview: (s.preview || '').replace(/\s+/g, ' ').trim().slice(0, 120)
    }))
  });
});

// API 路由 - 会话清理 (forge)
router.post('/api/sessions/forge', requireVerifiedSession, (req, res) => {
  const { sessionId } = req.body;
  if (!sessionId) {
    return res.status(400).json({ success: false, error: '缺少 sessionId' });
  }

  // 获取当前会话的所有消息
  const messages = getChatMessages(sessionId, 10000);
  const originalCount = messages.length;

  // 过滤：保留 user/assistant 文本消息，移除系统消息
  const cleanedMessages = messages.filter(msg => {
    if (msg.role === 'system') return false;
    if (!msg.content || msg.content.trim() === '') return false;
    return true;
  });
  const keptCount = cleanedMessages.length;

  // 追加系统消息标记
  cleanedMessages.push({
    id: `sys-forge-${Date.now()}`,
    role: 'system',
    content: `--- 会话已清理 (原 ${originalCount} 条，保留 ${keptCount} 条) ---`,
    thinking: '',
    images: [],
    favorite: false,
    parentMsgId: null
  });

  // 一次性原样替换该会话消息，避免逐条删插触发多次全库重写
  replaceChatSessionMessages(sessionId, cleanedMessages);

  log('info', `会话已清理: ${sessionId}, 原消息数: ${originalCount}, 保留: ${keptCount}`);

  return res.json({
    success: true,
    sessionId,
    originalCount,
    cleanedCount: keptCount
  });
});

// API 路由 - 获取会话详情
router.get('/api/sessions/:sessionId', requireVerifiedSession, (req, res) => {
  const { sessionId } = req.params;
  const messages = getChatMessages(sessionId, 500);

  return res.json({
    success: true,
    sessionId,
    fileName: `${sessionId}.json`,
    updatedAt: messages.length > 0 ? messages[messages.length - 1].timestamp : new Date().toISOString(),
    content: buildSessionMarkdown(sessionId, messages),
    messages
  });
});

// API 路由 - 删除会话
router.delete('/api/sessions/:sessionId', requireVerifiedSession, (req, res) => {
  const { sessionId } = req.params;

  // 整会话一条 SQL 删除，避免逐条删触发多次全库重写
  const removed = deleteChatSession(sessionId);
  if (removed === 0) {
    return res.status(404).json({ success: false, error: '会话不存在' });
  }

  log('info', `会话已删除: ${sessionId}, 消息数: ${removed}`);
  return res.json({ success: true, sessionId, removed });
});

// API 路由 - 导出聊天记录（SQLite 整库文件）
router.get('/api/export/database', requireVerifiedSession, (req, res) => {
  const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  log('info', '导出聊天记录数据库');
  res.download(getDatabasePath(), `chat-records-${stamp}.db`, (err) => {
    if (err) log('error', `导出聊天记录数据库失败: ${err.message}`);
  });
});

export { router };
