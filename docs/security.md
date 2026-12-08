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

## Dependency review 默认关闭

GitHub 的 Dependency Graph / dependency-review API 必须先在仓库开启；当前仓库未开启，API 返回 403，
因此该作业默认跳过。开启方式：

1. 仓库 Settings → Code security and analysis → **Dependency graph** → Enable。
2. Settings → Secrets and variables → Actions → Variables → 新建 `ENABLE_DEPENDENCY_REVIEW=true`。

之后新开的 PR 会自动运行 `Dependency review`。
