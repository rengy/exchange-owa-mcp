# exchange-owa-mcp

[![CI](https://github.com/rengy/exchange-owa-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/rengy/exchange-owa-mcp/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/exchange-owa-mcp.svg)](https://www.npmjs.com/package/exchange-owa-mcp)

> 基于 Model Context Protocol (MCP) 的 Exchange 邮件服务。通过 Exchange Web Services (EWS)
> 为 LLM / Agent 提供受控的邮件读写、附件处理与邮箱管理能力。

**当前状态：M3 已实现**（19 个工具全部完成）：8 个 core 工具、4 个 discovery 工具、
1 个 attachments 工具、6 个 mailbox 工具。`mode=full` 注册全部 19 个；默认 `standard`
且 toolsets 为 `core,discovery,attachments` 时注册 **12 个**。

## 快速开始

```bash
# 任选其一
npm i -g exchange-owa-mcp        # 全局安装
npx -y exchange-owa-mcp@latest   # 免安装

# 必填环境变量
export EWS_MCP_SERVER_URL="https://owa.example.com/EWS/Exchange.asmx"
export EWS_MCP_USERNAME="CORP\\user"          # 域账号走 NTLM
export EWS_MCP_EMAIL="user@example.com"
export EWS_MCP_PASSWORD="your-password"

# 自检：查看当前配置下会注册哪些工具
exchange-owa-mcp --print-tools

# 以 stdio 启动（默认；MCP 客户端会自己拉起，一般不用手敲）
exchange-owa-mcp

# 以 Streamable HTTP 启动
exchange-owa-mcp --transport http --host 127.0.0.1 --port 3000 --auth-token-env EWS_MCP_AUTH_TOKEN
```

HTTP 模式端点：`POST /mcp`（Streamable HTTP，无状态）、`GET /healthz`。
非回环监听必须配置 Bearer 令牌，否则拒绝启动。

## MCP 客户端配置

stdio（Claude Desktop / Claude Code / DSH / VS Code）：

```json
{
  "mcpServers": {
    "exchange": {
      "command": "npx",
      "args": ["-y", "exchange-owa-mcp@latest"],
      "env": {
        "EWS_MCP_SERVER_URL": "https://owa.example.com/EWS/Exchange.asmx",
        "EWS_MCP_USERNAME": "CORP\\user",
        "EWS_MCP_EMAIL": "user@example.com",
        "EWS_MCP_PASSWORD": "your-password"
      }
    }
  }
}
```

Streamable HTTP：

```json
{
  "mcpServers": {
    "exchange": {
      "type": "http",
      "url": "http://127.0.0.1:3000/mcp",
      "headers": { "Authorization": "Bearer ${EWS_MCP_AUTH_TOKEN}" }
    }
  }
}
```

## 核心工具（core，8）

| 工具 | 作用 | 关键点 |
|:---|:---|:---|
| `list_emails` | 按文件夹/时间/发件人/主题/AQS 列出邮件 | 只读；多文件夹归并；可选正文预览 |
| `get_email` | 读取单封邮件详情 | 只读；`text` / `html` / `both`；正文截断；附件元数据 |
| `send_email` | 新建邮件 | **必填 `delivery`**：`draft` 存草稿 / `send` 立即投递 |
| `send_reply` | 回复/全部回复 | 同上；引用由 Exchange 生成 |
| `send_forward` | 转发 | 同上；原邮件附件由 Exchange 保留 |
| `update_draft` | 修改草稿 | 收件人/主题/正文/附件增删 |
| `send_draft` | 发送已审阅草稿 | 不可撤销 |
| `delete_emails` | 批量删除邮件 | 软删/硬删；仅 `full` |

## 邮箱管理工具（mailbox，6）

| 工具 | 作用 |
|:---|:---|
| `list_folders` | 列出文件夹树、未读/总数、well-known 别名 |
| `resolve_recipients` | 用姓名/别名解析确切邮箱 |
| `download_attachment` | 按 ID/名称下载附件，支持落盘或 base64 |
| `create_folder` / `rename_folder` / `delete_folder` / `empty_folder` | 文件夹管理（删除/清空仅 `full`） |
| `move_emails` / `mark_emails` | 批量移动、标记 |

- `delivery` **没有默认值**，Agent 必须显式选择；`send` 不可撤销，建议默认用 `draft`。
- 撰写类工具失败不重试；返回 `retryable:false`，并提示到「已发送/发件箱」核对。
- HTML 正文按白名单严格校验；包含 `<style>`、`<script>`、`class`、事件属性、危险 URL、HTML 注释或白名单外标签/属性时，直接返回 `INVALID_ARGUMENT` 并列出规范，不再静默过滤。表格结构属性（`colspan`/`colgroup` 等）保留；整文档只取 `<body>`，样式须写成元素上的内联 `style` 属性。
- 附件入参见 [tools.md §2.5](./docs/tools.md)：`path` 与 `content_base64` 二选一；
  `path` 必须位于 `EWS_MCP_ALLOWED_UPLOAD_DIRS` 内（stdio 默认 `[~, cwd]`，HTTP 默认禁用）。
- 默认 `mode=standard` 且 toolsets 为 `core,discovery,attachments` 时注册 12 个工具；`mailbox` 需显式启用。

## 环境变量

所有配置统一 `EWS_MCP_*` 前缀（不再读取 `EXCHANGE_*`）。完整列表见
[design.md §8.2](./docs/design.md#82-环境变量统一-ews_mcp_)。

| 变量 | 说明 |
|:---|:---|
| `EWS_MCP_SERVER_URL` | EWS 地址，或裸主机名（自动补 `/EWS/Exchange.asmx`） |
| `EWS_MCP_USERNAME` | `DOMAIN\user` 或 UPN |
| `EWS_MCP_EMAIL` | 邮箱地址 |
| `EWS_MCP_PASSWORD` | 密码（也可用配置文件里的 `passwordEnv` / `passwordFile`） |
| `EWS_MCP_TLS_MODE` | `default`（TLS1.2+）或 `compat`（旧服务器） |
| `EWS_MCP_VERIFY_SSL` | 默认 `true`；设为 `false` 才跳过证书校验 |
| `EWS_MCP_CA_FILE` | 自定义 CA（PEM） |
| `EWS_MCP_MODE` | `read-only` / `standard` / `full` |
| `EWS_MCP_TOOLSETS` | 可选 `core,discovery,attachments,mailbox`；默认 `core,discovery,attachments` |
| `EWS_MCP_TRANSPORT` | `stdio` / `http` |
| `EWS_MCP_AUTH_TOKEN` | HTTP Bearer 令牌 |
| `EWS_MCP_ALLOWED_UPLOAD_DIRS` | 附件本地路径白名单（逗号分隔）；stdio 默认 `~,cwd`，HTTP 默认空 |
| `EWS_MCP_MAX_ATTACHMENT_MB` | 单个附件上限，默认 25 |
| `EWS_MCP_MAX_RECIPIENTS` | 单封邮件收件人上限，默认 100 |
| `EWS_MCP_ALLOWED_RECIPIENT_DOMAINS` | 收件人域白名单（逗号分隔），空=不限制 |
| `EWS_MCP_TIMEZONE` | 展示用时区，默认 `Asia/Shanghai` |
| `EWS_MCP_DOWNLOAD_DIR` | 附件默认下载目录，默认 `~/Downloads/exchange-owa-mcp` |

## 开发

```bash
npm install
npm run check        # lint + typecheck + test
npm run build
npm run dev -- --print-tools
```

CI 见 `.github/workflows/ci.yml`（Node 22/24）；npm 发布流程见 [docs/release.md](./docs/release.md)。

## 设计文档

| 文档 | 内容 |
|:---|:---|
| [docs/design.md](./docs/design.md) | 总体设计：技术选型、架构、传输、配置、安全、测试、发布、里程碑、风险 |
| [docs/tools.md](./docs/tools.md) | 工具契约：19 个工具的参数、返回、注解、可见性矩阵 |
| [docs/analysis-r2.md](./docs/analysis-r2.md) | 第二轮分析：SSE 存废、EWS 客户端调研、发送模型、环境变量与多账号 |
| [docs/m1-acceptance.md](./docs/m1-acceptance.md) | M1 真实邮箱验收记录（连接耗时、TLS/证书结论） |
| [docs/m2-acceptance.md](./docs/m2-acceptance.md) | M2 真实邮箱验收记录（5 个核心工具、草稿/发送、附件、错误路径） |
| [docs/m3-acceptance.md](./docs/m3-acceptance.md) | M3 真实邮箱验收记录（19 个工具、文件夹/草稿/移动/标记/删除） |
| [docs/release.md](./docs/release.md) | CI、npm 发布流程与 tag 规范 |
| [docs/security.md](./docs/security.md) | CodeQL、依赖审查与 npm audit |

## 排障

| 现象 | 处理 |
|:---|:---|
| `unable to verify the first certificate` | 未配置 `EWS_MCP_CA_FILE` 时会自动加载系统证书；若企业根仍未装进系统，用 `EWS_MCP_CA_FILE` 指向企业根证书，或临时 `EWS_MCP_VERIFY_SSL=false` |
| 握手失败、提示协议版本过旧 | 旧服务器只支持 TLS 1.0/1.1 时设置 `EWS_MCP_TLS_MODE=compat`（安全性下降，仅限内网） |
| `AUTH_FAILED` | 确认 `EWS_MCP_USERNAME` 使用 `DOMAIN\user` 形式（走 NTLM），以及密码是否正确 |
| 非回环监听启动失败 | 设置 `EWS_MCP_AUTH_TOKEN`，或改回 `127.0.0.1`；确需裸奔加 `--allow-insecure-http` |

> 系统 CA 自动加载依赖 Node 的 `tls.getCACertificates`（Node ≥ 22.15）：Linux 读 OpenSSL 信任目录，
> Windows 读系统证书存储，macOS 读默认/系统钥匙串。更早版本只用 Node 内置根，请配置 `EWS_MCP_CA_FILE`。

## 目标定位

面向**本地部署的 Exchange Server 2016/2019**（EWS 完全可用）。
Microsoft Exchange Online 的 EWS 已于 2026-10-01 起默认封禁、2027-04-01 彻底移除，M365 场景需改用
Graph（本项目 P2 规划）。

## 许可证

MIT。
