# M2 真实邮箱验收记录

- 日期：2026-12-08
- 范围：`MailEngine` + `EwsEngine`（查询/详情/撰写）+ 5 个 core 工具
- 环境：内网 Exchange（EWS 2013_SP1 协议、NTLM、自签证书），Node 24，`ews-javascript-api@0.15.3`
- 连接：`EWS_MCP_TLS_MODE=default`、`EWS_MCP_VERIFY_SSL=false`（容器未装企业根，生产应配置 `EWS_MCP_CA_FILE`）

## 1. 自动化检查

| 检查 | 结果 |
|:---|:---|
| `tsc --noEmit` | 通过 |
| `vitest run` | 7 个文件 / 31 个用例通过 |
| `npm run build` | 通过 |

新增单测覆盖：附件 base64/路径白名单/越界拒绝、HTML 清洗、收件人格式/域白名单、回复缺 `message_id`。

## 2. 端到端验收

测试规约：只对自己收发的邮件做回复/转发等操作（工作区 `AGENTS.md`）。

| 场景 | 结果 | 证据 |
|:---|:---:|:---|
| `send_email(delivery="send")` 发给自己 | 通过 | 收到邮件；返回 `message_id`；正文/HTML 完整 |
| `send_email(delivery="draft")` + 附件 | 通过 | 草稿箱可见；`get_email` 读到 1 个附件 |
| `list_emails` 主题/发件人过滤 | 通过 | 命中测试邮件，`total`/`has_more` 正确 |
| `list_emails` 日期 / 未读 / 重要性 / AQS | 通过 | 各过滤条件均命中；AQS 全文检索可用 |
| `list_emails` 多文件夹 | 通过 | `folders_queried=["inbox","sent"]` |
| `list_emails(include_preview=true)` | 通过 | 预览为正文前 120 字符 |
| `get_email` `text`/`html`/`both` | 通过 | HTML 与文本正文一致 |
| `get_email` 截断 | 通过 | 943 字符正文按 500 截断，`truncated=true` |
| `get_email` 附件元数据 | 通过 | 名称/大小/MIME 正确 |
| `get_email` Internet 头 | 通过 | `include_headers=true` 返回 20+ 条 |
| `send_reply(delivery="draft")` | 通过 | 草稿含 Exchange 引用；主题为 `Re:` |
| `send_reply(delivery="send")` | 通过 | 已投递且「已发送」有副本；`message_id` 可回读 |
| `send_forward(delivery="draft")` | 通过 | 原邮件与附件保留 |
| `send_forward(delivery="send")` | 通过 | 已投递且可回读 |
| `get_email` 非法 id | 通过 | `INVALID_MESSAGE_ID`，`retryable=false` |
| `list_emails` 不存在文件夹 | 通过 | `FOLDER_NOT_FOUND` |
| 重要性 `high` | 通过 | 发件时设置，收件副本 `importance="high"` |
| 回复/转发引用 | 通过 | 设置 `BodyPrefix` 后正文包含原邮件引用，引用时间按本地时区显示 |
| 与技能正文对比 | 通过 | 普通回复、reply-all、转发的 HTML/纯文本正文与技能逐字节一致 |
| 与技能收件人对比 | 通过 | reply-all 按技能算法计算（去自己、补作者、追加 additional_to），集合一致 |

## 3. 边界对照（技能 vs MCP）

同一封自发邮件、同一输入，分别由技能与本项目生成草稿后比对（不向他人发送）：

| 场景 | 结果 |
|:---|:---|
| 普通回复：长纯文本（含 `<>&"` 与多行） | 正文逐字节一致 |
| 转发：Cc + Bcc + 2 个附件（中文名/二进制） | 收件人、主题、正文一致；**技能丢失新增附件**，MCP 保留 |
| 回复：追加 1 个附件 | **技能丢失附件**，MCP 草稿含附件 |
| 空正文转发 | 正文逐字节一致 |
| 多人 reply-all（原 To 11 人） | 收件人集合、正文、主题一致 |
| 原主题已带 `Re:` | 双方均生成 `Re: Re: ...`，主题/正文一致 |
| HTML 清洗（script/onerror/javascript:/style） | 技能保留 `<style>` 并把危险链接改成 `href="#"`；MCP 按设计白名单移除 `<style>` 与 `href`，更严格 |

结论：**收件人、主题、正文（含引用与时区）与技能一致**；附件与 HTML 清洗是两处**有意保留的差异**——
技能在回复/转发上会静默丢附件（其实现缺陷），MCP 按设计支持附件；MCP 的 HTML 白名单也比技能黑名单更严格。

## 4. 适配与限制

1. `ews-javascript-api@0.15.3` 写 `MessageBody` 时不做 XML 转义，`<p>` 会导致 Exchange 丢弃正文；
   发送前统一转义 `& < >` 后正常。
2. `CreateReply/CreateForward` 返回的 `ResponseMessage` 没有附件集合；改为「先存草稿 → 绑定 → 加附件 →
   `Update` → 再发送」，草稿和直发两条路径都已验证。
3. `SendAndSaveCopy` 后对象 id 可能为空或仍是草稿 id；发送后按主题回查 Sent Items（800ms + 3 次重试）
   取最终 `message_id`，验收中均可回读。
4. 附件 `size_bytes` 是 Exchange 的 MIME 大小，略大于原文件（例如 41 字节文本显示约 260 字节）。
   回复/转发正文对比使用同一封自发邮件（To 1 人、Cc 自己、含 1 个附件），通过技能与本项目各自生成草稿后逐字节比较。
5. M2 没有删除工具；验收产生的 52 封测试邮件（收件箱 23 / 已发送 14 / 草稿 15）已用一次性脚本
   按主题 `[exchange-owa-mcp` 硬删除清理，未触碰其他邮件。
