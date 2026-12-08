# 安全扫描

`.github/workflows/security.yml` 在 push / PR 到 `main`、每周一以及手动触发时运行：

| 作业 | 内容 | 失败条件 |
|:---|:---|:---|
| `CodeQL` | JavaScript/TypeScript 静态分析，`security-extended` 查询 | 发现 CodeQL 告警（按 GitHub 默认策略） |
| `Dependency review` | 仅 PR：对比依赖变更 | 新增 high/critical 漏洞 |
| `npm audit` | 安装后执行 `npm audit --audit-level=high` | high/critical 漏洞 |

当前已知 moderate 漏洞来自 `ews-javascript-api` 的间接依赖（`uuid` 等），无 high/critical；升级该库前先跑完整验收。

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
