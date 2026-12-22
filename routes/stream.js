import express from 'express';
import { log } from '../lib/logger.js';
import { getAssistants } from '../lib/database.js';
import { getSettingsSnapshot, requireVerifiedSession } from './helpers.js';

const router = express.Router();

// SSE 客户端管理
const sseClients = new Set();

function broadcastSSE(event, data) {
  const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(message);
    } catch (e) {
      sseClients.delete(client);
    }
  }
}

// API 路由 - SSE 实时更新
router.get('/api/stream', requireVerifiedSession, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');

  const settings = getSettingsSnapshot();

  const snapshot = {
    settings,
    assistants: getAssistants(),
    stickers: []
  };
  res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);

  // 必须存 res：broadcastSSE 调用 client.write()，req 是可读流没有该方法
  sseClients.add(res);
  log('info', `SSE 客户端已连接, 当前: ${sseClients.size}`);

  const heartbeat = setInterval(() => {
    try {
      res.write('event: ping\ndata: {}\n\n');
    } catch (e) {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
    log('info', `SSE 客户端已断开, 当前: ${sseClients.size}`);
  });
});

export function broadcastSettings(settings) {
  broadcastSSE('settings', settings);
}

export { router };
