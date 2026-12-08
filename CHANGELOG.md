# Changelog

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
