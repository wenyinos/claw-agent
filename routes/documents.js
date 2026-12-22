import express from 'express';
import { log } from '../lib/logger.js';
import {
  getDocuments,
  addDocument,
  getDocument,
  deleteDocument
} from '../lib/database.js';
import { requireVerifiedSession } from './helpers.js';

const router = express.Router();

// API 路由 - 获取文档列表
router.get('/api/documents', requireVerifiedSession, (req, res) => {
  const documents = getDocuments();
  return res.json({ success: true, documents });
});

// API 路由 - 上传文档
router.post('/api/documents', requireVerifiedSession, (req, res) => {
  const { title, content } = req.body;
  if (!title || !content) {
    return res.status(400).json({ success: false, error: '标题和内容不能为空' });
  }

  if (content.length > 500 * 1024) {
    return res.status(400).json({ success: false, error: '文档内容不能超过 500KB' });
  }

  const document = {
    id: `doc-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    title,
    filename: `${title}.txt`,
    content,
    size: content.length
  };

  addDocument(document);

  log('info', `文档已上传: ${document.id}`);
  return res.json({ success: true, document });
});

// API 路由 - 获取文档内容
router.get('/api/documents/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;
  const document = getDocument(id);

  if (!document) {
    return res.status(404).json({ success: false, error: '文档不存在' });
  }

  return res.json({ success: true, document });
});

// API 路由 - 删除文档
router.delete('/api/documents/:id', requireVerifiedSession, (req, res) => {
  const { id } = req.params;

  deleteDocument(id);

  log('info', `文档已删除: ${id}`);
  return res.json({ success: true, id });
});

export { router };
