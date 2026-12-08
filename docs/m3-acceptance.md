# M3 真实邮箱验收记录

- 日期：2026-12-08
- 范围：剩余 12 个工具（discovery / attachments / mailbox），共 19 个工具
- 环境：内网 Exchange（EWS 2013_SP1、NTLM、自签证书），Node 24，`ews-javascript-api@0.15.3`
- 连接：`TLS default`、`VERIFY_SSL=false`（生产应配置 `EWS_MCP_CA_FILE`）

## 1. 自动化检查

| 检查 | 结果 |
|:---|:---|
| `biome check` | 通过 |
| `tsc --noEmit` | 通过 |
| `vitest run` | 7 个文件 / 32 个用例通过 |
| `npm run build` | 通过 |

## 2. 工具验收

| 工具 | 结果 | 说明 |
|:---|:---:|:---|
| `list_folders` | 通过 | 根目录 23 个文件夹；深度 1/2；`well_known=inbox` 正确 |
| `resolve_recipients` | 通过 | 本账号短名解析到自己 |
| `download_attachment` | 通过 | 按 attachment_id、按名称、base64、落盘 SHA 一致 |
| `update_draft` | 通过 | to/subject/body/attachments_add/attachments_remove 全部生效 |
| `send_draft` | 通过 | 发送后返回可回读的 `message_id` |
| `create_folder` | 通过 | 单级/嵌套创建 |
| `rename_folder` | 通过 | 重命名后 root 列表可见新路径 |
| `delete_folder` | 通过 | 递归删除；系统文件夹返回 `FORBIDDEN` |
| `empty_folder` | 通过 | 清空含邮件文件夹，`deleted_items` 正确 |
| `move_emails` | 通过 | 移动到已有/自动创建的目标文件夹 |
| `mark_emails` | 通过 | 已读 + flagged + high，读取验证通过 |
| `delete_emails` | 通过 | 软删（进已删除）与硬删；硬删后 `get_email` 返回错误 |

## 3. 边界与安全

| 场景 | 结果 |
|:---|:---|
| 下载到 `/etc` | `ATTACHMENT_PATH_DENIED`，允许目录提示正确 |
| `delete_folder("inbox")` | `FORBIDDEN` |
| `move_emails(create_if_missing=true)` | 自动创建多级目标 |
| `delete_emails(permanent=true)` | 硬删后不可读取 |
| `empty_folder(include_subfolders=true)` | 子文件夹一并删除，`deleted_items` 为递归统计 |
| 附件 `attachment_id` | 已修复为真实字符串，可稳定下载 |

## 4. 已知限制

1. `update_draft` 修改正文是整段替换；回复/转发的原始引用不会自动重建。
2. `empty_folder`/`delete_folder` 使用硬删除，不可恢复。
3. 文件夹路径使用显示名（如 `/收件箱`），改名后路径会变化。
4. 附件下载默认目录 `EWS_MCP_DOWNLOAD_DIR`；绝对路径必须位于下载目录或允许目录内。

## 5. 清理

验收产生的测试邮件已按主题前缀 `[exchange-owa-mcp` 清理；测试文件夹已删除。
