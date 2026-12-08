# Changelog

## 0.3.0 (2026-12-08)

M3：剩余 12 个工具与真实邮箱验收。

- 发现：`list_folders`（文件夹树/计数/well-known）、`resolve_recipients`（EWS ResolveName）。
- 附件：`download_attachment`（按 ID/名称、落盘或 base64、路径白名单、SHA-256）。
- 草稿：`update_draft`（收件人/主题/正文/附件增删）、`send_draft`。
- 文件夹：`create_folder`、`rename_folder`、`delete_folder`、`empty_folder`（系统文件夹保护、递归统计）。
- 批量：`move_emails`（可自动建目标）、`mark_emails`（已读/标记/重要性）、`delete_emails`（软删/硬删）。
- 默认注册 10 个工具，`mode=full` 注册全部 19 个。
- 修复：附件 ID 映射（库返回字符串而非对象）、文件夹 well-known 数字枚举、空文件夹递归计数。
- 测试：新增 19 工具可见性断言；全套 32 个用例通过。
- 真实邮箱验收：19 个工具主链路 + 越权路径/系统文件夹/永久删除等边界全部通过。

## 0.2.0 (2026-12-08)

M2：引擎与 5 个核心邮件工具。

- 引擎：`MailEngine` 接口 + `EwsEngine`（查询/详情/撰写三个方法），懒加载 EWS 连接、统一超时与错误映射。
- 工具：`list_emails`、`get_email`、`send_email`、`send_reply`、`send_forward`（core，写类要求 `delivery`）。
- 查询：多文件夹归并、日期/发件人/主题/AQS/未读/附件/重要性过滤、分页排序、可选正文预览。
- 详情：`text`/`html`/`both` 正文、截断、附件元数据、Internet 头；正文缺失时由 HTML 转文本。
- 撰写：HTML 清洗、附件（`path`/`content_base64`）、重要性、已读回执；回复/转发保留 Exchange 引用与原文附件。
- 回复/转发：使用 `BodyPrefix` 生成引用、补空行、固定 `Re:`/`Fw:` 主题；reply-all 收件人按技能算法计算；
  修正引用时间显示为 UTC 的问题（强制 `TimeZoneContext`）。
- 安全：收件人格式/数量/域白名单，附件目录白名单与大小上限，HTML 去脚本/事件属性。
- 适配：规避 `ews-javascript-api` 正文未转义、`ResponseMessage` 无附件集合、发送后 id 为空三个问题。
- 测试：新增附件解析、`MailService` 校验用例；全套 31 个用例通过。
- 真实邮箱验收：5 个工具、草稿/直发、附件、回复/转发、错误路径全部通过；测试邮件已清理。
- 与技能边界对照：长文本、空正文、多人 reply-all、`Re:` 主题、Cc/Bcc 均一致；确认技能会丢失回复/转发附件，MCP 保留。

## 0.1.0 (2026-12-08)

M1：骨架与诊断能力。

- CLI：`--help` / `--version` / `--dry-run` / `--print-tools`，以及传输、工具、配置相关参数。
- 配置：`EWS_MCP_*` 统一前缀，CLI > 环境变量 > 配置文件 > 默认值；`--dry-run` 输出脱敏后的生效配置与校验问题。
- 传输：stdio（`serveStdio`）与无状态 Streamable HTTP（`POST /mcp`、`GET /healthz`、Bearer 鉴权、Host/Origin 校验）。
- 工具：`get_account_info`、`test_connection`（discovery，只读）。
- 引擎：基于 `ews-javascript-api` 的最小探测链路（NTLM/Basic、TLS default/compat、自定义 CA、超时映射）。
- 测试：配置、工具选择、stdio 与 HTTP 传输共 19 个用例。
- 真实邮箱验收通过（内网 OWA，EWS 往返 165–200ms）；详见 `docs/m1-acceptance.md`。
- 修复：TLS 证书错误会把 axios 堆栈带入工具结果；现只保留首行并给出 `EWS_MCP_CA_FILE` / `EWS_MCP_VERIFY_SSL` 提示。
- 新增：未配置 `EWS_MCP_CA_FILE` 时自动加载系统证书（`tls.getCACertificates('system')` → 内置根 → OS bundle），
  `test_connection` 返回 `ca_source` / `ca_count`。
