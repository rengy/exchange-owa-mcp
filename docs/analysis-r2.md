# 第二轮分析

> 历史分析记录。工具集默认值后续调整为 `core,discovery,attachments`（默认 12 个工具），
> 以 README 与 tools.md 为准。：SSE 存废、Node 侧 EWS 客户端、发送模型、环境变量与多账号

| 项 | 内容 |
|:---|:---|
| 版本 | v0.1（分析稿，未改动设计文档与代码） |
| 日期 | 2026-12-08 |
| 输入 | 评审反馈 5 条 |
| 结论 | 见 §0；需要确认的 4 项见 §9 |
| 评审结果 | **已确认（2026-12-08）**：去 SSE；引擎路线 A；发送方案 A；环境变量统一 `EWS_MCP_*`；v1 单账号。设计文档已回写 v0.2 |

> 本文件是决策前的取证记录，保留原样作为依据。最终结论以 [design.md](./design.md) 与
> [tools.md](./tools.md) 的 v0.2 为准；两处与本文不一致时，以设计文档为准（例如环境变量最终统一为
> `EWS_MCP_*`，而非本文 §4.2 的两级前缀）。

---

## 0. 结论速览

| # | 反馈 | 分析结论 | 影响 |
|:--:|:---|:---|:---|
| 1 | SSE 在 MCP v2 是否废除 | **已废弃（deprecated），且 SDK 已移除服务端实现**。2026-07-28 规范只把 stdio 与 Streamable HTTP 列为现行标准传输，HTTP+SSE 归入 deprecated 并给出迁移路径；v2 SDK 删除了 `SSEServerTransport`，只留一个"冻结的 v1 兼容包"（标记 deprecated，计划 v3 移除） | 本 MCP **不再支持 SSE**，只做 stdio + Streamable HTTP；少一个传输、少一个 deprecated 依赖、测试矩阵缩小 |
| 2 | Node 是否有比 JS 更稳的 EWS 客户端 | **没有**。Node 生态只有 `ews-javascript-api`（功能最全，但 2024-05 后无发版）和 `node-ews`（仓库明确停止维护）；活跃维护的只有 Python 的 `exchangelib`（5.6.0，2025-10） | 三选一：①用 ews-javascript-api + 严格隔离；②自研最小 SOAP 客户端；③Python 内核 + npm shim。推荐先做 1 天双原型 spike 再定（§2） |
| 3 | 移除发送开关，发送工具支持草稿参数 | 可行且更干净：3 个工具（`send_email` / `send_reply` / `send_forward`）各加**必填** `delivery: "draft" \| "send"`，同时删除 3 个 `create_*_draft` 工具 | 工具总数 22 → 19；核心工具 8 → 5；默认工具数仍为 10；安全从"环境开关"转为"参数 + 注解 + 指令 + 可选二次确认" |
| 4 | 环境变量统一 `EWS_` 前缀 | 采纳。凭证用 `EWS_*`，服务面用 `EWS_MCP_*`；不再读取任何 `EXCHANGE_*` | 需一张完整映射表 + README 迁移说明；对老用户是破坏性变更 |
| 5 | HTTP 模式暂不支持多账号 | 采纳，并建议 v1 **全模式单账号**，HTTP 启动时显式拒绝多账号配置；多账号推迟到 P2 且仅限 stdio | 配置模型简化、工具去掉 `account` 参数、`get_account_info` 简化、M5 缩水 |

---

## 1. SSE 在 MCP v2 中的状态

### 1.1 规范层面：HTTP+SSE 已被降级为 deprecated

MCP 规范 2026-07-28 的 Transports 页面把**现行标准传输**定为两条：

1. **stdio**：客户端拉起子进程，按行分隔的 JSON-RPC；
2. **Streamable HTTP**：每条消息 POST 到单一 MCP 端点，响应是 JSON 对象或**请求作用域的 SSE 流**。

HTTP+SSE（`GET /sse` + `POST /messages`，2024-11-05 引入）在 2025-03-26 被 Streamable HTTP 取代，
2026-07-28 版本按新的功能生命周期政策把它正式列为 **Deprecated**：仍保留在规范里供存量实现参考，
但明确"新实现不应采用，存量实现应迁移"，并挂上 SEP-2596 作为未来移除的前置条件。

2025-11-25 版本的表述可作为过渡佐证：Streamable HTTP *"replaces the HTTP+SSE transport from protocol version
2024-11-05"*，并给出"老客户端先 POST，失败再 GET 等待 `endpoint` 事件"的兼容探测流程。

> 另一个与本文设计直接相关的变更：2026-07-28 把 Streamable HTTP 收敛为 **POST-only**——移除协议级会话
> （`Mcp-Session-Id`）、独立 GET 推送流、`Last-Event-ID` 续传。这与我们选择的"无状态、每请求一实例"
> 完全一致，等于官方帮我们把状态管理这块复杂度砍掉了。

来源：

- 2026-07-28 Transports：<https://modelcontextprotocol.io/specification/2026-07-28/basic/transports>
- 2025-11-25 Transports（含 Backwards Compatibility）：<https://modelcontextprotocol.io/specification/2025-11-25/basic/transports>

### 1.2 SDK 层面：v2 直接删除，v1 冻结

TypeScript SDK v2（`@modelcontextprotocol/server@2.x`）的迁移文档写得很直接：

> `SSEServerTransport` is removed. Migrate to Streamable HTTP. A frozen v1 copy is available from
> `@modelcontextprotocol/server-legacy/sse` as a temporary bridge.

并且 `@modelcontextprotocol/server-legacy` 自己的文档标注：

> **Deprecated** — This package is a frozen copy of v1 code for migration purposes only.
> It will not receive new features and is **planned for removal in v3**.

v2 文档《Serve legacy clients》进一步说明：v2 服务端**永远不会**提供 HTTP+SSE；SSE 只作为"无法立刻迁移的
部署"的临时桥，挂在 `GET /sse` + `POST /messages` 上。

来源：

- v2 迁移指南：<https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2>
- legacy 包说明：<https://ts.sdk.modelcontextprotocol.io/v2/api/@modelcontextprotocol/server-legacy>
- v2 对旧客户端的处理：<https://ts.sdk.modelcontextprotocol.io/v2/serving/legacy-clients>

### 1.3 一个容易混淆的点

"SSE 被废除"指的是 **HTTP+SSE 传输**被废除，不是 SSE 这种数据格式消失：

- Streamable HTTP 的响应在需要流式时仍然是 `text/event-stream`；
- v2 的 `createMcpHandler` 在工具执行中途发通知（进度/日志）时，会自动把响应升级成 SSE 流；
- 只是"用一个长连接 `GET /sse` 接收所有消息、再用 `POST /messages` 回传"这套 2024 年的拓扑没有了。

所以对用户/客户端的实际影响是：**现代客户端不受影响，2024-11-05 时代的旧客户端无法连接**。

### 1.4 结论与改动

**结论：HTTP+SSE 已是 deprecated（非现行标准），且 v2 SDK 已删除服务端实现，本 MCP 不再支持 SSE。** 具体改动：

| 项 | 原设计 | 修订后 |
|:---|:---|:---|
| `--transport` 取值 | `stdio / http / sse / both` | `stdio / http` |
| HTTP 路由 | `/mcp`、`/sse`、`/messages`、`/healthz` | `/mcp`、`/healthz` |
| 依赖 | 需要 `@modelcontextprotocol/server-legacy` | 删除该依赖 |
| 测试 | 三传输测试（含 `SSEClientTransport`） | 两传输测试；Streamable HTTP 的"流式响应"单独用例 |
| 文档 | 三协议卖点 | 两协议；说明"Streamable HTTP 内部可用 SSE 流，但不是旧 SSE 传输" |
| 风险登记册 | R2（v2 + legacy SSE 兼容性） | 关闭，删除该风险 |

**需要同步修订的需求原文**：原始需求第 2 条"支持 stdio、sse 及 streamable-http 协议"应改为
"支持 stdio 与 streamable-http"。

### 1.5 如果将来必须兼容旧客户端

只有一条路：`--transport http --legacy-sse` 挂载 `@modelcontextprotocol/server-legacy/sse`。
不建议现在做——它把一个已判死刑的依赖重新拉回主路径。如果确实有旧客户端，建议在网关层做协议转换，
而不是污染服务本体。

---

## 2. Node 侧的 EWS 客户端

### 2.1 事实清单（2026-12-08 实测）

| 包 | 最新版本 | 最后发版 | 仓库状态 | 月下载量 | 能力 | 评价 |
|:---|:---|:---|:---|:--:|:---|:---|
| `ews-javascript-api` | 0.15.3 | 2024-05-13 | master 最后一次提交 2026-02-01（未发版，是一次重命名重构）；未见后续发版计划 | **273,071** | EWS Managed API 完整移植：Find/Get/Create/Send/Update/Delete/Move、回复转发、附件、文件夹、NTLM/Basic/OAuth | 功能最全，但事实上无人维护 |
| `node-ews` | 3.5.0 | 2022-01-30 | README 首行：**"This REPO is no longer being actively maintained."** | 40,316 | WSDL 动态代理 + node-soap，JSON 传 SOAP | 明确淘汰 |
| `@bijection/ews-javascript-api` | 0.11.3 | 2022-05 | fork，落后上游 | 极低 | 同上游旧版 | 更差 |
| `@uuz.io/ews-javascript-api` | 0.9.2 | 2022-01 | fork | 极低 | 同上游旧版 | 更差 |
| `@jaricardodev/ews-javascript-api` | 0.11.1 | 2022-11 | fork | 极低 | 同上游旧版 | 更差 |
| `exchangelib`（Python） | 5.6.0 | **2025-10-10** | 活跃 | — | 全量 EWS，NTLM/OAuth，社区大 | 唯一"活的"成熟 EWS 客户端 |

补充事实：

- `ews-javascript-api` 包体 13MB，连同 `@azure/msal-node`（8.6MB）、`moment`（5.5MB）、`axios`（2.6MB）等，
  EWS 栈约 32MB；叠加 MCP SDK 与 HTML 处理后，完整生产依赖约 70MB（实测见 design.md §11）；
- 包内**没有 `types`/`typings` 字段**（只有与 js 并列的 `.d.ts` 文件），TypeScript 直接 import 会退化为 `any`，
  需要手写 ambient 声明或 `paths` 映射；
- 已知坑：NTLM + gzip 场景会报 `invalid tagName`（issue #334），需要在 `XhrApi({ gzip: true })` 里显式开启；
- 仓库 roadmap 里"rename to `@ewsjs/ews`"的计划没有落地（npm 上 404）。

### 2.2 与 exchangelib 的差距

| 维度 | exchangelib（Python） | ews-javascript-api（Node） |
|:---|:---|:---|
| 维护 | 活跃（2025-10 发版） | 实质停更（2024-05 后无发版） |
| 依赖健康 | 现代 Python 依赖 | `@azure/msal-node@2`、`moment`、`uuid@9` 等偏旧 |
| 类型 | 完整 typing | 有 `.d.ts` 但未声明入口，TS 体验差 |
| 协议覆盖 | 全量 | 全量（同源移植） |
| NTLM | `requests_ntlm` | `@ewsjs/xhr` + `@ewsjs/ntlm-client`（可用） |
| 体积 | 中等 | 大（含 msal） |
| 与现有技能复用 | 可直接复用 `exchange_email/` 全部模块 | 需重写 HTML 清洗、邮件构建、解析、格式化 |

**结论：Node 生态没有与 exchangelib 对等的、仍在维护的 EWS 客户端。**

### 2.3 三条可选路线

#### 路线 A：使用 `ews-javascript-api`（快，但继承停更风险）

- **工作量**：2–3 人日（接入 + 适配 + 契约测试）。
- **优点**：功能覆盖最全，`CreateReply(replyAll)` / `CreateForward` / 附件 / 文件夹开箱即用；社区问答多。
- **缺点**：停更、依赖旧、类型缺失、13MB + msal 体积、NTLM gzip 坑。
- **必须配套**：
  1. `MailEngine` 接口隔离（已设计）；
  2. 锁定精确版本 + npm `overrides` 修传递依赖漏洞；
  3. 手写 `src/types/ews-javascript-api.d.ts`；
  4. 用录制的 SOAP 夹具做契约测试（FindItem/GetItem/CreateItem/SendItem 各一份）；
  5. 每季度跑一次 Node 升级冒烟，失败即触发路线 B。

#### 路线 B：自研最小 EWS SOAP 客户端（稳，但多花一周）

- **工作量**：约 8–10 人日（含测试）。
- **实现范围**（只做本 MCP 用到的 12 个操作）：
  `FindItem`（过滤/分页/排序）、`GetItem`（正文/收件人/附件元数据）、`FindFolder`、`GetFolder`、
  `CreateItem`（新建/回复/转发，`SaveOnly` 与 `SendAndSaveCopy`）、`SendItem`、`UpdateItem`
  （改草稿/标记已读/旗标）、`MoveItem`、`DeleteItem`、`GetAttachment`、`CreateAttachment`、`ResolveNames`。
- **技术栈**：`fetch`/`undici` + `fast-xml-parser` + `@ewsjs/ntlm-client`（仅 NTLM 握手）。
  依赖体积可压到几 MB，`npx` 冷启动明显更快。
- **优点**：代码在我们手里；EWS 协议自 2018 年起冻结，不存在"上游跑路"；错误模型/超时/重试可以按业务定制；
  没有 msal、moment 这类无关依赖。
- **缺点**：回复/转发的 `ReferenceItemId`、附件 base64、时区、EWS 错误码这些细节要靠真实环境验证；
  出问题只能自己修。
- **关键风险**：没有可用的真实 Exchange 测试环境时，SOAP 细节只能靠文档 + 夹具，联调期会暴露问题。

#### 路线 C：Python 内核 + npm shim（最稳，但 npx 体验最差）

- **先例**：`ews-meeting-mcp@0.1.27`（2026-09 仍更新）就是这条路——npm 包只负责找 `python3`、
  在缓存目录建 venv、`pip install -r requirements.txt`，然后 `spawn` Python 的 MCP server。
- **工作量**：3–4 人日（现有 `exchange_email/` 的 HTML 清洗、邮件构建、解析、格式化模块可整体平移）。
- **优点**：直接用活跃维护的 exchangelib；现有技能的 Python 模块（HTML 清洗、邮件构建、解析）可平移；
  行为与技能天然一致。
- **缺点**：机器上必须有 Python 3 + venv；首次运行要联网 pip 安装（企业代理/内网源是常见失败点）；
  冷启动 10–60s；npm 包与 Python 包要同时发版；Windows 上最常见的失败是"没有 python"。
- **适用**：只在"允许 Python 运行时、且用户群体固定在内网"的前提下成立。

### 2.4 推荐与决策门槛

| 优先级 | 选择 | 条件 |
|:---|:---|:---|
| 稳定优先（推荐） | **路线 B 自研** | 能接受 M2 从 4 天变成 8–10 天；有一个可联调的测试邮箱 |
| 速度优先 | 路线 A + 隔离与契约测试 | 2 周内要能用；接受"未来某次 Node 升级可能需要换引擎" |
| 已有 Python 运维 | 路线 C | 用户机器确定有 Python，且能接受首次安装 |

**建议的落地方式：先花 1 天做 A/B 双原型 spike，用真实邮箱跑通两条黄金路径**：

1. `FindItem`（收件箱近 7 天，取 10 条摘要）；
2. `CreateItem` 回复草稿（`CreateReply` / 手工构造 `ReferenceItemId` + `SaveOnly`）。

跑通后按"代码量 / 依赖体积 / 调试耗时"三项打分再定。这 1 天能把最大的不确定性消掉，避免在 22 个工具
写完后再返工引擎层。

### 2.5 若走路线 B：实现要点

| 关注点 | 做法 |
|:---|:---|
| 认证 | Basic：`Authorization: Basic`；NTLM：`@ewsjs/ntlm-client` 三步握手，连接复用 |
| 请求封装 | 统一 SOAP envelope（`soap:Envelope` + `RequestServerVersion` + `TimeZoneContext`），按操作拼 body |
| 响应解析 | `fast-xml-parser` 保留属性，按 `ResponseMessages/Message/ResponseCode` 判错 |
| 分页 | `IndexedPageItemView` + `TotalItemsInView`；`BasePoint=Beginning` |
| 正文 | `BodyType=HTML` 或 `Text`，`Body` 与 `UniqueBody` 二选一 |
| 回复/转发 | `CreateItem` + `MessageDisposition=SaveOnly` + `ReferenceItemId` + `InReplyTo`；发送时 `SendAndSaveCopy` |
| 附件 | 上传：`FileAttachment` 内联 base64；下载：`GetAttachment` 返回 `Content` |
| 时区 | `TimeZoneContext` 固定为配置时区，时间统一 RFC3339 |
| 错误 | `ResponseCode` → 领域错误码映射表（与设计文档 §7.9 对齐） |
| 测试 | 每个操作一份请求/响应 XML 夹具 + 一个真实环境 E2E 开关 |

### 2.6 若走路线 A：必做的风险控制

1. `npm overrides` 固定 `@azure/msal-node`、`axios`、`@xmldom/xmldom` 到已修漏洞版本；
2. `types` 声明补齐（`src/types/ews-javascript-api.d.ts`，至少覆盖本项目的 13 个方法）；
3. `XhrApi({ gzip: true })` 规避 NTLM 乱码；
4. 契约测试锁定请求 XML（防止库升级/改动导致行为漂移）；
5. CI 增加 Node 22 / 24 两条矩阵；
6. 在 `MailEngine` 注释里写清"替换引擎只需实现该接口"，为路线 B 留门。

---

## 3. 移除发送开关，发送工具支持草稿参数

### 3.1 需求解读

原设计：`EXCHANGE_SEND_ENABLED=false` 时**不注册** `send_*` 工具，另设 3 个 `create_*_draft` 工具。
新要求：**删掉这个环境开关**，改由工具参数决定"存草稿还是直接发"。

这带来一个连带问题：草稿与发送合并后，原来的 3 个 `create_*_draft` 工具是否还保留？

### 3.2 方案对比

| 方案 | 工具形态 | 优点 | 缺点 |
|:---|:---|:---|:---|
| **A（推荐）** | 3 个工具：`send_email` / `send_reply` / `send_forward`，**必填** `delivery: "draft" \| "send"`；删除 `create_*_draft` | 工具少 3 个；无环境开关；一次调用同时覆盖草稿与发送；语义显式 | 注解无法区分"这次是发还是存"；依赖 instructions/客户端审批控制误发 |
| B | 3 个发送工具 + 可选 `draft: boolean = false` | 最贴近"草稿传参"的字面要求 | 默认值就是"发送"，最危险；`send_email(draft=true)` 与 `create_draft` 语义重叠 |
| C | 3 个工具 + `draft: boolean = true` | 默认最安全 | 工具名叫 `send_*` 却默认不发送，名实不符；模型易误解 |
| D | 保留 6 个工具（3 草稿 + 3 发送），只删环境开关 | 注解诚实（草稿可自动放行、发送必然确认）；客户端审批体验最好 | 工具数不降；用户明确要"草稿传参"，与本方案意图不符 |

### 3.3 推荐方案 A 的具体契约

```jsonc
// send_email
{
  "delivery": "draft",          // 必填，无默认值：draft=存草稿；send=立即发送
  "to": ["a@example.com"],
  "cc": [], "bcc": [],
  "subject": "…",
  "body": "…",
  "body_type": "html",
  "attachments": []
}
```

返回按 `delivery` 分流：

- `draft` → `{ "delivery": "draft", "draft_id": "…", "saved_at": "…" }`
- `send` → `{ "delivery": "send", "sent": true, "message_id": "…", "sent_at": "…" }`

对应关系（技能 7 个 action 仍 100% 覆盖）：

| 技能 action | 新工具调用 |
|:---|:---|
| `create-draft` | `send_email(delivery="draft", …)` |
| `reply-draft` | `send_reply(delivery="draft", …)` |
| `forward-draft` | `send_forward(delivery="draft", …)` |
| `send` | `send_email(delivery="send", …)` |
| `reply-send` | `send_reply(delivery="send", …)` |
| `forward-send` | `send_forward(delivery="send", …)` |
| `fetch`（列表/详情） | `list_emails` / `get_email` |

`send_draft`（发送已存在草稿）保留，语义仍是"发送"，无需 `delivery` 参数。

### 3.4 安全补偿（开关去掉之后靠什么防误发）

| 措施 | 说明 |
|:---|:---|
| `delivery` 必填、无默认 | 模型必须显式表态；不会因为漏参数而静默发送 |
| 工具注解 | `readOnlyHint:false`、`destructiveHint:false`、`idempotentHint:false`、`openWorldHint:true`——客户端会把它当写操作、每次需用户确认 |
| 工具描述 | 开头一句固定写：`delivery="send" sends immediately and cannot be undone` |
| server instructions | 发送前必须向用户复述收件人、主题、附件数量；用户未明确要求发送时一律用 `draft` |
| 可选二次确认（P1） | v2 支持 `inputRequired` 征询（2026 代）与 `elicitInput`（2025 代）：`delivery="send"` 时先弹确认框，用户点"确认"才继续。需按协议代际分支，增加约 1 人日 |
| 可选收件人域白名单 | `EWS_MCP_ALLOWED_RECIPIENT_DOMAINS=corp.example.com`，超范围直接拒绝 |
| 审计日志 | 每次 `delivery="send"` 记录收件人域名、主题长度、附件数、结果（不记录正文） |

> 注意：去掉环境开关后，`standard` 模式也具备发送能力（因为工具已注册）。
> 如果评审仍希望保留"完全禁止发送"的部署态，只能用 `--mode read-only`（连草稿也不能建）。
> 这是本方案唯一的取舍点，见 §9 的确认项。

### 3.5 影响

- 工具总数 **22 → 19**（core 8 → 5）；默认注册数仍为 **10**（core 5 + discovery 4 + attachments 1）。
- `--toolsets core` 的语义不变，但工具变成 5 个。
- 可见性矩阵重写；`send_*` 不再依赖 `EXCHANGE_SEND_ENABLED`。
- `get_account_info` 删除 `send_enabled` 字段。
- 测试用例调整："发送关闭 → 工具不可见"改为"`delivery` 缺失 → `INVALID_ARGUMENT`"、"`delivery=send` → 走发送路径"。

---

## 4. 环境变量统一 `EWS_` 前缀

### 4.1 命名规则

- **凭证与连接**：`EWS_*`（如 `EWS_SERVER_URL`、`EWS_PASSWORD`）；
- **服务面**：`EWS_MCP_*`（如 `EWS_MCP_PORT`）；
- **不再读取任何 `EXCHANGE_*`**，撞名风险与"新旧混用"问题一次性消除。

### 4.2 映射表

> **评审结论**：最终采纳"全部 `EWS_MCP_*`"（凭证也是 `EWS_MCP_SERVER_URL` / `EWS_MCP_PASSWORD`），
> 本文下表的两级前缀（凭证 `EWS_*`、服务 `EWS_MCP_*`）未采纳。最终以 design.md §8.2 为准。

| 原（技能） | 新（本项目） | 说明 |
|:---|:---|:---|
| `EXCHANGE_SERVER_URL` | `EWS_SERVER_URL` | 支持完整 EWS URL 或裸主机 |
| `EXCHANGE_USERNAME` | `EWS_USERNAME` | `DOMAIN\user` 或 UPN |
| `EXCHANGE_EMAIL` | `EWS_EMAIL` | |
| `EXCHANGE_USER_SK` | `EWS_PASSWORD` | 语义更明确；不再兼容 `EXCHANGE_PASSWORD` |
| `EXCHANGE_TLS_MODE` | `EWS_TLS_MODE` | `default` / `compat` |
| `EXCHANGE_NO_VERIFY_SSL` | `EWS_VERIFY_SSL` | **语义反转**：默认 `true`，设为 `false` 才跳过校验 |
| `EXCHANGE_CERT_PATH` | `EWS_CA_FILE` | |
| `EXCHANGE_SEND_ENABLED` | — | **删除**（由 `delivery` 参数取代） |
| — | `EWS_AUTH_TYPE` | `auto`（默认）/ `basic` / `ntlm` / `oauth` |
| — | `EWS_EWS_VERSION` | 默认 `Exchange2013_SP1` |
| — | `EWS_HTTPS_PROXY` / `EWS_NO_PROXY` | 未设时回退到标准 `HTTPS_PROXY` / `NO_PROXY` |
| — | `EWS_MCP_TRANSPORT` | `stdio` / `http` |
| — | `EWS_MCP_HOST` / `EWS_MCP_PORT` / `EWS_MCP_PATH` | 默认 `127.0.0.1` / `3000` / `/mcp` |
| — | `EWS_MCP_AUTH_TOKEN` | Bearer；非回环必填 |
| — | `EWS_MCP_ALLOWED_HOSTS` / `EWS_MCP_CORS_ORIGINS` | 逗号分隔 |
| — | `EWS_MCP_TOOLSETS` | `core,discovery,attachments,mailbox` |
| — | `EWS_MCP_MODE` | `read-only` / `standard` / `full` |
| — | `EWS_MCP_TIMEZONE` | 默认 `Asia/Shanghai` |
| — | `EWS_MCP_TIMEOUT_MS` / `EWS_MCP_CONCURRENCY` | 30000 / 4 |
| — | `EWS_MCP_MAX_ATTACHMENT_MB` | 默认 25 |
| — | `EWS_MCP_DOWNLOAD_DIR` / `EWS_MCP_ALLOWED_UPLOAD_DIRS` | 附件目录 |
| — | `EWS_MCP_LOG_LEVEL` / `EWS_MCP_LOG_FORMAT` | |
| — | `EWS_MCP_ALLOWED_RECIPIENT_DOMAINS` | 可选发送域白名单 |

### 4.3 需要注意

1. **破坏性变更**：老用户必须改环境变量。README 提供"一秒钟迁移"sed 命令与对照表。
2. `EWS_PASSWORD` 比 `EWS_USER_SK` 直观，但会与某些企业已有的 `EWS_*` 变量撞名（如 `EWS_URL`）的概率低，可接受。
3. 配置文件（`config.json`）的键名建议同步改成 `ews` / `server` 两段，但这属于二级变更，可后置。
4. CLI 参数保持短名（`--server-url`、`--port`），不必带 `EWS_` 前缀。

---

## 5. HTTP 模式暂不支持多账号

### 5.1 结论

- v1 **默认且仅支持单账号**（stdio 与 http 一致）；
- HTTP 模式启动时若检测到多账号配置，直接 `CONFIG_ERROR` 退出，并提示"HTTP 模式暂不支持多账号"；
- 多账号推迟到 **P2**，且只考虑 stdio（本地单用户）场景。

### 5.2 配置模型简化

```jsonc
{
  "account": {                      // 单数，不再是数组
    "serverUrl": "https://owa.example.com/EWS/Exchange.asmx",
    "username": "CORP\\rengy",
    "email": "rengy@example.com",
    "authType": "ntlm",
    "passwordEnv": "EWS_PASSWORD"
  }
}
```

- 保留 `accounts`（数组）字段名作为"未来扩展位"，但解析到 >1 项时：stdio 告警并只用第一个；
  http 直接报错退出。
- 所有工具删除可选 `account` 参数。
- `get_account_info` 删除 `accounts[]`，只返回当前账号。

### 5.3 为什么这样切

- 多账号在 HTTP 模式下牵涉"谁用哪个账号"的授权问题（每个 MCP 客户端会话绑定一个账号？还是靠 token 映射？），
  没有清晰模型前不该做；
- 单账号模型让"凭证 → 连接 → 工具"整条链路简单一个数量级，也让鉴权边界清晰（一个部署 = 一个邮箱）。

### 5.4 影响

- 配置 schema、CLI、工具 schema、`get_account_info`、启动校验各改一处；
- M5 的"多账号"从 P1 降为 P2，M5 只剩 metrics / resource_link / 二次确认等小项；
- 测试删除多账号用例。

---

## 6. 修订后的工具清单（方案 A + 去 SSE + 单账号）

| # | 工具 | Toolset | 最低 mode | readOnly | destructive | 备注 |
|:--:|:---|:---|:---|:---:|:---:|:---|
| 1 | `list_emails` | core | read-only | ✓ | — | |
| 2 | `get_email` | core | read-only | ✓ | — | |
| 3 | `send_email` | core | standard | — | — | 必填 `delivery` |
| 4 | `send_reply` | core | standard | — | — | 必填 `delivery` |
| 5 | `send_forward` | core | standard | — | — | 必填 `delivery` |
| 6 | `list_folders` | discovery | read-only | ✓ | — | |
| 7 | `resolve_recipients` | discovery | read-only | ✓ | — | |
| 8 | `get_account_info` | discovery | read-only | ✓ | — | |
| 9 | `test_connection` | discovery | read-only | ✓ | — | |
| 10 | `download_attachment` | attachments | read-only | ✓ | — | |
| 11 | `update_draft` | mailbox | standard | — | — | |
| 12 | `send_draft` | mailbox | standard | — | — | 发送已存在草稿 |
| 13 | `create_folder` | mailbox | standard | — | — | |
| 14 | `rename_folder` | mailbox | standard | — | — | |
| 15 | `move_emails` | mailbox | standard | — | — | |
| 16 | `mark_emails` | mailbox | standard | — | — | |
| 17 | `delete_emails` | mailbox | full | — | ✓ | |
| 18 | `delete_folder` | mailbox | full | — | ✓ | |
| 19 | `empty_folder` | mailbox | full | — | ✓ | |

计数：

- **总计 19**（原 22，删除 3 个 `create_*_draft`）；
- 默认（`core,discovery,attachments` + `standard`）= **10**；
- `read-only` + 全 toolset = 7；
- `full` + 全 toolset = 19。

可见性变化：`send_*` 不再受环境开关影响；`standard` 即可发送（安全补偿见 §3.4）。

---

## 7. 确认后要回写设计文档的清单

| 文档/章节 | 改动 |
|:---|:---|
| `docs/design.md` §2 G2 | "三协议" → "stdio + Streamable HTTP" |
| §3 D2 / D4 | 删除 SSE 桥与 legacy 依赖；传输模型改为两种 |
| §3 D6 | 发送策略改为"`delivery` 参数 + 注解 + 指令"，删除环境开关 |
| §3 D7 | 环境变量改为 `EWS_*` / `EWS_MCP_*` |
| §4.4 目录 | 删除 `transports/sse.ts`；`tools/` 删除 3 个 draft 文件 |
| §5 全章 | 删 SSE 小节；`--transport` 只留 stdio/http；路由只剩 `/mcp` + `/healthz` |
| §5.1 CLI | 去掉 `sse`/`both` |
| §6.6 可见性 | 删除 `send_*` 的发送开关维度；矩阵重算 |
| §6.7 工具总览 | 22 → 19；分组调整 |
| §7.10 多账号 | 改为"v1 单账号；P2 仅 stdio 多账号" |
| §8.2 环境变量 | 整表替换为 `EWS_*` 映射 |
| §8.4 CLI | 删除 `--send` |
| §9 安全 | 发送安全改为参数 + 注解 + 可选二次确认 |
| §12 测试 | 删 SSE 用例；新增 `delivery` 分流、elicitation 分支用例 |
| §13 依赖 | 删除 `@modelcontextprotocol/server-legacy`；按引擎决策增删 |
| §14 里程碑 | M1 缩时 0.5 天；M2 按引擎选型 ±4 天 |
| §15 风险 | 关闭 R2；R1 升级为"引擎选型"；新增 R10（自研 SOAP 细节） |
| `docs/tools.md` | 全量重写工具 1–8 与可见性矩阵；删除 draft 工具小节；env 名称替换 |
| `README.md` | 协议说明、环境变量表、迁移对照表 |

---

## 8. 工期与风险变化

| 项 | 原估算 | 修订后 |
|:---|:--:|:--:|
| 传输层（去 SSE） | 2 天 | 1.5 天 |
| 引擎（路线 A：ews-javascript-api） | 4 天（含 8 工具） | 3.5 天（含 5 工具） |
| 引擎（路线 B：自研 SOAP，工具层不变） | — | 8–10 天 |
| 发送模型合并 | — | −0.5 天 |
| 环境变量重命名 | — | +0.2 天 |
| 多账号移除 | — | −0.5 天（M5 缩减） |
| **到 1.0 合计** | 12 人日 | **路线 A：约 10–11 人日；路线 B：约 15–17 人日** |

风险变化：

- 关闭：R2（v2 + legacy SSE 兼容性）；
- 升级：R1（EWS 库停更）从"高/高"变为**决策项**——选 B 则关闭，选 A 则保留；
- 新增：R10（自研 SOAP 在真实 Exchange 上的兼容性，尤其回复/转发引用与附件）；
- 新增：R11（去 SSE 后，极旧客户端无法连接——影响面小，文档说明即可）。

---

## 9. 确认结果

**已确认（2026-12-08）**

| # | 结论 |
|:--|:---|
| 1 | 不再支持 SSE，协议收敛为 stdio + Streamable HTTP |
| 2 | 引擎走路线 A：`ews-javascript-api` + 接口隔离 + 五道防线（自研 SOAP 作为替换兜底） |
| 3 | 发送采用方案 A：3 工具 + 必填 `delivery`，删除 3 个 `create_*_draft`，工具总数 19 |
| 4 | 环境变量统一 `EWS_MCP_*`（含凭证），不读取 `EXCHANGE_*` |
| 5 | v1 全模式单账号，多账号推迟到 P2（仅 stdio） |

**回写结果**：`docs/design.md` v0.2、`docs/tools.md` v0.2、`README.md` 已更新。

**仍待确认**

| # | 问题 |
|:--|:---|
| Q1 | 部署形态：仅本地 stdio，还是也要内网 HTTP 多客户端？ |
| Q2 | 是否实现 `EWS_MCP_SEND_CONFIRM=elicit` 二次确认（P1）？ |
| Q3 | 发布到公网 npm + MCP Registry，还是仅内网 npm 私服？ |
