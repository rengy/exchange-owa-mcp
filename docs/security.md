# 安全扫描

`.github/workflows/security.yml` 在 push / PR 到 `main`、每周一以及手动触发时运行：

| 作业 | 内容 | 失败条件 |
|:---|:---|:---|
| `CodeQL` | JavaScript/TypeScript 静态分析，`security-extended` 查询 | 发现 CodeQL 告警（按 GitHub 默认策略） |
| `Dependency review` | 仅 PR：对比依赖变更 | 新增 high/critical 漏洞 |
| `npm audit` | 安装后执行 `npm audit --audit-level=high` | high/critical 漏洞 |

当前剩余 3 个 moderate 漏洞来自 `ews-javascript-api` 的间接依赖（`uuid` / `@azure/msal-node`），无 high/critical；0.1.9 起移除 `html-to-text`，HTML 转文本改用内部实现（`htmlparser2@12` / `domutils@4.1.2`），消费者侧不再引入对应 high 依赖链。升级 `ews-javascript-api` 前先跑完整验收。

本地检查：

```bash
npm run check
npm audit --audit-level=high
```

## Dependency review

所有 PR 都会运行 `Dependency review`。仓库需启用 Dependency Graph：

- Settings → Code security and analysis → **Dependency graph** → Enable

当前仓库已启用；新仓库或 fork 需要重新开启。

验证记录（2026-12-08）：临时 PR #2 中 CodeQL、npm audit、Dependency review 均通过；
`is-number` 仅用于测试依赖差异，未合并到 main。

## 仓库设置现状（2026-12-08）

| 设置 | 状态 |
|:---|:---|
| Dependency Graph | 已启用 |
| Secret scanning / push protection | 已启用 |
| Actions 默认权限 | 只读（`read`） |
| Actions Secrets | 无（发布使用 OIDC） |
| Dependabot alerts / security updates | 未启用（当前 token 无管理员权限） |
| `main` 分支保护 | 未配置 |
| 遗留变量 `ENABLE_DEPENDENCY_REVIEW` | 仍存在但已不使用（需管理员删除） |

建议由仓库管理员：

1. Settings → Code security and analysis：启用 **Dependabot alerts** 与 **Dependabot security updates**。
2. Settings → Rules：为 `main` 增加 ruleset，要求 PR、CI/Security 检查通过后再合并。
3. Settings → Secrets and variables → Actions → Variables：删除遗留变量 `ENABLE_DEPENDENCY_REVIEW`。

## HTML 清洗边界

- 发送 HTML 正文前按标签/属性 allowlist 严格校验；出现白名单外标签/属性、`<style>`、`<script>`、`class`、事件属性、危险 URL 或 HTML 注释时，直接返回 `INVALID_ARGUMENT` 并列出规范，不会静默过滤。
- 表格结构属性（`colspan`、`rowspan`、`colgroup`、`col`、`cellpadding`、`bgcolor` 等）显式放行。
- 传入完整 HTML 文档时只取 `<body>` 正文；`html/head/body/meta/title` 包装及其属性会被忽略，但 `<head>` 中的 `<style>`/`<script>` 仍会被拒绝。
- 内联 `style` 保留，未做 CSS 属性级清洗；`class`、Outlook 命名空间标签与条件注释不支持。
