# M1 真实邮箱验收记录

| 项 | 内容 |
|:---|:---|
| 日期 | 2026-12-08 |
| 环境 | 公司内网 OWA（EWS 端点 `/EWS/Exchange.asmx`，主机名脱敏） |
| 账号 | `CORP\r***`（NTLM），邮箱 `u***@example.com`（脱敏） |
| 版本 | exchange-owa-mcp 0.1.0（M1） |
| 原则 | 仅只读探测（`test_connection` 只读 Inbox 文件夹元数据），未对任何邮件执行回复/删除/转发/发送 |
| 凭证 | 从既有 `EXCHANGE_*` 环境变量映射为 `EWS_MCP_*`，未写入仓库与日志 |

## 1. 结果矩阵

| # | 用例 | 配置 | 结果 |
|:--:|:---|:---|:---|
| 1 | 配置自检 | `--dry-run`，凭证来自环境变量 | `valid: true`；URL 自动补全为 `https://.../EWS/Exchange.asmx`；`authType=auto`（用户名含 `\` 走 NTLM） |
| 2 | stdio 连接 | `TLS=default`、`VERIFY_SSL=false` | ✅ 成功，EWS 往返 **180ms** |
| 3 | stdio 二次调用 | 同一进程内第二次调用 | ✅ **81ms** 墙钟 / 74ms EWS（连接与认证复用生效） |
| 4 | TLS 兼容模式 | `TLS=compat` | ✅ 成功，200ms |
| 5 | 证书校验开启 | `VERIFY_SSL=true` | ❌ `unable to verify the first certificate`（自签/内部 CA），错误码 `UPSTREAM_ERROR`，提示正确指向 `EWS_MCP_CA_FILE` / `EWS_MCP_VERIFY_SSL=false` |
| 6 | HTTP 传输 | `--transport http` + Bearer | ✅ `/mcp` 调用成功，EWS 165ms；`/healthz` 返回 `ok` |
| 7 | MCP 握手 | stdio 与 HTTP | ✅ `initialize` + `tools/list` + `callTool` 均正常 |
| 8 | 系统 CA 自动加载 | 不配 `CA_FILE`，`VERIFY_SSL=false` | ✅ 自动加载 `system` 信任锚（266 张，系统库去重后）；`ca_source=system`、`ca_count=266` |

耗时参考（stdio，单进程）：

```
握手（进程启动 + SDK initialize） : 1325ms
首次 test_connection              : 1733ms（含 ews-javascript-api 懒加载 + NTLM 认证）
第二次 test_connection            :   81ms
```

## 2. 发现

1. **服务器支持 TLS 1.2**：`EWS_MCP_TLS_MODE=default` 可直接连接，`compat` 并非必需。
   建议默认保持 `default`，仅在旧服务器上显式降级。
2. **证书链不被本机信任**：`VERIFY_SSL=true` 时握手失败。已实现"未配置 CA_FILE 时自动加载系统证书"
   （`tls.getCACertificates('system')` + 内置根，去重后 266 张；Node ≥ 22.15 在 Linux / Windows /
   macOS 分别读取 OpenSSL 信任目录、Windows 证书存储、系统钥匙串），但**本容器的系统库未安装企业根
   `HOLD-HOLDCA-CA`**，因此仍需显式 CA：
   - 推荐：导出企业根证书，设置 `EWS_MCP_CA_FILE`；
   - 临时：`EWS_MCP_VERIFY_SSL=false`（本次验收采用，已记录风险）。
3. **懒加载策略有效**：首次调用约 1.7s（EWS 库加载 + NTLM），后续约 80ms；MCP 握手保持在 1.3s 左右，
   不因 Exchange 连接拖慢客户端启动。
4. **`ews_version` 是"请求版本"而非探测结果**：当前回显 `Exchange2013_SP1`（配置值）。真实服务器版本
   可在 M2 通过 `ServerInfo` 或 EWS 响应头补充，不影响功能。
5. **错误信息已收敛**：修复前 TLS 错误会把 axios 堆栈带进工具结果；修复后只保留首行并给出可操作提示。

## 3. 对文档/代码的跟进

- [x] `mapProbeError` 增加 TLS 分支与消息截断（本次已修）。
- [x] 未配置 `EWS_MCP_CA_FILE` 时自动加载系统证书，并在 `test_connection` 暴露 `ca_source` / `ca_count`。
- [x] README 增加"自签证书 / 旧 TLS"排障说明。
- [ ] M2 E2E 测试遵守测试规约：只对自己新创建或发送的邮件做回复、转发、删除等写操作
      （例如先 `send_email(delivery="send")` 给自己，再对该邮件做后续用例，结束后清理）。
- [ ] 可选：启动时预热 EWS 连接（`--warmup`），把首次调用 1.7s 提前到启动阶段；暂不做，避免拖慢握手。

## 4. 复现方式

```bash
cd /home/node/workspace/mcp-servers/exchange-owa-mcp
npm run build

# 映射既有凭证（不落盘）
export EWS_MCP_SERVER_URL="$EXCHANGE_SERVER_URL"
export EWS_MCP_USERNAME="$EXCHANGE_USERNAME"
export EWS_MCP_EMAIL="$EXCHANGE_EMAIL"
export EWS_MCP_PASSWORD="$EXCHANGE_USER_SK"
export EWS_MCP_TLS_MODE=default
export EWS_MCP_VERIFY_SSL=false   # 或配置 EWS_MCP_CA_FILE

node dist/index.js --print-tools
node dist/index.js --dry-run | head
# 在 MCP 客户端中调用 test_connection
```
