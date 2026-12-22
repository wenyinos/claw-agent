import express from 'express';
import { log } from '../lib/logger.js';
import { initDatabase } from '../lib/database.js';
import { router as systemRouter } from './system.js';
import { router as settingsRouter } from './settings.js';
import { router as chatRouter } from './chat.js';
import { router as groupRouter } from './group.js';
import { router as sessionsRouter } from './sessions.js';
import { router as assistantsRouter } from './assistants.js';
import { router as stickersRouter } from './stickers.js';
import { router as consoleRouter } from './console.js';
import { router as documentsRouter } from './documents.js';
import { router as streamRouter } from './stream.js';

const router = express.Router();

// 初始化数据库（异步）
initDatabase().then(() => {
  log('info', '数据库初始化完成');
}).catch(err => {
  log('error', `数据库初始化失败: ${err.message}`);
});

// 挂载各领域子路由（子路由保留完整 /api/... 路径）
router.use(systemRouter);
router.use(settingsRouter);
router.use(chatRouter);
router.use(groupRouter);
router.use(sessionsRouter);
router.use(assistantsRouter);
router.use(stickersRouter);
router.use(consoleRouter);
router.use(documentsRouter);
router.use(streamRouter);

export { router };
export { validateAccessKey } from './system.js';
export { initConsoleEvents } from './console.js';
