# Changelog

## 0.1.9 (2026-12-28)

- 移除 `html-to-text` 依赖，改为内部 HTML 转文本实现（`src/engine/ews/html-to-text.ts`，基于 `htmlparser2@12.0.0` / `domutils@4.1.2`），消费者安装该包时也不再解析到存在 high 漏洞的依赖链。
- 移除 0.1.8 中仅对仓库根生效的 `npm overrides`。
- 当前审计剩余 3 个 moderate（`ews-javascript-api` 间接依赖 `uuid` / `@azure/msal-node`），无 high/critical。
- 新增 HTML 转文本单元测试；总计 10 个测试文件 / 47 个用例。

## 0.1.8 (2026-12-28)

- 修复 Security 定时扫描的 `npm audit` 失败：在 `package.json` 增加 `overrides`，将 `html-to-text` 的 `htmlparser2` 固定到 `12.0.0`，使用已修复的 `domutils@4.1.2`，移除 3 个 high 漏洞。
- 通过 `npm audit fix` 将 `hono` 从 `4.13.24` 升至 `4.13.28`。
- 当前仅余 3 个 moderate（`ews-javascript-api` 间接依赖 `uuid` / `@azure/msal-node`），无 high/critical；`npm audit --audit-level=high` 通过。

## 0.1.7 (2026-12-20)

- 简化 MCP server instructions：只说明 MCP 用途、适用场景与安全边界，不再承载操作细节。
- 发送/删除类规则迁移到工具描述与参数说明（`delivery`、`message_id`/`draft_id`、文件夹别名、破坏性操作确认等）。
- HTML 正文改为严格校验：包含 `<style>`、`<script>`、`class`、`id`、事件属性、危险 URL、HTML 注释或白名单外标签/属性时直接返回 `INVALID_ARGUMENT`，错误中列出违规项与完整规范，不再静默过滤。
- 保留表格结构属性（`colspan`/`colgroup`/`cellpadding` 等）与内联 `style`；完整 HTML 文档只取 `<body>`，`<head>` 中的 `<style>`/`<script>` 也会被拒绝。
- 测试更新为 9 个测试文件 / 44 个用例。

## 0.1.6 (2026-12-08)

- 修复 HTML 清洗丢失表格结构的问题：保留 `colspan` / `rowspan` / `colgroup` / `col` /
  `caption` / `tfoot`，以及 `cellpadding`、`cellspacing`、`bgcolor`、`align`、`valign`、
  `scope`、`width`、`height` 等邮件排版属性。
- 传入完整 HTML 文档时自动只取 `<body>`，不再把 `<title>` / `<head>` 文本混入正文。
- 新增 HTML 清洗回归测试；总计 39 个用例。

## 0.1.5 (2026-12-08)

- 默认 toolsets 调整为 **core + discovery + attachments**：`standard` 默认注册 **12 个**，
  `read-only` 7 个，`full` 13 个；显式启用 mailbox 后仍为 19 个全量。
- 保留 0.1.4 的工具集分类：core 8 个（含 `update_draft` / `send_draft` / `delete_emails`），mailbox 6 个。

## 0.1.4 (2026-12-08)

- 工具集调整：`update_draft`、`send_draft`、`delete_emails` 从 mailbox 移入 **core**；mailbox 剩余 6 个工具。
- 默认启用 toolsets 改为 **core + attachments**；`standard` 默认注册 **8 个**工具，
  `full` 默认注册 9 个；`discovery` 不再默认启用，需要时显式加入 `EWS_MCP_TOOLSETS`。
- 同步更新文档、可见性矩阵与测试（35 个用例）。

## 0.1.3 (2026-12-08)

- 修复数据类工具只返回摘要、纯文本客户端拿不到数据的问题：
  `list_emails`、`get_email`、`list_folders`、`resolve_recipients`、`download_attachment`
  的 `content[0].text` 现在包含明细（邮件主题/发件人/时间/`message_id`、正文、文件夹路径、匹配邮箱、附件路径与 SHA 等）。
- `structuredContent` 保持原样，不影响结构化客户端与 UI。
- 新增文本格式化单元测试；total 35 个用例。

## 0.1.2 (2026-12-08)

- LICENSE 版权署名改为 `rengy`，不再使用真实姓名。
- `package.json` 增加 `author: rengy`。

## 0.1.1 (2026-12-08)

- 发布流程迁移到 npm Trusted Publishing（OIDC），不再依赖 `NPM_TOKEN`。
- 发布工作流支持“版本已存在则跳过”，可在手动发布后补 tag。
- GitHub Actions 升级到 `checkout@v7` / `setup-node@v7`。

## 0.1.0 (2026-12-08)

首个公开版本：M1–M3 全部交付，共 19 个工具。

### 传输与配置

- stdio（`serveStdio`）与无状态 Streamable HTTP（`POST /mcp`、`GET /healthz`、Bearer 鉴权、Host/Origin 校验）。
- `EWS_MCP_*` 统一配置，优先级 CLI > 环境变量 > 配置文件 > 默认值；支持多账号校验拒绝与 `--dry-run`。
- Node `>=22.15`，自动加载系统 CA；`TLS default/compat`、自定义 CA、代理与超时映射。
- 默认 `standard` 注册 10 个工具，`mode=full` 注册全部 19 个。

### 工具

- core：`list_emails`、`get_email`、`send_email`、`send_reply`、`send_forward`，写类必须显式 `delivery`。
- discovery：`list_folders`、`resolve_recipients`、`get_account_info`、`test_connection`。
- attachments：`download_attachment`（按 ID/名称、落盘或 base64、路径白名单、SHA-256）。
- mailbox：`update_draft`、`send_draft`、`create_folder`、`rename_folder`、`delete_folder`、`empty_folder`、
  `move_emails`、`mark_emails`、`delete_emails`。

### 引擎与兼容

- `MailEngine` + `EwsEngine`，查询/详情/撰写/文件夹/草稿/批量操作共 15 个方法。
- 修复 `ews-javascript-api` 正文未 XML 转义导致 HTML 被丢弃的问题。
- 回复/转发使用 `BodyPrefix` 保留 Exchange 引用，补齐空行与固定 `Re:` / `Fw:` 主题。
- 强制 `TimeZoneContext`，修复引用时间显示为 UTC 的问题。
- reply-all 收件人按 exchangelib 算法计算（去自己、补作者、追加 additional_to）。
- 修复附件 ID（字符串）、文件夹 well-known（数字枚举）、空文件夹递归计数。

### 安全

- 收件人格式/数量/域白名单；附件目录白名单与大小上限。
- HTML 白名单清洗（禁 `script`/`style`/事件属性/危险协议）。
- 系统文件夹禁止删除/清空；文件夹与邮件删除使用硬删/软删明确区分。

### 测试与验收

- 32 个单元/传输用例；`biome check`、`tsc --noEmit`、`vitest`、`npm run build` 全绿。
- 真实邮箱验收：19 个工具主链路、附件上下行、回复/转发、移动/标记/删除、越权路径与系统文件夹保护。
- 与 Python 技能对照：收件人、主题、正文（含引用与时区）逐字节一致；技能丢失回复/转发附件的问题未复刻。
