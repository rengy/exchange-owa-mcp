# exchange-owa-mcp 工具手册

> 配套文档：[design.md](./design.md)。本文件定义每个工具的名称、可见性、注解、入参、返回与示例，
> 是编码阶段的**契约来源**；实现与本文不一致时以本文为准，改动需先改文档。
> 版本 v0.2（2026-12-08 评审确认：去 SSE、`delivery` 参数、`EWS_MCP_*`、单账号、19 个工具）。
>
> **实现进度（M3，2026-12-08）**：19 个工具全部实现并通过真实邮箱验收。
> 默认 `mode=standard` 注册 12 个（core + discovery + attachments）；`mode=full` 注册 19 个。

---

## 1. 总表

| # | 工具 | Toolset | 最低 mode | readOnly | destructive | idempotent | 对应技能 action |
|:--:|:---|:---|:---|:---:|:---:|:---:|:---|
| 1 | `list_emails` | core | read-only | ✓ | — | ✓ | `fetch`（列表） |
| 2 | `get_email` | core | read-only | ✓ | — | ✓ | `fetch --message-id` |
| 3 | `send_email` | core | standard | — | — | — | `create-draft` / `send` |
| 4 | `send_reply` | core | standard | — | — | — | `reply-draft` / `reply-send` |
| 5 | `send_forward` | core | standard | — | — | — | `forward-draft` / `forward-send` |
| 6 | `list_folders` | discovery | read-only | ✓ | — | ✓ | 扩展 |
| 7 | `resolve_recipients` | discovery | read-only | ✓ | — | ✓ | 扩展 |
| 8 | `get_account_info` | discovery | read-only | ✓ | — | ✓ | 扩展 |
| 9 | `test_connection` | discovery | read-only | ✓ | — | ✓ | 扩展 |
| 10 | `download_attachment` | attachments | read-only | ✓ | — | ✓ | 扩展（技能未实现） |
| 11 | `update_draft` | core | standard | — | — | — | 扩展 |
| 12 | `send_draft` | core | standard | — | — | — | 扩展 |
| 13 | `create_folder` | mailbox | standard | — | — | ✓ | 扩展 |
| 14 | `rename_folder` | mailbox | standard | — | — | ✓ | 扩展 |
| 15 | `delete_folder` | mailbox | full | — | ✓ | ✓ | 扩展 |
| 16 | `empty_folder` | mailbox | full | — | ✓ | ✓ | 扩展 |
| 17 | `move_emails` | mailbox | standard | — | — | ✓ | 扩展 |
| 18 | `mark_emails` | mailbox | standard | — | — | ✓ | 扩展 |
| 19 | `delete_emails` | core | full | — | ✓ | ✓ | 扩展 |

契约目标：`core + discovery + attachments`、`mode=standard` → **12 个**工具
（`list_emails` `get_email` `send_email` `send_reply` `send_forward` `list_folders`
`resolve_recipients` `get_account_info` `test_connection` `download_attachment`）。
M3 实际注册：默认 12 个，`mode=full` 19 个。

---

## 2. 公共约定

### 2.1 标识与路径

| 概念 | 类型 | 规则 |
|:---|:---|:---|
| `message_id` | string | EWS `ItemId`，**完全不透明**；禁止拼接、截断、URL 编码后再传 |
| `folder` | string | 别名：`inbox` `sent` `drafts` `deleted` `junk` `outbox` `archive`；自定义用绝对路径 `/项目/2026`，大小写不敏感 |
| `attachment_id` | string | `get_email` 返回的附件标识，用于下载 |
| `draft_id` | string | 草稿的 EWS `ItemId`，用于更新/发送 |

> EWS 的 ItemId 与文件夹上下文相关。工具按 id 取件时会依次尝试 `inbox/sent/drafts/deleted/junk`；
> 仍找不到时返回 `NOT_FOUND` 并提示用 `list_emails` 重新获取。

### 2.2 时间

- 入参：`YYYY-MM-DD`（按服务时区解释，含当日）或 RFC 3339（`2026-11-30T09:00:00+08:00`）。
- 出参：RFC 3339 带偏移；每个响应附带 `timezone` 字段。
- `end_date` 只给日期时，自动补到当日 `23:59:59`。

### 2.3 分页

| 参数 | 默认 | 范围 |
|:---|:---:|:---|
| `page` | 1 | ≥ 1 |
| `page_size` | 20 | 1–100 |

返回 `pagination: { page, page_size, returned, has_more, total? }`。`total` 在 EWS 能给出 `TotalCount`
时返回，否则省略（客户端应据 `has_more` 翻页）。

### 2.4 投递语义（`delivery`）

所有撰写类工具（`send_email` / `send_reply` / `send_forward`）都必须显式传入：

| 取值 | 行为 | 返回字段 |
|:---|:---|:---|
| `"draft"` | 保存到草稿箱，可在 OWA 审阅 | `draft_id`、`saved_at` |
| `"send"` | 立即投递，不可撤销 | `sent: true`、`message_id`、`sent_at` |

- **无默认值**：缺失即 `INVALID_ARGUMENT`，不会静默发送或静默存草稿。
- `send` 不重试（防重复投递）；`draft` 也不重试（防重复草稿）。
- 可选护栏：`EWS_MCP_ALLOWED_RECIPIENT_DOMAINS`（收件人域白名单）、`EWS_MCP_MAX_RECIPIENTS`（默认 100）。

### 2.5 附件入参

```jsonc
{
  "path": "/home/me/report.pdf",        // 与 content_base64 二选一
  "content_base64": "JVBERi0xLjQK...",  // 远程部署时使用
  "filename": "report.pdf",             // 可选，缺省取 basename
  "content_type": "application/pdf"     // 可选，缺省按扩展名推断
}
```

- `path` 必须位于 `EWS_MCP_ALLOWED_UPLOAD_DIRS` 白名单内，`realpath` 后再校验。
  默认：stdio 模式为 `[~, cwd]`；http 模式为空 = 禁用 `path`（需显式配置）。
- 单个附件上限 `EWS_MCP_MAX_ATTACHMENT_MB`（默认 25）。超限 → `ATTACHMENT_TOO_LARGE`，整封邮件**不建草稿、不发送**。
- 单封邮件附件数量上限 20。

### 2.6 返回结构

```jsonc
{
  "content": [{ "type": "text", "text": "面向人的一句话摘要" }],
  "structuredContent": { /* 见各工具 */ },
  "isError": false
}
```

- `content[0].text` 必须能独立读懂（客户端 UI 会展示它）。
- `structuredContent` 字段一旦发布即视为契约，只增不改。
- 邮件正文相关输出带 `"untrusted_content": true`。

### 2.7 错误

```jsonc
{
  "isError": true,
  "content": [{ "type": "text", "text": "邮件不存在（NOT_FOUND）。" }],
  "structuredContent": {
    "error": { "code": "NOT_FOUND", "message": "Item not found: AAMk...", "hint": "用 list_emails 重新获取 message_id", "retryable": false }
  }
}
```

错误码全表见 [design.md §6.5](./design.md#65-错误模型)。

---

## 3. 工具定义

### 3.1 `list_emails` — 列出邮件

- **Toolset**：core ｜ **注解**：只读、幂等、openWorld
- **用途**：按文件夹/时间/发件人/主题/全文条件列出邮件摘要。列表**不含正文**。
- **对应技能**：`fetch`（列表）

**入参**

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `folders` | string[] | — | `["inbox"]` | 支持多个；自定义路径需 `list_folders` 确认 |
| `start_date` | string | — | — | 起始时间（含） |
| `end_date` | string | — | — | 结束时间（含） |
| `senders` | string[] | — | — | 发件人邮箱，OR 关系 |
| `subject_contains` | string[] | — | — | 主题子串，OR 关系 |
| `query` | string | — | — | AQS 全文检索，**与 senders/subject_contains/unread_only/has_attachments 互斥** |
| `unread_only` | boolean | — | false | 仅未读 |
| `has_attachments` | boolean | — | — | 有/无附件 |
| `importance` | enum | — | — | `low` / `normal` / `high` |
| `page` | integer | — | 1 | ≥ 1 |
| `page_size` | integer | — | 20 | 1–100 |
| `sort` | enum | — | `received_desc` | `received_desc` / `received_asc` |
| `include_preview` | boolean | — | false | 是否返回正文预览 |
| `preview_chars` | integer | — | 120 | 20–500，仅 `include_preview=true` 时生效 |

**返回**

```jsonc
{
  "emails": [
    {
      "message_id": "AAMkAGU2NWEz...",
      "subject": "Q4 预算复核",
      "sender": { "name": "张三", "email": "zhangsan@example.com" },
      "received_at": "2026-11-30T09:12:00+08:00",
      "sent_at": "2026-11-30T09:11:40+08:00",
      "size_bytes": 48213,
      "is_read": false,
      "has_attachments": true,
      "importance": "high",
      "folder": "inbox",
      "preview": "…"            // 仅 include_preview
    }
  ],
  "pagination": { "page": 1, "page_size": 20, "returned": 1, "has_more": false, "total": 137 },
  "folders_queried": ["inbox"],
  "timezone": "Asia/Shanghai",
  "untrusted_content": true
}
```

**EWS 要点**：`FindItems` + `ItemView(page_size, offset)`（摘要字段走默认 first-class properties）；
多文件夹各自查询后按 `received_at` 归并。

**示例**

```jsonc
// 入参
{ "folders": ["inbox"], "start_date": "2026-11-01", "senders": ["boss@example.com"], "page_size": 10 }
// 文本摘要
"收件箱 2026-11-01 起，来自 boss@example.com 的邮件共 3 封（最新：11-30 09:12 Q4 预算复核）。"
```

---

### 3.2 `get_email` — 获取邮件详情

- **Toolset**：core ｜ **注解**：只读、幂等、openWorld
- **对应技能**：`fetch --message-id`

**入参**

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_id` | string | ✓ | — | |
| `body_format` | enum | — | `text` | `text` / `html` / `both` |
| `max_body_chars` | integer | — | 20000 | 500–100000 |
| `include_headers` | boolean | — | false | 是否返回 `internet_message_headers` |
| `folder` | string | — | — | 定位提示，加速取件（可选） |

**返回**

```jsonc
{
  "message_id": "AAMk...",
  "subject": "Q4 预算复核",
  "sender": { "name": "张三", "email": "zhangsan@example.com" },
  "to": [{ "name": "李四", "email": "lisi@example.com" }],
  "cc": [], "bcc": [],
  "received_at": "2026-11-30T09:12:00+08:00",
  "sent_at": "2026-11-30T09:11:40+08:00",
  "importance": "high",
  "is_read": false,
  "has_attachments": true,
  "conversation_id": "AAQk...",
  "body": { "text": "各位好……", "html": null, "truncated": false, "chars": 842 },
  "attachments": [
    { "attachment_id": "AAMk.../att-1", "name": "预算.xlsx", "size_bytes": 23811, "content_type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
  ],
  "internet_message_headers": [],     // include_headers=true 时
  "timezone": "Asia/Shanghai",
  "untrusted_content": true
}
```

- `body.text` 缺失时由内部 HTML 转文本实现补齐（基于 `htmlparser2`）。
- 正文超限：截断并 `truncated: true`，`chars` 为原始长度。

---

### 3.3 `send_email` — 撰写并投递新邮件

- **Toolset**：core ｜ **注解**：写、非破坏、非幂等、openWorld
- **对应技能**：`create-draft`（`delivery="draft"`）/ `send`（`delivery="send"`）
- **HTML 正文规范**：写入前严格校验；不符合规范时直接返回 `INVALID_ARGUMENT`，错误中会列出具体违规项与完整规范。样式须写在元素的 `style="..."` 上（字体、字号等放在包裹元素上），详见 `body` 参数说明。

**入参**

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `delivery` | enum | **✓** | — | `draft` / `send`，无默认值 |
| `to` | string[] | ✓ | — | 1–100 个 |
| `cc` / `bcc` | string[] | — | — | 各 ≤ 100 |
| `subject` | string | ✓ | — | ≤ 255 字符 |
| `body` | string | ✓ | — | |
| `body_type` | enum | — | `html` | `html` / `text` |
| `attachments` | object[] | — | — | 见 §2.5 |
| `importance` | enum | — | `normal` | `low` / `normal` / `high` |
| `request_read_receipt` | boolean | — | false | 请求已读回执 |

**返回**

```jsonc
// delivery="draft"
{ "delivery": "draft", "draft_id": "AAMk...", "subject": "…", "to": ["a@example.com"],
  "cc": [], "bcc": [], "attachments": [{ "name": "a.pdf", "size_bytes": 1024 }],
  "saved_at": "2026-12-08T10:00:00+08:00" }

// delivery="send"
{ "delivery": "send", "sent": true, "message_id": "AAMk...", "subject": "…",
  "to": ["a@example.com"], "cc": [], "bcc": [], "sent_at": "2026-12-08T10:00:00+08:00" }
```

**失败语义**：`send` 失败不重试，返回 `retryable:false` 并提示"请到已发送/发件箱核对是否已投递"。

---

### 3.4 `send_reply` — 撰写并投递回复

- **Toolset**：core ｜ **注解**：写、非破坏、非幂等、openWorld
- **对应技能**：`reply-draft` / `reply-send`

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_id` | string | ✓ | — | 被回复邮件 |
| `delivery` | enum | **✓** | — | `draft` / `send` |
| `body` | string | ✓ | — | |
| `body_type` | enum | — | `html` | |
| `reply_all` | boolean | — | false | 回复全部 |
| `additional_to` | string[] | — | — | 追加收件人 |
| `attachments` | object[] | — | — | |

返回：`delivery`、`draft_id` 或 `message_id`、`subject`（固定 `Re: ` 前缀）、
`to`/`cc`（按技能算法计算后的值）、`reply_to`、`original_subject`、`attachments`。

> 引用内容由 Exchange 的 `CreateReply` 生成（Outlook 显示"已回复"），不在正文里手工拼引用。

---

### 3.5 `send_forward` — 撰写并投递转发

- **Toolset**：core ｜ **注解**：写、非破坏、非幂等、openWorld
- **对应技能**：`forward-draft` / `forward-send`

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_id` | string | ✓ | — | 被转发邮件 |
| `delivery` | enum | **✓** | — | `draft` / `send` |
| `to` | string[] | ✓ | — | |
| `cc` / `bcc` | string[] | — | — | |
| `body` | string | — | `""` | 转发附言 |
| `body_type` | enum | — | `html` | |
| `attachments` | object[] | — | — | 追加附件（原邮件附件由 Exchange 保留） |

**M2 实现说明**

- 回复/转发统一走「先存草稿 → 绑定草稿补附件 → 再 `SendAndSaveCopy`」；这样 `delivery="draft"` 的附件可见，
  `delivery="send"` 也会在「已发送」留副本。
- 发送成功后按主题回查「已发送」取最终 `message_id`；因此发送工具会多一次查询、约 1 秒延迟。
- 正文写入 EWS 的 `NewBodyContent`（`BodyPrefix`），由 Exchange 追加原邮件引用；用户正文末尾补 `<br>`（HTML）或换行（文本），
  与技能的 `build_reply_body` 一致。引用里的原邮件时间使用本地时区。
- 主题固定为 `Re: ` / `Fw: `（与原技能一致），不随邮箱语言变化。
- 收件人规则与 `exchangelib` 一致：
  - 普通回复：To = 原发件人（`Sender`）+ `additional_to`；
  - 全部回复：To = 原 To 去掉自己 + 原发件人 + `additional_to`；Cc/Bcc = 原 Cc/Bcc 去掉自己；
  - 转发：To/Cc/Bcc 使用调用方显式传入的地址，原邮件附件由 Exchange 保留。

---

### 3.6 `list_folders` — 列出文件夹

- **Toolset**：discovery ｜ **注解**：只读、幂等、openWorld

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `parent` | string | — | `/` | 起始路径 |
| `depth` | integer | — | 1 | 1–3 |
| `include_counts` | boolean | — | true | 是否统计总数/未读数（每层一次 EWS 调用） |

返回：

```jsonc
{ "folders": [
  { "path": "/收件箱", "name": "收件箱", "well_known": "inbox", "unread_count": 12, "total_count": 3401, "child_count": 0 }
], "timezone": "Asia/Shanghai" }
```

---

### 3.7 `resolve_recipients` — 解析收件人

- **Toolset**：discovery ｜ **注解**：只读、幂等、openWorld
- **用途**：把"张三 / 财务部 / zhangs"解析为确切邮箱，避免误发。

| 字段 | 类型 | 必填 | 默认 |
|:---|:---|:---:|:---|
| `names` | string[] | ✓ | — |

返回：

```jsonc
{ "results": [
  { "input": "张三", "matches": [{ "name": "张三", "email": "zhangsan@example.com", "routing_type": "SMTP" }] },
  { "input": "不存在的人", "matches": [] }
] }
```

EWS：`ExchangeService.ResolveName(name, ...)`，单次最多 20 个。

---

### 3.8 `get_account_info` — 账号与运行信息

- **Toolset**：discovery ｜ **注解**：只读、幂等、openWorld
- **入参**：无

```jsonc
{
  "email": "rengy@example.com",
  "server_host": "owa.example.com",
  "auth_type": "ntlm",
  "tls_mode": "default",
  "mode": "standard",
  "toolsets": ["core", "discovery", "attachments"],
  "registered_tools": 12,
  "timezone": "Asia/Shanghai",
  "version": "0.1.9"
}
```

> 不返回密码、令牌、完整 URL 的查询串；不返回多账号列表（v1 单账号）。

---

### 3.9 `test_connection` — 连通性自检

- **Toolset**：discovery ｜ **注解**：只读、幂等、openWorld

| 字段 | 类型 | 必填 | 默认 |
|:---|:---|:---:|:---|
| `timeout_ms` | integer | — | 10000 |

返回：

```jsonc
{ "ok": true, "latency_ms": 184, "ews_version": "Exchange2013_SP1", "folders_probed": ["inbox"],
  "tls": { "mode": "default", "verify": true, "ca_source": "system", "ca_count": 266 } }
```

`tls.ca_source` 取值：`file`（显式 `EWS_MCP_CA_FILE`）、`system`（系统 + 内置根）、`bundled`、
`bundle-file`（回退到 OS bundle 文件）、`none`。

失败时 `isError: true`，`error.code` 为 `AUTH_FAILED` / `TIMEOUT` / `UPSTREAM_ERROR`，`hint` 给出排查顺序
（网络 → TLS → 凭证 → 权限）。

---

### 3.10 `download_attachment` — 下载附件

- **Toolset**：attachments ｜ **注解**：只读、幂等、openWorld
- **对应技能**：未实现（本次补齐）

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_id` | string | ✓ | — | |
| `attachment_id` | string | 二选一 | — | 优先 |
| `attachment_name` | string | 二选一 | — | 重名时取第一个并告警 |
| `save_path` | string | — | 自动 | 相对 `download_dir` 或绝对路径（须在白名单目录内） |
| `overwrite` | boolean | — | false | 已存在且 false → `INVALID_ARGUMENT` |
| `return_base64` | boolean | — | false | ≤ 5MB 时可直接返回内容（远程客户端用） |

返回：

```jsonc
{ "saved_path": "/home/me/Downloads/exchange-owa-mcp/预算.xlsx",
  "name": "预算.xlsx", "size_bytes": 23811, "content_type": "application/vnd...",
  "sha256": "9f86d0…" }
```

`return_base64=true` 时返回 `{ "name": ..., "content_base64": "...", "size_bytes": ... }`，不落盘。

---

### 3.11 `update_draft` — 修改草稿

- **Toolset**：core ｜ **注解**：写、非破坏、非幂等、openWorld

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `draft_id` | string | ✓ | — | |
| `to` / `cc` / `bcc` | string[] | — | — | |
| `replace_recipients` | boolean | — | false | true=覆盖，false=追加 |
| `subject` | string | — | — | |
| `body` | string | — | — | 传了才改 |
| `body_type` | enum | — | 沿用 | 与 `body` 同时给 |
| `attachments_add` | object[] | — | — | |
| `attachments_remove` | string[] | — | — | 附件名或 `attachment_id` |

返回：`{ updated: true, draft_id, changed_fields: [...] }`。未找到草稿 → `NOT_FOUND`。

---

### 3.12 `send_draft` — 发送已有草稿

- **Toolset**：core ｜ **注解**：写、非破坏、非幂等、openWorld
- **用途**：`delivery="draft"` 创建草稿 → 用户在 OWA 审阅 → 由 Agent 触发发送。

| 字段 | 类型 | 必填 |
|:---|:---|:---:|
| `draft_id` | string | ✓ |

返回 `{ "sent": true, "message_id": "…", "sent_at": "…" }`。发送失败不重试。

---

### 3.13 `create_folder` — 创建文件夹

- **Toolset**：mailbox ｜ **注解**：写、非破坏、幂等、openWorld

| 字段 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `path` | string | ✓ | 如 `/项目/2026`；父级不存在报 `FOLDER_NOT_FOUND`，不自动建父级 |

返回 `{ "created": true, "path": "…" }`。

---

### 3.14 `rename_folder` — 重命名文件夹

- **Toolset**：mailbox ｜ **注解**：写、非破坏、幂等、openWorld

| 字段 | 类型 | 必填 | 说明 |
|:---|:---|:---:|:---|
| `path` | string | ✓ | 目标文件夹 |
| `new_name` | string | ✓ | 同级重名 → `INVALID_ARGUMENT` |

返回 `{ "renamed": true, "path": "…" }`。

---

### 3.15 `delete_folder` — 删除文件夹

- **Toolset**：mailbox ｜ **注解**：写、**破坏**、幂等、openWorld ｜ **可见性**：`full`

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `path` | string | ✓ | — | |
| `recursive` | boolean | — | false | 非空且 false → `INVALID_ARGUMENT`；系统文件夹拒绝 |

返回 `{ "deleted": true, "path": "…" }`。

---

### 3.16 `empty_folder` — 清空文件夹

- **Toolset**：mailbox ｜ **注解**：写、**破坏**、幂等、openWorld ｜ **可见性**：`full`

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `path` | string | ✓ | — | |
| `include_subfolders` | boolean | — | false | 是否递归清空 |

返回 `{ "emptied": true, "deleted_items": 42 }`。**不可恢复**，instructions 要求操作前复述。

---

### 3.17 `move_emails` — 移动邮件

- **Toolset**：mailbox ｜ **注解**：写、非破坏、幂等、openWorld

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_ids` | string[] | ✓ | — | 1–100 |
| `destination` | string | ✓ | — | 文件夹路径或别名 |
| `create_if_missing` | boolean | — | false | 目标不存在时自动创建 |

返回 `{ moved: 3, failed: [{message_id, code, message}], destination }`（部分失败不整体回滚）。

---

### 3.18 `mark_emails` — 标记邮件

- **Toolset**：mailbox ｜ **注解**：写、非破坏、幂等、openWorld

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_ids` | string[] | ✓ | — | 1–100 |
| `is_read` | boolean | — | — | |
| `flag` | enum | — | — | `none` / `flagged` / `complete` |
| `importance` | enum | — | — | `low` / `normal` / `high` |

三者至少给一个，否则 `INVALID_ARGUMENT`。返回 `{ updated: n, failed: [...] }`。

---

### 3.19 `delete_emails` — 删除邮件

- **Toolset**：core ｜ **注解**：写、**破坏**、幂等、openWorld ｜ **可见性**：`full`

| 字段 | 类型 | 必填 | 默认 | 说明 |
|:---|:---|:---:|:---|:---|
| `message_ids` | string[] | ✓ | — | 1–100 |
| `permanent` | boolean | — | false | false=进"已删除"（可恢复）；true=硬删 |

返回 `{ deleted: n, permanent, failed: [...] }`。

---

**M3 实现说明**

- `list_folders`：`WellKnownFolderName` 是数字枚举；路径用显示名拼接（如 `/收件箱`）。
- `download_attachment`：附件 `Id` 是字符串；落盘路径必须位于 `download_dir` 或允许目录内。
- `update_draft`：修改正文会替换整段正文（回复/转发的引用不会自动重建）；改附件在草稿上增量执行。
- `delete_folder` / `empty_folder`：硬删除且拒绝系统文件夹；`empty_folder(include_subfolders=true)` 会同时删除子文件夹，
  `deleted_items` 为递归统计值。
- `move_emails(create_if_missing=true)` 会逐级创建目标路径。

## 4. 可见性矩阵（可直接用于验收）

**按 mode × toolset 统计**

| 工具集（数量） | read-only | standard | full |
|:---|:--:|:--:|:--:|
| core（8） | 2 | 7 | 8 |
| discovery（4） | 4 | 4 | 4 |
| attachments（1） | 1 | 1 | 1 |
| mailbox（6） | 0 | 4 | 6 |
| **合计** | **7** | **16** | **19** |

**逐工具**

| 工具 | read-only | standard | full |
|:---|:--:|:--:|:--:|
| `list_emails` `get_email` | ✓ | ✓ | ✓ |
| `send_email` `send_reply` `send_forward` | — | ✓ | ✓ |
| `list_folders` `resolve_recipients` `get_account_info` `test_connection` | ✓ | ✓ | ✓ |
| `download_attachment` | ✓ | ✓ | ✓ |
| `update_draft` `send_draft` `create_folder` `rename_folder` `move_emails` `mark_emails` | — | ✓ | ✓ |
| `delete_emails` `delete_folder` `empty_folder` | — | — | ✓ |

**默认配置**（`mode=standard`、`toolsets=core,discovery,attachments`）应注册 12 个：
`list_emails` `get_email` `send_email` `send_reply` `send_forward` `list_folders`
`resolve_recipients` `get_account_info` `test_connection` `download_attachment`
`update_draft` `send_draft`。

> 验收以 `exchange-owa-mcp --print-tools` 的 JSON 输出与上表逐项比对；CI 中用快照测试锁定。

---

## 5. 工具描述写作规范

每个工具的 `description` 必须包含三段（英文，≤ 800 字符）：

1. **做什么**：一句话。
2. **何时用 / 何时不用**：例如 `list_emails` 不返回正文，需要正文用 `get_email`。
3. **副作用与限制**：如 `delivery="send"` 立即投递、不可撤销、不重试。

示例（`send_email`）：

```
Compose a new email and either save it as a draft or send it immediately.
Set delivery="draft" to review in OWA first; delivery="send" delivers now and cannot be undone.
This action is not retried on failure. Prefer draft unless the user explicitly asked to send.
```

---

## 6. 变更流程

1. 新增/修改工具 → 先改本文件（含 schema 与注解），再改代码。
2. `structuredContent` 字段只增不删；删除需 major 版本并保留一个 minor 的弃用期。
3. 每个工具必须有：单测（schema/正常/异常）、契约测试（EWS 请求形态）、可见性快照。
