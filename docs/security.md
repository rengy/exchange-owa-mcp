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

## Dependency review 启用条件

`Dependency review` 由仓库变量 `ENABLE_DEPENDENCY_REVIEW` 控制；当前仓库已启用 Dependency Graph 并设置为 `true`，
PR 会正常执行。新仓库或 fork 需要重新配置：

1. 仓库 Settings → Code security and analysis → **Dependency graph** → Enable。
2. Settings → Secrets and variables → Actions → Variables → 新建 `ENABLE_DEPENDENCY_REVIEW=true`。

之后新开的 PR 会自动运行 `Dependency review`。

验证记录（2026-12-08）：临时 PR #2 中 CodeQL、npm audit、Dependency review 均通过；
`is-number` 仅用于测试依赖差异，未合并到 main。
