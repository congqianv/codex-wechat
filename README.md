# wechat-codex-bridge

一个把微信接到 `codex app-server` 的轻量桥接项目。

技术路线：

- `weixin-agent-sdk` 负责微信登录和消息长轮询
- `codex app-server` 负责线程、上下文和工具执行
- 当前会话按“工作目录 -> Codex thread”维护绑定关系

## 当前能力

- 微信扫码登录并长轮询收消息
- 将微信会话绑定到 Codex thread
- 支持 `/new` `/bind <threadId>` `/list` `/cwd` `/status` `/stop`
- 支持自然语言切换目录，例如“切换到 stock 目录”
- 按工作目录自动恢复历史 thread，没有历史时自动新建
- 普通文本消息转发给 `codex app-server`

## 前置要求

- Node.js `>=22`
- 本机已安装并可执行 `codex`
- 终端里能正常完成 Codex 登录

## 安装

```bash
npm install
```

## 配置

复制 `.env.example` 后按需设置：

- `DATA_DIR`: 会话持久化目录
- `DEFAULT_CWD`: 新线程默认工作区
- `WORKSPACES`: 工作目录白名单，格式 `别名:绝对路径,别名:绝对路径`
- `CODEX_BIN`: Codex 可执行文件路径
- `CODEX_TIMEOUT_MS`: 单次 Codex 请求超时
- `CODEX_MODEL`: 可选，创建线程时默认模型
- `CODEX_SANDBOX`: `read-only` / `workspace-write` / `danger-full-access`

## 启动

```bash
npm start
```

首次启动如果没有微信登录态，会进入二维码登录流程。登录后开始长轮询。

## 微信内命令

- `/new`: 创建并绑定新线程
- `/bind <threadId>`: 绑定已有线程
- `/list`: 列出允许切换的工作目录
- `/cwd <name|path>`: 切换当前会话工作目录
- `/status`: 查看当前绑定
- `/stop`: 中断当前运行

切换目录后会立即进入该目录对应的会话：

- 如果该目录已有历史 thread，会自动恢复
- 如果该目录没有历史 thread，会自动创建并绑定

## 验证

```bash
npm test
npm run build
```

## 当前限制

- 还没有针对图片、语音、文件做 Codex 侧专门处理
- 目前默认只做文本对话主链路
- 会话存储使用本地 JSON 文件，适合单机运行

## 上传到 GitHub

仓库已默认忽略：

- `.env`
- `.data/`
- `node_modules/`
- `dist/`
