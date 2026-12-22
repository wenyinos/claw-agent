import express from 'express';
import { execFile } from 'child_process';
import { log } from '../lib/logger.js';
import { sessions, generateSessionId } from '../lib/sessions.js';
import {
  getVerifyState,
  registerVerifyFailure,
  clearVerifyAttempts,
  verifyKeyMatch,
  validateAccessKeyStrength
} from '../lib/rateLimiter.js';
import { getClientIp, normalizeIp } from '../lib/utils.js';
import { getConfig, requireVerifiedSession } from './helpers.js';

const router = express.Router();

// 验证 ACCESS_KEY 强度（在服务器启动时调用）
export function validateAccessKey() {
  const { ACCESS_KEY } = getConfig();
  if (process.env.NODE_ENV === 'production' && !validateAccessKeyStrength(ACCESS_KEY)) {
    throw new Error('生产环境 ACCESS_KEY 强度不足：至少 12 位且包含字母与数字');
  }
  if (ACCESS_KEY === 'zeroclaw2026') {
    log('warn', '检测到默认 ACCESS_KEY，建议尽快在 .env 中替换');
  }
}

// API 路由 - 获取配置
router.get('/api/config', (req, res) => {
  log('info', '返回 Gateway 配置信息');
  const { GATEWAY_URL, TOKEN, USE_PICOCLAW, PICOCLAW_URL, PICOCLAW_TOKEN, IMAGE_UPLOAD_ENABLED } = getConfig();
  const activeUrl = USE_PICOCLAW ? PICOCLAW_URL : GATEWAY_URL;
  const activeToken = USE_PICOCLAW ? PICOCLAW_TOKEN : TOKEN;
  res.json({
    gatewayUrl: activeUrl,
    hasServerToken: Boolean(activeToken),
    backend: USE_PICOCLAW ? 'picoclaw' : 'zeroclaw',
    imageUploadEnabled: IMAGE_UPLOAD_ENABLED
  });
});

// API 路由 - 验证访问密钥
router.post('/api/verify', (req, res) => {
  const { key } = req.body;
  const clientIp = normalizeIp(getClientIp(req));
  const verifyState = getVerifyState(clientIp);
  const { ACCESS_KEY, SESSION_TTL_MS } = getConfig();

  if (verifyState.blocked) {
    const seconds = Math.ceil(verifyState.blockRemainingMs / 1000);
    log('warn', `验证请求被限流: ${clientIp}, remaining=${seconds}s`);
    res.set('Retry-After', String(seconds));
    return res.status(429).json({
      success: false,
      message: `尝试次数过多，请 ${seconds} 秒后再试`,
      retryAfterSeconds: seconds,
      blockedUntil: verifyState.blockedUntil,
      remainingAttempts: 0
    });
  }

  if (!key) {
    log('warn', '验证请求缺少密钥');
    return res.status(400).json({ success: false, message: '缺少密钥' });
  }

  if (verifyKeyMatch(key, ACCESS_KEY)) {
    const sessionId = generateSessionId();
    sessions.set(sessionId, { verified: true, timestamp: Date.now() });
    clearVerifyAttempts(clientIp);
    log('info', `验证成功，会话 ID: ${sessionId}`);
    return res.json({ success: true, sessionId, expiresInMs: SESSION_TTL_MS });
  }

  registerVerifyFailure(clientIp);
  const updatedState = getVerifyState(clientIp);
  if (updatedState.blocked) {
    const seconds = Math.ceil(updatedState.blockRemainingMs / 1000);
    log('warn', `验证失败后触发限流封禁: ${clientIp}, remaining=${seconds}s`);
    res.set('Retry-After', String(seconds));
    return res.status(429).json({
      success: false,
      message: `尝试次数过多，请 ${seconds} 秒后再试`,
      retryAfterSeconds: seconds,
      blockedUntil: updatedState.blockedUntil,
      remainingAttempts: 0
    });
  }

  log('warn', `验证失败: ${clientIp}, remaining=${updatedState.remainingAttempts}`);
  return res.status(401).json({
    success: false,
    message: '密钥错误',
    remainingAttempts: updatedState.remainingAttempts
  });
});

// API 路由 - 执行命令（受限）
router.post('/api/execute', requireVerifiedSession, (req, res) => {
  const { command } = req.body;
  if (!command || typeof command !== 'string') {
    return res.status(400).json({ success: false, error: '缺少命令参数' });
  }

  const trimmed = command.trim();
  if (!trimmed) {
    return res.status(400).json({ success: false, error: '命令不能为空' });
  }

  if (/[;&|`$(){}!<>]/.test(trimmed)) {
    log('warn', `拒绝危险字符命令: ${trimmed}`);
    return res.status(403).json({ success: false, error: '命令包含不允许的字符' });
  }

  const parts = trimmed.split(/\s+/);
  const binary = parts[0];
  const args = parts.slice(1);

  const allowedCommandArgs = new Map([
    ['uname', [[]]],
    ['ls', [[], ['/tmp'], ['-la', '/tmp'], ['-la']]],
    ['cat', [['/proc/version'], ['/proc/cpuinfo'], ['/proc/meminfo']]],
    ['uptime', [[]]],
    ['df', [[], ['-h'], ['-h', '/']]],
    ['free', [[], ['-h']]],
    ['whoami', [[]]],
    ['date', [[]]],
    ['id', [[]]],
    ['pwd', [[]]]
  ]);

  const allowedArgsList = allowedCommandArgs.get(binary);
  const isAllowed = allowedArgsList?.some((allowedArgs) => {
    return allowedArgs.length === args.length && allowedArgs.every((arg, index) => arg === args[index]);
  });

  if (!isAllowed) {
    log('warn', `拒绝执行命令: ${command}`);
    return res.status(403).json({
      success: false,
      error: '命令不被允许，仅允许受限的系统信息查询命令'
    });
  }

  log('info', `执行命令: ${binary} ${args.join(' ')}`.trim());

  execFile(binary, args, { timeout: 10000, maxBuffer: 50000, shell: false }, (error, stdout, stderr) => {
    if (error) {
      log('error', `命令执行失败: ${error.message}`);
      return res.json({
        success: false,
        error: error.message,
        output: stderr || stdout
      });
    }

    const output = stdout || stderr;
    log('info', `命令执行成功，输出: ${output.length} 字符`);
    res.json({ success: true, output: output.trim() });
  });
});

export { router };
