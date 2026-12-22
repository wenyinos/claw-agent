# Claw Agent

[English](./README.md)

Claw Agent 是 ZeroClaw / PicoClaw AI Gateway 的轻量 Web 聊天界面（Node.js + SQLite）。

## 2.3.5

- 移除遗留记忆后端（`/api/memories`、`memories` 表与 `MEMORY_ENABLED`）。
- 后端路由按领域拆分，前端拆出 Markdown 模块与三份 CSS 文件。
- 修复收藏状态响应、退出登录后重连、设置保存假成功提示、主题监听重复绑定与 `limit` 校验。
- 会话清理与设置更新改为批量写库。
- 清理死代码，并移除旧 `CLAUDE.md`（合并进 `AGENTS.md`）。

见 [CHANGELOG.md](CHANGELOG.md)。

## 快速开始

```bash
npm install
npm start
```

开发模式：

```bash
npm run dev
```

默认访问地址：`http://localhost:3332`  
登录时输入 `.env` 中的 `ACCESS_KEY`。

> 默认密钥 `zeroclaw2026` 仅用于开发，生产环境请立即替换。

## 环境变量

所有配置选项请查看 `.env.example` 文件，其中包含详细注释说明。

## 核心功能

- Access Key 认证，服务端会话验证
- **多后端支持**：通过 `AI_BACKEND` 环境变量切换 ZeroClaw 和 PicoClaw
- WebSocket 聊天（`/ws/chat` 代理到 Gateway）
- **等待反馈与逐字渲染**：发送后立即显示输入指示器，回复到达后逐字呈现
- **消息操作**：复制、回复、收藏、删除、重新生成
- **停止**：中止逐字动画并立即显示已收到的完整内容，同时通过网关 `/stop` 命令中止服务端生成
- **图片上传**：支持 PicoClaw 视觉识别（仅 PicoClaw 模式）。图片能送达模型，但**不会写进数据库**——刷新后的历史消息显示「图片未保存」占位提示，避免数据库膨胀
- **斜杠命令**：私聊输入框输入 `/` 唤起命令面板（13 条网关命令，支持过滤与键盘导航）；`/context` 渲染为上下文用量进度条
- **重复回复去重**：网关重试与跨连接广播产生的同源副本只渲染一次；网关错误文本（如空响应）以固定占位文字替代
- **标签页隔离**：每个浏览器标签页/设备使用独立网关会话，同一会话开多处不再产生重复回复
- **主动消息**：网关主动推送（心跳任务、定时任务、子代理结果）以通知形式呈现并持久化
- **Markdown 渲染**：标题、有序/无序/嵌套列表、任务列表、引用、表格（含列对齐）、分隔线、代码块（带语言标签，保留缩进换行、长行横向滚动）、行内代码、粗体/斜体/删除线、链接
- 聊天记录自动保存到 SQLite 数据库（原子写入：先写临时文件再原子替换，崩溃不会损坏数据库）
- **会话管理**：新建、恢复、导出 Markdown、删除（私聊与群聊各自独立）
- **会话时间线**：会话记录按「今天／昨天／本周更早／更早」分组，左侧列出每条会话的首条用户消息摘要、消息数与更新时间，右侧按角色与时间展示完整对话（同样走 Markdown 渲染）
- **导出聊天记录**：设置页一键下载 SQLite 整库文件（`data/chat.db`）
- 导出的 Markdown 仅保留对话内容，过滤工具/调试输出、系统占位文案与超时提示；纯图片消息保留占位说明
- **跨会话回复保护**：私聊提问后切换了会话，迟到的回复会保存到原会话，绝不污染当前会话
- 响应式布局，优化屏幕信息密度
- 自动心跳保活，断线自动重连

## 新功能特性

### 多助手群聊

- 一个聊天室多个 AI 助手
- 3个默认助手：Claw Agent、Code Bot、Writer
- **@提及触发**：输入 `@coder` 或 `@writer` 指定助手回复
- **全员回复**：不带 @提及发送，所有助手**同时**回复
- **助手设置**：表单化编辑名称、头像、颜色、提示词与触发词（必填与重名校验，触发词自动补 `@` 并去重），各助手按自己的人设回复
- **会话管理**：与私聊同构，可新建、切换、继续、导出、删除
- 超时兜底：单个助手 90 秒无响应则标记超时

> **并发回复的实现**：每个助手使用独立的 WebSocket 连接，并携带专属的网关会话标识
> （`gw_session`）。实测 Gateway 对**同一会话**的并发请求是覆盖式的（只有最后一条能得到
> 完整回复），而不同会话之间是真并行——因此三助手的回复耗时约为最慢者（约 10 秒），
> 而非串行叠加（约 30 秒）。会话标识还带设备后缀：多台设备打开同一群聊会话时互不覆盖、
> 也不会收到彼此的回复。

### SQLite 数据库存储

- 所有消息存储在 `data/chat.db`（sql.js / WASM）
- 私聊、群聊、设置、文档分表存储
- 首次运行自动初始化，升级时自动补列迁移，均无需手动操作
- 每次写入会重写整个数据库文件（图片、贴纸等二进制内容存文件系统而非入库）
- 写入是原子的：先写临时文件再 rename 覆盖 `chat.db`，写盘中途崩溃不会损坏数据库
- 删除会话用单条 SQL 一次移除全部消息
- **聊天图片不入库**：`images` 列对内联 base64 只保留占位符（`__image_omitted__`），贴纸等短静态引用原样保留，消息的图片张数信息不丢
- 老库中已存的图片数据**在每次启动时自动**替换为占位符，并回收释放的空间；日志会打印 `库体积 X → Y`，便于确认是否生效

> **升级提示（v2.1.0）**：`group_messages` 新增 `session_id` 列。启动时会自动检测并
> `ALTER TABLE`，存量群聊消息归入名为 `group-legacy` 的历史会话，不会丢失。

> **升级提示（v2.1.3）**：聊天图片不再入库。升级后首次启动会把库中存量图片替换为
> 占位符并压缩文件。清理是幂等的、每次启动都会执行，且**绝不阻断服务启动**：若压缩
> 无法完成（例如临时空间不足），只记录警告并在后续启动重试。迁移与压缩均为原地改写
> 且无回滚机制，**升级前请备份 `data/chat.db`**。

### 基于 URL 的会话

- 私聊会话：`http://localhost:3332?session=xxx`
- 群聊会话：`http://localhost:3332?group=xxx`
- 分享 URL 即可分享完整对话
- "继续聊天"功能跳转到对应会话 URL
- 刷新页面后消息保留

### 斜杠命令

私聊输入框输入 `/` 唤起命令面板；命令由 Gateway 自行解析（不消耗 LLM），命令与结果都会保留在会话记录中。

| 命令 | 说明 |
|---|---|
| `/help` | 显示可用命令 |
| `/context` | 当前网关会话的 token 用量（渲染为进度条） |
| `/stop` | 中止当前服务端生成任务 |
| `/show model` / `/show agents` | 查看当前模型 / Agent 运行状态 |
| `/list models` / `/list skills` / `/list mcp` / `/list agents` / `/list channels` | 列出已配置资源 |
| `/switch model to <name>` | 切换模型（需 `model_list` 配置多个模型） |
| `/use <skill> [message]` | 指定下一个请求使用的技能 |
| `/btw <question>` | 旁路提问，不改变会话历史 |

> 命令集以所安装的 PicoClaw 版本为准（已在 0.3.1 验证）。带参数命令选中后填入输入框待补全；
> 无参数命令直接执行。

### 贴纸面板

- 20个内置 Emoji，点击插入到输入框
- **自定义贴纸**：上传后存为 `data/stickers/` 下的文件，由 `/stickers` 静态服务提供
- 限制 png/jpg/gif/webp、单张 2MB；删除接口带文件名白名单与目录归属校验

### 设置面板

- 用户名和助手名称自定义
- **主题**：三套配色（暖色 / 粉色 / 浅蓝），每套各有亮色与暗色；顶部按钮在当前配色内切换明暗，设置页下拉可直选全部六种。主题按设备保存在本机，服务端设置里的值只作为新设备的初始值
- 浏览器通知开关
- **数据管理**：一键导出聊天记录数据库文件（`chat-records-<日期>.db`）
- 设置更新后经 SSE 推送到其他已打开的标签页

### 实时更新（SSE）

- `GET /api/stream` 建立连接，首帧下发快照，其后 25 秒心跳
- 目前仅**设置与贴纸变更**会广播；消息与控制台事件的广播接口已预留但尚未接入
- 快照同时触发私聊历史补拉：断线期间其他端发送的消息会在重连后自动同步
- 无在途提问时到达的消息（心跳任务、定时任务、子代理推送，见 PicoClaw 心跳功能）以主动消息通知呈现并持久化
- 断线自动重连

### PWA 支持

- Service Worker 离线缓存
- 可安装为桌面/移动应用
- 包含 manifest.json

## 架构说明

```
server.js              # 主入口（配置、启动）
lib/
  logger.js            # 日志模块
  sessions.js          # 会话管理
  rateLimiter.js       # 限流模块
  utils.js             # 工具函数
  ws-proxy.js          # WebSocket 代理
  database.js          # SQLite 数据库模块
routes/
  api.js               # REST API 路由装配
  helpers.js           # 公共配置、limit 校验、会话中间件
  system.js            # /api/config、/api/verify、/api/execute
  settings.js          # /api/settings
  chat.js              # 私聊接口
  group.js             # 群聊接口
  sessions.js          # 会话记录、forge 清理、数据库导出
  assistants.js        # 助手管理
  stickers.js          # 贴纸文件读写接口
  console.js           # 控制台内存事件
  documents.js         # 文档接口
  stream.js            # SSE 实时流
data/
  chat.db              # SQLite 数据库（自动创建）
  stickers/            # 自定义贴纸文件（自动创建）
public/
  index.html           # 主页面
  css/base.css         # 基础样式：设计令牌、布局、聊天界面
  css/panels.css       # 控制台、文档、设置、模态框、响应式
  css/features.css     # 图片预览、贴纸、助手界面、动画
  js/chat.js           # 前端逻辑（ClawAgent 类）
  js/markdown.js       # Markdown 渲染工具
  sw.js                # Service Worker
  manifest.json        # PWA 配置
```

## API 接口

### 认证
- `POST /api/verify` — 验证访问密钥

### 配置
- `GET /api/config` — 获取服务器配置
- `GET /api/settings` — 获取用户设置
- `PUT /api/settings` — 更新设置

### 私聊
- `GET /api/chat/messages` — 获取聊天消息
- `POST /api/chat/send` — 发送消息
- `DELETE /api/chat/messages/:id` — 删除消息
- `POST /api/chat/messages/:id/favorite` — 切换收藏

### 群聊
- `GET /api/group/messages` — 获取群聊消息（可按 `session_id` / `assistant_id` 过滤）
- `POST /api/group/send` — 发送群聊消息
- `POST /api/group/reply` — 助手回复
- `PUT /api/group/messages/:id` — 更新消息内容
- `DELETE /api/group/messages/:id` — 删除消息

### 群聊会话
- `GET /api/group/sessions` — 获取群聊会话列表
- `GET /api/group/sessions/:id` — 获取会话详情（含导出用 Markdown）
- `DELETE /api/group/sessions/:id` — 删除整个会话

### 助手管理
- `GET /api/assistants` — 获取助手列表
- `POST /api/assistants` — 创建助手
- `PUT /api/assistants/:id` — 更新助手（名称与提示词不可置空）
- `DELETE /api/assistants/:id` — 删除助手（默认助手不可删除）

### 会话管理
- `GET /api/sessions` — 获取会话列表（含 `createdAt` 与 `preview`：该会话首条用户消息摘要）
- `GET /api/sessions/:id` — 获取会话详情
- `DELETE /api/sessions/:id` — 删除会话
- `POST /api/sessions/forge` — 清理会话

### 文档
- `GET /api/documents` — 获取文档列表

### 其他
- `GET /api/export/database` — 下载聊天记录数据库（SQLite 文件）
- `GET /api/stickers` — 获取贴纸列表
- `POST /api/stickers` — 上传贴纸（data URL，落盘到 `data/stickers/`）
- `DELETE /api/stickers/:id` — 删除贴纸
- `POST /api/execute` — 执行受限的系统信息查询命令（白名单）
- `GET /api/console/events` — 获取控制台事件
- `GET /api/stream` — SSE 端点

## 部署指南

### 环境要求

- Node.js 18+
- npm 或 yarn

### 部署步骤

1. **克隆仓库**
   ```bash
   git clone https://github.com/wenyinos/claw-agent.git
   cd claw-agent
   ```

2. **安装依赖**
   ```bash
   npm install
   ```

3. **配置环境变量**
   ```bash
   cp .env.example .env
   # 编辑 .env 文件，填入你的配置
   ```

4. **启动服务**
   ```bash
   # 生产模式
   npm start

   # 开发模式（自动重载）
   npm run dev
   ```

5. **访问应用**
   浏览器打开 `http://localhost:3332`

### Docker 部署（可选）

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 3332
CMD ["node", "server.js"]
```

```bash
docker build -t claw-agent .
docker run -p 3332:3332 -v ./data:/app/data claw-agent
```

### Nginx 反向代理

```nginx
server {
    listen 80;
    server_name chat.example.com;

    location / {
        proxy_pass http://localhost:3332;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

## 数据备份

备份 `data/` 目录即可保留：
- `chat.db` — 所有消息和设置
- `stickers/` — 自定义贴纸

升级到 v2.1.3 后首次启动会压缩 `chat.db`（清理存量图片数据）。请在**重启前**完成备份：
清理过程会原地改写数据库文件。

## 故障排除（WebSocket 握手 401）

如果代理连接后立即断开（`1006/1011`），通常是 Gateway 握手认证失败。

直接连接 Gateway 验证握手状态：

```bash
curl --http1.1 -sv "http://127.0.0.1:42617/ws/chat?session_id=test&token=<TOKEN>" \
  -H "Connection: Upgrade" \
  -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" \
  -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "x-api-key: <TOKEN>" \
  -H "x-zeroclaw-token: <TOKEN>" \
  -o /dev/null
```

- 返回 `HTTP/1.1 101 Switching Protocols`：Gateway 握手正常，检查代理/前端状态
- 返回 `HTTP/1.1 401 Unauthorized`：Gateway 配对/Token 配置不匹配

## 安全说明

- 登录接口包含速率限制和临时封禁
- `/api/execute` 仅允许白名单命令，阻止注入字符
- 配置 `ALLOWED_ORIGINS` 并使用强密钥
- SQLite 数据库文件应定期备份

## 许可证

MIT + NO CLAUDE License (MITNC-1.0)
